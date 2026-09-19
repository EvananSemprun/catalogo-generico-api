import type { INestApplication } from '@nestjs/common';
import { buildOptionKey } from '../../src/products/variants/option-key.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { createCategory } from './factories.js';

let counter = 0;

/** Variante publicable con el stock indicado. Devuelve su id. */
export async function seedVariant(
  app: INestApplication,
  stock: number,
  name = `Producto ${++counter}`,
): Promise<string> {
  const prisma = app.get(PrismaService);
  const category = await createCategory(app);
  const product = await prisma.product.create({
    data: {
      name,
      slug: `producto-${counter}-${Date.now().toString(36)}`,
      basePrice: '10.00',
      categoryId: category.id,
      active: true,
      optionNames: [],
      variants: { create: { optionValues: [], optionKey: buildOptionKey([]), stock } },
    },
    include: { variants: true },
  });
  return product.variants[0].id;
}

/** Pedido PENDIENTE con una línea por cada [variantId, cantidad]. Devuelve su id. */
export async function seedOrder(
  app: INestApplication,
  lines: [variantId: string, quantity: number][],
  extra: { customerName?: string; customerPhone?: string } = {},
): Promise<string> {
  const prisma = app.get(PrismaService);
  const order = await prisma.order.create({
    data: {
      // En mayúsculas como los códigos reales (generateOrderCode).
      code: `T${++counter}-${Date.now().toString(36)}`.slice(0, 20).toUpperCase(),
      total: (lines.reduce((sum, [, qty]) => sum + qty * 10, 0)).toFixed(2),
      clientIp: '203.0.113.1',
      customerName: extra.customerName ?? 'Cliente Test',
      customerPhone: extra.customerPhone ?? '+573000000000',
      items: {
        create: lines.map(([variantId, quantity]) => ({
          variantId,
          productId: 'snapshot',
          productName: 'Producto',
          categoryName: 'Categoría',
          variantLabel: 'Único',
          unitPrice: '10.00',
          quantity,
          lineTotal: (quantity * 10).toFixed(2),
        })),
      },
    },
  });
  return order.id;
}

export const stockOf = async (app: INestApplication, variantId: string): Promise<number> =>
  (await app.get(PrismaService).productVariant.findUniqueOrThrow({ where: { id: variantId } }))
    .stock;
