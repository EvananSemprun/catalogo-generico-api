import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AddonsService } from '../src/addons/addons.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { seedOrder, seedVariant } from './utils/order-fixture.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Adicionales (admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;

  const api = () => request(app.getHttpServer());
  const create = (body: object) => api().post('/api/admin/addons').set('Cookie', cookie).send(body);
  const patch = (id: string, body: object) =>
    api().patch(`/api/admin/addons/${id}`).set('Cookie', cookie).send(body);
  const remove = (id: string) => api().delete(`/api/admin/addons/${id}`).set('Cookie', cookie);

  /** Asocia el adicional a una línea de un pedido existente (como lo hará la Task 7.5). */
  async function useInOrder(addonId: string): Promise<void> {
    const order = await seedOrder(app, [[await seedVariant(app, 5), 1]]);
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order } });
    await prisma.orderItemAddon.create({
      data: { orderItemId: item.id, addonId, name: 'Snapshot', price: '5.00' },
    });
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    await api().get('/api/admin/addons').expect(401);
    await api().post('/api/admin/addons').send({ name: 'X', price: 1 }).expect(401);
    await api().patch('/api/admin/addons/x').send({ name: 'Y' }).expect(401);
    await api().patch('/api/admin/addons/reorder').send({ ids: [] }).expect(401);
    await api().delete('/api/admin/addons/x').expect(401);
  });

  it('crea y devuelve el precio como string con 2 decimales', async () => {
    const res = await create({ name: 'Antirreflejo', price: 12.5 }).expect(201);
    expect(res.body).toMatchObject({ name: 'Antirreflejo', price: '12.50', active: true, sortOrder: 0 });
    const second = await create({ name: 'Filtro azul', price: 0, active: false }).expect(201);
    expect(second.body).toMatchObject({ price: '0.00', active: false, sortOrder: 1 });
  });

  it.each([
    ['precio negativo', { name: 'X', price: -1 }],
    ['precio como string (sin conversión implícita)', { name: 'X', price: '10' }],
    ['más de 2 decimales', { name: 'X', price: 1.005 }],
    ['precio sobre el tope', { name: 'X', price: 10_000_000_000 }],
    ['sin precio', { name: 'X' }],
    ['nombre vacío', { name: '', price: 1 }],
    ['nombre de más de 60', { name: 'x'.repeat(61), price: 1 }],
    ['campo extra', { name: 'X', price: 1, sortOrder: 5 }],
  ])('crear rechaza: %s → 400', async (_caso, body) => {
    await create(body).expect(400);
    expect(await prisma.addon.count()).toBe(0);
  });

  it('actualiza parcialmente; null en un campo NOT NULL → 400', async () => {
    const { body } = await create({ name: 'Antirreflejo', price: 10 }).expect(201);
    const res = await patch(body.id, { price: 15.25 }).expect(200);
    expect(res.body).toMatchObject({ name: 'Antirreflejo', price: '15.25' });
    for (const field of ['name', 'price', 'active']) {
      await patch(body.id, { [field]: null }).expect(400);
    }
    await patch(body.id, { price: -1 }).expect(400);
    await patch(body.id, { productIds: [] }).expect(400);
    await patch('no-existe', { name: 'Y' }).expect(404);
  });

  it('listado por sortOrder con la cantidad de productos que lo usan', async () => {
    const a = await create({ name: 'A', price: 1 }).expect(201);
    await create({ name: 'B', price: 2 }).expect(201);
    const product = await prisma.productVariant.findUniqueOrThrow({
      where: { id: await seedVariant(app, 1) },
    });
    await prisma.productAddon.create({ data: { productId: product.productId, addonId: a.body.id } });

    const res = await api().get('/api/admin/addons').set('Cookie', cookie).expect(200);
    expect(res.body.map((x: { name: string }) => x.name)).toEqual(['A', 'B']);
    expect(res.body[0]).toMatchObject({ productCount: 1, price: '1.00' });
    expect(res.body[1]).toMatchObject({ productCount: 0 });
  });

  it('reorder persiste el orden y rechaza ids desconocidos', async () => {
    const a = await create({ name: 'A', price: 1 }).expect(201);
    const b = await create({ name: 'B', price: 1 }).expect(201);
    await api()
      .patch('/api/admin/addons/reorder')
      .set('Cookie', cookie)
      .send({ ids: [b.body.id, a.body.id] })
      .expect(200);
    const res = await api().get('/api/admin/addons').set('Cookie', cookie).expect(200);
    expect(res.body.map((x: { name: string }) => x.name)).toEqual(['B', 'A']);
    await api()
      .patch('/api/admin/addons/reorder')
      .set('Cookie', cookie)
      .send({ ids: [a.body.id, 'no-existe'] })
      .expect(400);
  });

  describe('borrado', () => {
    it('sin pedidos se borra (y se quita de los productos que lo tenían)', async () => {
      const { body } = await create({ name: 'A', price: 1 }).expect(201);
      const variant = await prisma.productVariant.findUniqueOrThrow({
        where: { id: await seedVariant(app, 1) },
      });
      await prisma.productAddon.create({ data: { productId: variant.productId, addonId: body.id } });

      await remove(body.id).expect(204);
      expect(await prisma.addon.count()).toBe(0);
      expect(await prisma.productAddon.count()).toBe(0);
      expect(await prisma.product.count()).toBe(1); // el producto queda
      await remove(body.id).expect(404);
    });

    it('con pedidos NO se borra: 409 y sigue ahí (se desactiva en su lugar)', async () => {
      const { body } = await create({ name: 'A', price: 1 }).expect(201);
      await useInOrder(body.id);
      const res = await remove(body.id).expect(409);
      expect(res.body.message).toMatch(/desactívalo/);
      expect(await prisma.addon.count()).toBe(1);
      await patch(body.id, { active: false }).expect(200);
    });

    it('borrar mientras entra un pedido que lo usa: NO se borra (sin historia rota)', async () => {
      const { body } = await create({ name: 'A', price: 1 }).expect(201);
      const variant = await seedVariant(app, 5);

      // Un pedido se está insertando (transacción abierta, sin commit) justo cuando el admin borra.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let inserted = false;
      const pendingOrder = prisma.$transaction(
        async (tx) => {
          await tx.order.create({
            data: {
              code: 'RACE-AD',
              total: '11.00',
              clientIp: '203.0.113.1',
              items: {
                create: {
                  variantId: variant,
                  productId: 'snapshot',
                  productName: 'P',
                  categoryName: 'C',
                  variantLabel: 'Único',
                  unitPrice: '11.00',
                  quantity: 1,
                  lineTotal: '11.00',
                  addons: { create: { addonId: body.id, name: 'A', price: '1.00' } },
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

      const removal = app.get(AddonsService).remove(body.id);
      await new Promise((resolve) => setTimeout(resolve, 300)); // el borrado ya está en curso
      release();
      await pendingOrder;

      await expect(removal).rejects.toThrow(/tiene pedidos/);
      expect(await prisma.addon.count()).toBe(1);
      const line = await prisma.orderItemAddon.findFirstOrThrow();
      expect(line.addonId).toBe(body.id); // la línea del pedido sigue apuntando al adicional
    });
  });
});

describe('Rótulo de los adicionales (settings)', () => {
  let app: NestExpressApplication;
  let cookie: string;
  const put = (body: object) =>
    request(app.getHttpServer()).put('/api/admin/settings').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb(app);
    ({ cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('por defecto "Adicionales"; se cambia y sale en los settings públicos', async () => {
    const before = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(before.body.addonsLabel).toBe('Adicionales');
    await put({ addonsLabel: 'Filtros' }).expect(200);
    const after = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(after.body.addonsLabel).toBe('Filtros');
  });

  it.each([
    ['vacío', ''],
    ['más de 20', 'x'.repeat(21)],
    ['null', null],
    ['número', 5],
    ['con salto de línea', 'Filtros\nGratis'],
  ])('rechaza %s → 400', async (_caso, addonsLabel) => {
    await put({ addonsLabel }).expect(400);
  });
});
