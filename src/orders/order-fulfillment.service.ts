import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Una transacción de escritura NUNCA se reintenta (nada de withConnectionRetry acá). */
const TX_OPTIONS = { maxWait: 5_000, timeout: 10_000 };

interface VariantTotal {
  variantId: string | null;
  quantity: number;
  productName: string;
  variantLabel: string;
}

/**
 * Con adicionales, un pedido puede traer varias líneas de la MISMA variante (con distintos
 * adicionales). El stock se mueve por variante: se suman sus líneas y queda UN movimiento por
 * variante. Orden estable por variantId (sin deadlocks entre pedidos con los mismos productos).
 */
async function totalsByVariant(tx: Prisma.TransactionClient, orderId: string): Promise<VariantTotal[]> {
  const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: [{ variantId: 'asc' }, { id: 'asc' }] });
  const totals: VariantTotal[] = [];
  for (const item of items) {
    const last = totals.at(-1);
    if (item.variantId && last?.variantId === item.variantId) {
      last.quantity += item.quantity;
    } else {
      totals.push({
        variantId: item.variantId,
        quantity: item.quantity,
        productName: item.productName,
        variantLabel: item.variantLabel,
      });
    }
  }
  return totals;
}

/**
 * Confirmar y cancelar pedidos: lo único (junto con los ajustes manuales) que mueve stock.
 * Garantías, verificadas contra Postgres real en test/security/order-stock.e2e-spec.ts:
 * - Confirmar dos veces descuenta una sola vez. Cancelar dos veces devuelve una sola vez.
 * - Nunca se sobrevende: el descuento es condicional y atómico (stock >= cantidad).
 * - Todo o nada: si un ítem no alcanza, no se descuenta ninguno.
 * - Varias líneas de la misma variante se descuentan sumadas: un movimiento por variante.
 */
@Injectable()
export class OrderFulfillmentService {
  constructor(private readonly prisma: PrismaService) {}

  async confirm(orderId: string, adminUserId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // 1) Reclamar el pedido con guarda de estado. El UPDATE toma el lock de la fila: una
      //    segunda confirmación simultánea espera, re-evalúa el WHERE y obtiene count = 0.
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED', confirmedAt: new Date() },
      });
      if (claimed.count === 0) {
        await this.assertExists(tx, orderId);
        throw new ConflictException('El pedido ya no está pendiente');
      }

      // 2) Descontar por variante, en orden estable: dos pedidos con los mismos productos en
      //    distinto orden no pueden bloquearse mutuamente (deadlock).
      for (const item of await totalsByVariant(tx, orderId)) {
        if (!item.variantId) {
          throw new ConflictException(
            `"${item.productName}" ya no existe en el catálogo; cancela el pedido`,
          );
        }
        // Descuento condicional y atómico: sin leer-y-después-escribir.
        const updated = await tx.productVariant.updateMany({
          where: { id: item.variantId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (updated.count === 0) {
          throw new ConflictException(
            `Sin stock suficiente de ${item.productName} (${item.variantLabel})`,
          );
        }
        await tx.stockMovement.create({
          data: {
            variantId: item.variantId,
            delta: -item.quantity,
            reason: 'ORDER_CONFIRMED',
            orderId,
            adminUserId,
          },
        });
      }
      // Cualquier throw de arriba revierte TODO, incluido el cambio de estado del paso 1.
    }, TX_OPTIONS);
  }

  async cancel(orderId: string, adminUserId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Lock de la fila ANTES de mirar el estado. Sin esto, un "confirmar" que se confirma entre
      // la lectura y la escritura haría fallar la cancelación y el pedido quedaría confirmado.
      const rows = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      if (rows.length === 0) throw new NotFoundException('Pedido no encontrado');
      const status = rows[0].status;

      if (status === 'CANCELLED') throw new ConflictException('El pedido ya estaba cancelado');

      await tx.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (status === 'CONFIRMED') await this.restock(tx, orderId, adminUserId);
    }, TX_OPTIONS);
  }

  /** Devuelve al inventario lo que el pedido confirmado había descontado. */
  private async restock(
    tx: Prisma.TransactionClient,
    orderId: string,
    adminUserId: string,
  ): Promise<void> {
    for (const item of await totalsByVariant(tx, orderId)) {
      if (!item.variantId) continue; // la variante ya no existe: no hay adónde devolverlo
      await tx.productVariant.update({
        where: { id: item.variantId },
        data: { stock: { increment: item.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          delta: item.quantity,
          reason: 'ORDER_REVERTED',
          orderId,
          adminUserId,
        },
      });
    }
  }

  private async assertExists(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
  }
}
