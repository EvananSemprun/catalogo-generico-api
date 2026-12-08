import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { OrderFulfillmentService } from '../../src/orders/order-fulfillment.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ProductsService } from '../../src/products/products.service.js';
import { createAdminSession } from '../utils/admin-session.js';
import { seedOrder, seedVariant, stockOf } from '../utils/order-fixture.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #7, #8, #9. Confirmar/cancelar mueve stock: ninguna combinación de requests
 * simultáneos puede descontar dos veces, devolver dos veces ni dejar stock negativo.
 * Contra Postgres REAL: la concurrencia no se puede probar con mocks.
 */
describe('Confirmar y cancelar pedidos (stock)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let orders: OrderFulfillmentService;
  let adminId: string;
  let cookie: string;

  const fulfilled = (results: PromiseSettledResult<unknown>[]) =>
    results.filter((result) => result.status === 'fulfilled').length;
  const statusOf = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    orders = app.get(OrderFulfillmentService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ adminId, cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('confirmar descuenta el stock y deja un movimiento auditado', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await orders.confirm(order, adminId);

    expect(await stockOf(app, variant)).toBe(7);
    expect(await statusOf(order)).toBe('CONFIRMED');
    const movement = await prisma.stockMovement.findFirstOrThrow({ where: { orderId: order } });
    expect(movement).toMatchObject({ delta: -3, reason: 'ORDER_CONFIRMED', adminUserId: adminId });
  });

  it('#7 confirmar dos veces EN PARALELO descuenta una sola vez', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);

    const results = await Promise.allSettled([
      orders.confirm(order, adminId),
      orders.confirm(order, adminId),
    ]);

    expect(fulfilled(results)).toBe(1);
    expect(await stockOf(app, variant)).toBe(7);
    expect(await prisma.stockMovement.count({ where: { orderId: order } })).toBe(1);
  });

  it('#7 confirmar un pedido ya confirmado → 409 por la API', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    const confirm = () =>
      request(app.getHttpServer()).post(`/api/admin/orders/${order}/confirm`).set('Cookie', cookie);
    await confirm().expect(201);
    await confirm().expect(409);
    expect(await stockOf(app, variant)).toBe(7);
  });

  it('#8 dos pedidos que JUNTOS exceden el stock: solo uno confirma, el stock nunca es negativo', async () => {
    const variant = await seedVariant(app, 5);
    const a = await seedOrder(app, [[variant, 4]]);
    const b = await seedOrder(app, [[variant, 4]]);

    const results = await Promise.allSettled([orders.confirm(a, adminId), orders.confirm(b, adminId)]);

    expect(fulfilled(results)).toBe(1);
    expect(await stockOf(app, variant)).toBe(1);
    // El perdedor vuelve a PENDING por el rollback: el admin decide qué hacer con él.
    expect([await statusOf(a), await statusOf(b)].sort()).toEqual(['CONFIRMED', 'PENDING']);
  });

  it('#8 diez confirmaciones en paralelo sobre el mismo stock: nunca se sobrevende', async () => {
    const variant = await seedVariant(app, 7);
    const orderIds = await Promise.all(
      Array.from({ length: 10 }, () => seedOrder(app, [[variant, 1]])),
    );
    const results = await Promise.allSettled(orderIds.map((id) => orders.confirm(id, adminId)));
    expect(fulfilled(results)).toBe(7);
    expect(await stockOf(app, variant)).toBe(0);
  });

  it('si UN ítem no alcanza, no se descuenta NINGUNO (todo o nada)', async () => {
    const plenty = await seedVariant(app, 10);
    const scarce = await seedVariant(app, 1);
    const order = await seedOrder(app, [
      [plenty, 2],
      [scarce, 5],
    ]);

    await expect(orders.confirm(order, adminId)).rejects.toThrow(/Sin stock suficiente/);
    expect(await stockOf(app, plenty)).toBe(10);
    expect(await stockOf(app, scarce)).toBe(1);
    expect(await statusOf(order)).toBe('PENDING');
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it('pedidos con los mismos productos en distinto orden no se bloquean entre sí (sin deadlock)', async () => {
    const x = await seedVariant(app, 100);
    const y = await seedVariant(app, 100);
    const a = await seedOrder(app, [
      [x, 1],
      [y, 1],
    ]);
    const b = await seedOrder(app, [
      [y, 1],
      [x, 1],
    ]);
    const results = await Promise.allSettled([orders.confirm(a, adminId), orders.confirm(b, adminId)]);
    expect(fulfilled(results)).toBe(2);
    expect(await stockOf(app, x)).toBe(98);
  });

  it('cancelar un PENDIENTE no toca el stock ni crea movimientos', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await orders.cancel(order, adminId);
    expect(await statusOf(order)).toBe('CANCELLED');
    expect(await stockOf(app, variant)).toBe(10);
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it('cancelar un CONFIRMADO devuelve el stock con un movimiento ORDER_REVERTED', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await orders.confirm(order, adminId);
    await orders.cancel(order, adminId);
    expect(await stockOf(app, variant)).toBe(10);
    const reverted = await prisma.stockMovement.findFirstOrThrow({
      where: { orderId: order, reason: 'ORDER_REVERTED' },
    });
    expect(reverted.delta).toBe(3);
  });

  it('#9 cancelar dos veces EN PARALELO un confirmado devuelve el stock una sola vez', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await orders.confirm(order, adminId);

    const results = await Promise.allSettled([
      orders.cancel(order, adminId),
      orders.cancel(order, adminId),
    ]);

    expect(fulfilled(results)).toBe(1);
    expect(await stockOf(app, variant)).toBe(10);
    expect(await prisma.stockMovement.count({ where: { reason: 'ORDER_REVERTED' } })).toBe(1);
  });

  it('confirmar y cancelar EN PARALELO: el stock queda coherente con el estado final', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await Promise.allSettled([orders.confirm(order, adminId), orders.cancel(order, adminId)]);
    const status = await statusOf(order);
    expect(status).toBe('CANCELLED');
    expect(await stockOf(app, variant)).toBe(10);
  });

  it('un cancelado no se puede confirmar → 409', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await orders.cancel(order, adminId);
    await expect(orders.confirm(order, adminId)).rejects.toThrow(/ya no está pendiente/);
    expect(await stockOf(app, variant)).toBe(10);
  });

  it('un ítem cuya variante se borró impide confirmar, con mensaje claro', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 1]]);
    await prisma.orderItem.updateMany({ where: { orderId: order }, data: { variantId: null } });
    await expect(orders.confirm(order, adminId)).rejects.toThrow(/ya no existe/);
    expect(await statusOf(order)).toBe('PENDING');
  });

  it('borrar un producto mientras se crea un pedido suyo: NO se borra (sin pedidos huérfanos)', async () => {
    const variant = await seedVariant(app, 10);
    const { productId } = await prisma.productVariant.findUniqueOrThrow({ where: { id: variant } });

    // Un pedido se está insertando (transacción abierta, sin commit) justo cuando el admin borra.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let inserted = false;
    const pendingOrder = prisma.$transaction(
      async (tx) => {
        await tx.order.create({
          data: {
            code: 'RACE-01',
            total: '10.00',
            clientIp: '203.0.113.1',
            items: {
              create: {
                variantId: variant,
                productId,
                productName: 'P',
                categoryName: 'C',
                variantLabel: 'Único',
                unitPrice: '10.00',
                quantity: 1,
                lineTotal: '10.00',
              },
            },
          },
        });
        inserted = true;
        await gate;
      },
      { timeout: 20_000 },
    );
    while (!inserted) await new Promise((resolve) => setTimeout(resolve, 20));

    const removal = app.get(ProductsService).remove(productId);
    await new Promise((resolve) => setTimeout(resolve, 300)); // el borrado ya está en curso
    release();
    await pendingOrder;

    await expect(removal).rejects.toThrow(/tiene pedidos/);
    expect(await prisma.product.count({ where: { id: productId } })).toBe(1);
    const item = await prisma.orderItem.findFirstOrThrow({ where: { order: { code: 'RACE-01' } } });
    expect(item.variantId).toBe(variant); // la variante sigue ahí: el pedido se puede confirmar
  });

  it('confirmar/cancelar sin sesión → 401; pedido inexistente → 404', async () => {
    const api = request(app.getHttpServer());
    await api.post('/api/admin/orders/x/confirm').expect(401);
    await api.post('/api/admin/orders/x/cancel').expect(401);
    await request(app.getHttpServer())
      .post('/api/admin/orders/no-existe/confirm')
      .set('Cookie', cookie)
      .expect(404);
  });

  it('confirmar no acepta body (nada que el cliente pueda inyectar)', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 3]]);
    await request(app.getHttpServer())
      .post(`/api/admin/orders/${order}/confirm`)
      .set('Cookie', cookie)
      .send({ quantity: 1 })
      .expect(201);
    expect(await stockOf(app, variant)).toBe(7);
  });

  describe('varias líneas de la misma variante (pedidos con adicionales)', () => {
    it('stock 5, líneas 3 + 2: confirma, stock 0, UN movimiento por variante', async () => {
      const variant = await seedVariant(app, 5);
      const order = await seedOrder(app, [[variant, 3], [variant, 2]]);
      await orders.confirm(order, adminId);
      expect(await stockOf(app, variant)).toBe(0);
      const movements = await prisma.stockMovement.findMany({ where: { orderId: order } });
      expect(movements.map((m) => [m.variantId, m.delta])).toEqual([[variant, -5]]);
    });

    it('stock 4, líneas 3 + 2: no confirma y el stock queda intacto', async () => {
      const variant = await seedVariant(app, 4);
      const order = await seedOrder(app, [[variant, 3], [variant, 2]]);
      await expect(orders.confirm(order, adminId)).rejects.toThrow(/Sin stock suficiente/);
      expect(await stockOf(app, variant)).toBe(4);
      expect(await statusOf(order)).toBe('PENDING');
      expect(await prisma.stockMovement.count()).toBe(0);
    });

    it('cancelar el confirmado devuelve 5 una sola vez, también en paralelo', async () => {
      const variant = await seedVariant(app, 5);
      const order = await seedOrder(app, [[variant, 3], [variant, 2]]);
      await orders.confirm(order, adminId);
      const results = await Promise.allSettled([orders.cancel(order, adminId), orders.cancel(order, adminId)]);
      expect(fulfilled(results)).toBe(1);
      expect(await stockOf(app, variant)).toBe(5);
      const back = await prisma.stockMovement.findMany({ where: { orderId: order, reason: 'ORDER_REVERTED' } });
      expect(back.map((m) => m.delta)).toEqual([5]);
    });
  });
});
