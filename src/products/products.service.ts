import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { uniqueSlug } from '../common/slug/unique-slug.js';
import { escapeLike } from '../common/text/escape-like.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ImagesService, productImageKeys } from '../images/images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateProductDto, UpdateProductDto } from './dto/product.dto.js';
import type { ListProductsQuery } from './dto/list-products.query.js';
import { ADMIN_PRODUCT_INCLUDE, money, toAdminProduct } from './product.mapper.js';
import type { AdminProduct, AdminProductPage } from './product.view.js';
import {
  planVariantChanges,
  VariantPlanError,
  type VariantInput,
  type VariantPlan,
} from './variants/plan-variant-changes.js';
import { validateVariants } from './variants/validate-variants.js';

const NOT_PUBLISHABLE =
  'Para publicar el producto necesita al menos una imagen y una variante activa';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly images: ImagesService,
  ) {}

  async list(query: ListProductsQuery): Promise<AdminProductPage> {
    const where = await this.buildListWhere(query);
    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          category: { select: { name: true } },
          images: { orderBy: { sortOrder: 'asc' }, take: 1 },
          variants: { where: { active: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const items = products.map((product) => {
      const prices = product.variants.map((v) => v.priceOverride ?? product.basePrice);
      const sorted = [...prices].sort((a, b) => a.comparedTo(b));
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        active: product.active,
        featured: product.featured,
        categoryName: product.category.name,
        thumbUrl: product.images[0]?.thumbUrl ?? null,
        totalStock: product.variants.reduce((sum, v) => sum + v.stock, 0),
        variantCount: product.variants.length,
        priceMin: money(sorted[0] ?? product.basePrice),
        priceMax: money(sorted.at(-1) ?? product.basePrice),
      };
    });
    return { items, total };
  }

  async get(id: string): Promise<AdminProduct> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: ADMIN_PRODUCT_INCLUDE,
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    return toAdminProduct(product);
  }

  async create(dto: CreateProductDto, adminUserId: string): Promise<AdminProduct> {
    this.assertValidVariants(dto.optionNames, dto.variants);
    await this.assertCategoryExists(dto.categoryId);
    if (dto.addonIds) await this.assertAddonsExist(dto.addonIds);
    const plan = this.plan([], dto.variants);
    const slug = await uniqueSlug(dto.name, (candidate) => this.isSlugTaken(candidate));

    const productId = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: dto.name,
          slug,
          description: dto.description ?? '',
          basePrice: dto.basePrice,
          categoryId: dto.categoryId,
          featured: dto.featured ?? false,
          active: dto.active ?? false,
          optionNames: dto.optionNames.map((name) => name.trim()),
          attributes: (dto.attributes ?? []) as unknown as Prisma.InputJsonValue,
        },
      });
      await this.applyVariantPlan(tx, product.id, plan, adminUserId);
      if (dto.addonIds) await this.replaceAddons(tx, product.id, dto.addonIds);
      await this.assertPublishableIfActive(tx, product.id);
      return product.id;
    });
    return this.get(productId);
  }

  async update(id: string, dto: UpdateProductDto, adminUserId: string): Promise<AdminProduct> {
    const current = await this.prisma.product.findUnique({
      where: { id },
      include: { variants: { select: { id: true, optionKey: true } } },
    });
    if (!current) throw new NotFoundException('Producto no encontrado');

    if (dto.optionNames && !dto.variants) {
      throw new BadRequestException(
        'Para cambiar las opciones del producto hay que mandar también sus variantes',
      );
    }
    const optionNames = dto.optionNames?.map((name) => name.trim()) ?? current.optionNames;
    let plan: VariantPlan | undefined;
    if (dto.variants) {
      this.assertValidVariants(optionNames, dto.variants);
      plan = this.plan(current.variants, dto.variants);
    }
    if (dto.categoryId) await this.assertCategoryExists(dto.categoryId);
    if (dto.addonIds) await this.assertAddonsExist(dto.addonIds);
    if (dto.slug && (await this.isSlugTaken(dto.slug, id))) {
      throw new ConflictException('Ya existe un producto con ese slug');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description,
          basePrice: dto.basePrice,
          categoryId: dto.categoryId,
          active: dto.active,
          featured: dto.featured,
          optionNames: dto.optionNames ? optionNames : undefined,
          attributes: dto.attributes as unknown as Prisma.InputJsonValue | undefined,
        },
      });
      if (plan) await this.applyVariantPlan(tx, id, plan, adminUserId);
      if (dto.addonIds) await this.replaceAddons(tx, id, dto.addonIds);
      await this.assertPublishableIfActive(tx, id);
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { images: { select: { storageKey: true, thumbStorageKey: true } } },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');

    await this.prisma.$transaction(async (tx) => {
      // Bloquear las variantes ANTES de contar pedidos. Insertar un OrderItem toma un lock de
      // clave foránea sobre su variante: con esto, un pedido en curso termina antes de que
      // contemos (y lo vemos), o espera al borrado y falla limpio. Sin el lock, contar y borrar
      // en dos pasos dejaba pedidos huérfanos atascados en PENDIENTE.
      await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "productId" = ${id} FOR UPDATE`;
      const orders = await tx.orderItem.count({ where: { productId: id } });
      if (orders > 0) {
        throw new ConflictException('El producto tiene pedidos; desactívalo en lugar de borrarlo');
      }
      await tx.product.delete({ where: { id } });
    });
    // Después de la BD: si el storage falla quedan huérfanos, nunca referencias rotas.
    await this.images.deleteKeys(product.images.flatMap(productImageKeys));
  }

  // --- internos -------------------------------------------------------------------------

  /** Activos o no: el dueño puede asignar uno pausado. El público solo ve los activos. */
  private async assertAddonsExist(ids: string[]): Promise<void> {
    const found = await this.prisma.addon.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new BadRequestException('Uno de los adicionales no existe');
  }

  /** La asignación se reemplaza entera: [] la vacía. */
  private async replaceAddons(tx: Prisma.TransactionClient, productId: string, ids: string[]): Promise<void> {
    await tx.productAddon.deleteMany({ where: { productId } });
    if (ids.length > 0) {
      await tx.productAddon.createMany({ data: ids.map((addonId) => ({ productId, addonId })) });
    }
  }

  private assertValidVariants(optionNames: string[], variants: VariantInput[]): void {
    const errors = validateVariants(optionNames, variants);
    if (errors.length > 0) throw new BadRequestException(errors);
  }

  private plan(existing: { id: string; optionKey: string }[], inputs: VariantInput[]) {
    try {
      return planVariantChanges(existing, inputs);
    } catch (error) {
      if (error instanceof VariantPlanError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  /**
   * Aplica el plan dentro de la transacción. Los updates van en dos fases (clave temporal y
   * después la final) para que un intercambio de valores entre dos variantes no choque con el
   * índice único (productId, optionKey) a mitad de camino.
   */
  private async applyVariantPlan(
    tx: Prisma.TransactionClient,
    productId: string,
    plan: VariantPlan,
    adminUserId: string,
  ): Promise<void> {
    for (const update of plan.updates) {
      await tx.productVariant.update({
        where: { id: update.id },
        data: { optionKey: `tmp:${update.id}` },
      });
    }
    for (const update of plan.updates) {
      await tx.productVariant.update({
        where: { id: update.id },
        data: {
          optionValues: update.optionValues,
          optionKey: update.optionKey,
          active: update.active,
          sku: update.sku,
          priceOverride: update.priceOverride,
          cost: update.cost,
        },
      });
    }
    if (plan.deactivateIds.length > 0) {
      await tx.productVariant.updateMany({
        where: { id: { in: plan.deactivateIds }, productId },
        data: { active: false },
      });
    }
    for (const create of plan.creates) {
      const variant = await tx.productVariant.create({
        data: {
          productId,
          optionValues: create.optionValues,
          optionKey: create.optionKey,
          active: create.active,
          sku: create.sku,
          priceOverride: create.priceOverride,
          cost: create.cost,
          stock: create.initialStock,
        },
      });
      if (create.initialStock > 0) {
        await tx.stockMovement.create({
          data: {
            variantId: variant.id,
            delta: create.initialStock,
            reason: 'INITIAL',
            adminUserId,
          },
        });
      }
    }
  }

  /** Invariante: un producto publicado tiene al menos una imagen y una variante activa. */
  private async assertPublishableIfActive(
    tx: Prisma.TransactionClient,
    productId: string,
  ): Promise<void> {
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: {
        active: true,
        _count: { select: { images: true, variants: { where: { active: true } } } },
      },
    });
    if (product.active && (product._count.images === 0 || product._count.variants === 0)) {
      throw new BadRequestException(NOT_PUBLISHABLE);
    }
  }

  private async assertCategoryExists(categoryId: string): Promise<void> {
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) throw new BadRequestException('La categoría no existe');
  }

  private async isSlugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const existing = await this.prisma.product.findUnique({ where: { slug } });
    return existing !== null && existing.id !== exceptId;
  }

  private async buildListWhere(query: ListProductsQuery): Promise<Prisma.ProductWhereInput> {
    const where: Prisma.ProductWhereInput = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.active !== undefined) where.active = query.active;
    const text = query.q?.trim();
    if (text) where.name = { contains: escapeLike(text), mode: 'insensitive' };
    if (query.lowStock) {
      const { lowStockThreshold } = await this.settings.get();
      where.variants = { some: { active: true, stock: { lte: lowStockThreshold } } };
    }
    return where;
  }
}
