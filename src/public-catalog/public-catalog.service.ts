import { Injectable, NotFoundException } from '@nestjs/common';
import { escapeLike } from '../common/text/escape-like.js';
import type { Prisma } from '../generated/prisma/client.js';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PublicProductsQuery } from './dto/public-products.query.js';
import {
  PUBLIC_DETAIL_INCLUDE,
  PUBLIC_LIST_INCLUDE,
  priceSummary,
  toPublicDetail,
  toPublicListItem,
} from './public-product.mapper.js';
import type {
  PublicBanner,
  PublicCategory,
  PublicProductDetail,
  PublicProductPage,
} from './public.view.js';

/** Visible al público = producto activo en una categoría activa. */
const VISIBLE: Prisma.ProductWhereInput = { active: true, category: { active: true } };

/** Todas las lecturas públicas se reintentan ante cortes de conexión (son idempotentes). */
@Injectable()
export class PublicCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listProducts(query: PublicProductsQuery): Promise<PublicProductPage> {
    const where = this.productWhere(query);
    const page = { page: query.page, pageSize: query.pageSize };

    if (query.sort === 'price_asc' || query.sort === 'price_desc') {
      const { ids, total } = await this.pageIdsByPrice(where, query);
      const products = await withConnectionRetry(() =>
        this.prisma.product.findMany({ where: { id: { in: ids } }, include: PUBLIC_LIST_INCLUDE }),
      );
      const byId = new Map(products.map((product) => [product.id, product]));
      const items = ids.flatMap((id) => {
        const product = byId.get(id);
        return product ? [toPublicListItem(product)] : [];
      });
      return { items, total, ...page };
    }

    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      query.sort === 'newest'
        ? [{ createdAt: 'desc' }]
        : [{ featured: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }];
    const [products, total] = await withConnectionRetry(() =>
      Promise.all([
        this.prisma.product.findMany({
          where,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: PUBLIC_LIST_INCLUDE,
        }),
        this.prisma.product.count({ where }),
      ]),
    );
    return { items: products.map(toPublicListItem), total, ...page };
  }

  async getProduct(slug: string): Promise<PublicProductDetail> {
    const product = await withConnectionRetry(() =>
      this.prisma.product.findFirst({ where: { ...VISIBLE, slug }, include: PUBLIC_DETAIL_INCLUDE }),
    );
    if (!product) throw new NotFoundException('Producto no encontrado');
    return toPublicDetail(product);
  }

  async listCategories(): Promise<PublicCategory[]> {
    const categories = await withConnectionRetry(() =>
      this.prisma.category.findMany({
        where: { active: true, products: { some: { active: true } } },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { name: true, slug: true, description: true, imageUrl: true },
      }),
    );
    return categories.map((category) => ({
      name: category.name,
      slug: category.slug,
      description: category.description,
      imageUrl: category.imageUrl,
    }));
  }

  async listBanners(): Promise<PublicBanner[]> {
    const banners = await withConnectionRetry(() =>
      this.prisma.banner.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    );
    return banners.map((banner) => ({
      id: banner.id,
      imageUrl: banner.imageUrl,
      title: banner.title,
      linkUrl: banner.linkUrl,
    }));
  }

  private productWhere(query: PublicProductsQuery): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {
      ...VISIBLE,
      category: { active: true, ...(query.category ? { slug: query.category } : {}) },
    };
    const text = query.q?.trim();
    if (text) where.name = { contains: escapeLike(text), mode: 'insensitive' };
    return where;
  }

  /**
   * El precio "desde" depende de los precios propios de las variantes: no se puede ordenar con
   * un orderBy simple. Se calcula en memoria sobre los productos que pasan el filtro y se pagina.
   * Límite conocido: pensado para catálogos de cientos a pocos miles de productos.
   */
  private async pageIdsByPrice(
    where: Prisma.ProductWhereInput,
    query: PublicProductsQuery,
  ): Promise<{ ids: string[]; total: number }> {
    const candidates = await withConnectionRetry(() =>
      this.prisma.product.findMany({
        where,
        select: {
          id: true,
          basePrice: true,
          createdAt: true,
          variants: { where: { active: true }, select: { priceOverride: true, stock: true } },
        },
      }),
    );
    const direction = query.sort === 'price_asc' ? 1 : -1;
    const sorted = candidates
      .map((product) => ({
        id: product.id,
        createdAt: product.createdAt,
        price: priceSummary(product.basePrice, product.variants).min,
      }))
      .sort(
        (a, b) =>
          direction * a.price.comparedTo(b.price) || b.createdAt.getTime() - a.createdAt.getTime(),
      );
    const start = (query.page - 1) * query.pageSize;
    return {
      ids: sorted.slice(start, start + query.pageSize).map((product) => product.id),
      total: sorted.length,
    };
  }
}
