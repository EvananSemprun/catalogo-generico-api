import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildVariantLabel } from '../products/variants/option-key.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AdjustStockDto, ListMovementsQuery } from './dto/stock.dto.js';
import type { LowStockVariant, StockLevel, StockMovementPage } from './stock.view.js';

@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Suma o resta stock con un movimiento auditado. Nunca deja stock negativo. */
  async adjust(dto: AdjustStockDto, adminUserId: string): Promise<StockLevel> {
    return this.prisma.$transaction(async (tx) => {
      // Restar es condicional y atómico (como al confirmar pedidos): dos restas simultáneas
      // no pueden dejar el stock negativo.
      const updated = await tx.productVariant.updateMany({
        where: { id: dto.variantId, ...(dto.delta < 0 ? { stock: { gte: -dto.delta } } : {}) },
        data: { stock: { increment: dto.delta } },
      });
      if (updated.count === 0) {
        const exists = await tx.productVariant.findUnique({ where: { id: dto.variantId } });
        if (!exists) throw new NotFoundException('Variante no encontrada');
        throw new ConflictException(
          `No se puede dejar el stock en negativo (hay ${exists.stock} unidades)`,
        );
      }
      await tx.stockMovement.create({
        data: {
          variantId: dto.variantId,
          delta: dto.delta,
          reason: 'MANUAL_ADJUST',
          adminUserId,
          note: dto.note?.trim() || null,
        },
      });
      const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: dto.variantId } });
      return { variantId: variant.id, stock: variant.stock };
    });
  }

  async movements(query: ListMovementsQuery): Promise<StockMovementPage> {
    const where = {
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.productId ? { variant: { productId: query.productId } } : {}),
    };
    const [movements, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          variant: { select: { optionValues: true, product: { select: { name: true } } } },
          adminUser: { select: { name: true } },
          order: { select: { code: true } },
        },
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return {
      items: movements.map((movement) => ({
        id: movement.id,
        delta: movement.delta,
        reason: movement.reason,
        note: movement.note,
        createdAt: movement.createdAt,
        productName: movement.variant.product.name,
        variantLabel: buildVariantLabel(movement.variant.optionValues),
        adminName: movement.adminUser?.name ?? null,
        orderCode: movement.order?.code ?? null,
      })),
      total,
    };
  }

  /** Variantes a reponer: activas, de productos publicados, con stock ≤ umbral de la tienda. */
  async lowStock(): Promise<LowStockVariant[]> {
    const { lowStockThreshold } = await this.settings.get();
    const variants = await this.prisma.productVariant.findMany({
      where: { active: true, product: { active: true }, stock: { lte: lowStockThreshold } },
      orderBy: [{ stock: 'asc' }, { id: 'asc' }],
      take: 200,
      include: { product: { select: { name: true } } },
    });
    return variants.map((variant) => ({
      variantId: variant.id,
      productId: variant.productId,
      productName: variant.product.name,
      variantLabel: buildVariantLabel(variant.optionValues),
      stock: variant.stock,
    }));
  }
}
