import { Injectable, NotFoundException } from '@nestjs/common';
import { escapeLike } from '../common/text/escape-like.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { money } from '../products/product.mapper.js';
import type { ListOrdersQuery } from './dto/list-orders.query.js';
import type {
  AdminOrderDetail,
  AdminOrderPage,
  AdminOrderSummary,
  PendingCount,
} from './order.view.js';

/** Lecturas del admin. Nunca incluyen `clientIp` (solo sirve para abuso/rate limit). */
@Injectable()
export class OrdersAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListOrdersQuery): Promise<AdminOrderPage> {
    const where = this.buildWhere(query);
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { _count: { select: { items: true } } },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      items: orders.map((order) => ({ ...this.summary(order), itemCount: order._count.items })),
      total,
    };
  }

  async get(id: string): Promise<AdminOrderDetail> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { id: 'asc' },
          include: {
            variant: { select: { stock: true } },
            addons: { orderBy: { id: 'asc' }, select: { name: true, price: true } },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');

    // Varias líneas de la misma variante se confirman sumadas: alcanzar es alcanzar para todas.
    const requested = new Map<string, number>();
    for (const item of order.items) {
      if (item.variantId) requested.set(item.variantId, (requested.get(item.variantId) ?? 0) + item.quantity);
    }
    const items = order.items.map((item) => {
      const currentStock = item.variant?.stock ?? null;
      return {
        id: item.id,
        variantId: item.variantId,
        productName: item.productName,
        variantLabel: item.variantLabel,
        unitPrice: money(item.unitPrice),
        quantity: item.quantity,
        lineTotal: money(item.lineTotal),
        addons: item.addons.map((addon) => ({ name: addon.name, price: money(addon.price) })),
        currentStock,
        canFulfill:
          currentStock !== null && item.variantId !== null && currentStock >= requested.get(item.variantId)!,
      };
    });
    return {
      ...this.summary(order),
      secondaryCurrencyName: order.secondaryCurrencyName,
      secondaryRate: order.secondaryRate?.toFixed() ?? null,
      secondaryTotal: order.secondaryTotal ? money(order.secondaryTotal) : null,
      items,
      canFulfill: items.every((item) => item.canFulfill),
    };
  }

  async pendingCount(): Promise<PendingCount> {
    return { count: await this.prisma.order.count({ where: { status: 'PENDING' } }) };
  }

  private summary(order: {
    id: string;
    code: string;
    status: AdminOrderSummary['status'];
    customerName: string | null;
    customerPhone: string | null;
    total: Prisma.Decimal;
    createdAt: Date;
    confirmedAt: Date | null;
    cancelledAt: Date | null;
  }): AdminOrderSummary {
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      total: money(order.total),
      createdAt: order.createdAt,
      confirmedAt: order.confirmedAt,
      cancelledAt: order.cancelledAt,
    };
  }

  private buildWhere(query: ListOrdersQuery): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lt: new Date(query.to) } : {}),
      };
    }
    const text = query.q?.trim();
    if (text) {
      const pattern = escapeLike(text);
      where.OR = [
        { code: text.toUpperCase() },
        { customerName: { contains: pattern, mode: 'insensitive' } },
        { customerPhone: { contains: pattern } },
      ];
    }
    return where;
  }
}
