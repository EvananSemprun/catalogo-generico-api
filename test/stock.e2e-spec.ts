import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { seedVariant, stockOf } from './utils/order-fixture.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Stock (ajustes manuales del admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;
  let adminId: string;

  const adjust = (body: object) =>
    request(app.getHttpServer()).post('/api/admin/stock/adjust').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie, adminId } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    const api = request(app.getHttpServer());
    await api.post('/api/admin/stock/adjust').send({ variantId: 'x', delta: 1 }).expect(401);
    await api.get('/api/admin/stock/movements').expect(401);
    await api.get('/api/admin/stock/low').expect(401);
  });

  it('sumar stock deja un movimiento con el admin y la nota', async () => {
    const variant = await seedVariant(app, 2);
    const res = await adjust({ variantId: variant, delta: 5, note: 'Llegó mercadería' }).expect(201);
    expect(res.body).toEqual({ variantId: variant, stock: 7 });
    const movement = await prisma.stockMovement.findFirstOrThrow({ where: { variantId: variant } });
    expect(movement).toMatchObject({ delta: 5, reason: 'MANUAL_ADJUST', adminUserId: adminId, note: 'Llegó mercadería' });
  });

  it('restar stock válido', async () => {
    const variant = await seedVariant(app, 10);
    await adjust({ variantId: variant, delta: -4 }).expect(201);
    expect(await stockOf(app, variant)).toBe(6);
  });

  it('restar más de lo que hay → 409, el stock y los movimientos quedan intactos', async () => {
    const variant = await seedVariant(app, 3);
    const res = await adjust({ variantId: variant, delta: -4 }).expect(409);
    expect(res.body.message).toMatch(/negativo/);
    expect(await stockOf(app, variant)).toBe(3);
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it('dos restas en paralelo que juntas dejarían negativo: solo una pasa', async () => {
    const variant = await seedVariant(app, 5);
    const results = await Promise.all([
      adjust({ variantId: variant, delta: -4 }),
      adjust({ variantId: variant, delta: -4 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stockOf(app, variant)).toBe(1);
  });

  it.each([
    ['delta 0', { delta: 0 }],
    ['delta decimal', { delta: 1.5 }],
    ['delta como string', { delta: '5' }],
    ['delta gigante', { delta: 10_000_000 }],
    ['nota demasiado larga', { delta: 1, note: 'x'.repeat(201) }],
    ['campo "stock" directo (mass-assignment)', { delta: 1, stock: 999 }],
  ])('rechaza %s → 400', async (_label, body) => {
    const variant = await seedVariant(app, 5);
    await adjust({ variantId: variant, ...body }).expect(400);
    expect(await stockOf(app, variant)).toBe(5);
  });

  it('variante inexistente → 404', async () => {
    await adjust({ variantId: 'no-existe', delta: 1 }).expect(404);
  });

  it('historial de movimientos por variante, más recientes primero', async () => {
    const variant = await seedVariant(app, 0);
    await adjust({ variantId: variant, delta: 5 }).expect(201);
    await adjust({ variantId: variant, delta: -2 }).expect(201);
    const res = await request(app.getHttpServer())
      .get(`/api/admin/stock/movements?variantId=${variant}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.items.map((m: { delta: number }) => m.delta)).toEqual([-2, 5]);
    expect(res.body.items[0]).toMatchObject({ reason: 'MANUAL_ADJUST', adminName: 'Admin Test' });
  });

  it('stock bajo según el umbral de la tienda, solo variantes activas de productos publicados', async () => {
    await app.get(SettingsService).update({ lowStockThreshold: 3 });
    const low = await seedVariant(app, 2, 'Poco');
    await seedVariant(app, 50, 'Mucho');
    const hiddenLow = await seedVariant(app, 1, 'Despublicado');
    const hidden = await prisma.productVariant.findUniqueOrThrow({ where: { id: hiddenLow } });
    await prisma.product.update({ where: { id: hidden.productId }, data: { active: false } });

    const res = await request(app.getHttpServer())
      .get('/api/admin/stock/low')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.map((v: { variantId: string }) => v.variantId)).toEqual([low]);
    expect(res.body[0]).toMatchObject({ productName: 'Poco', stock: 2, variantLabel: 'Único' });
  });
});
