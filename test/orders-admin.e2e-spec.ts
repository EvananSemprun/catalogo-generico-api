import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { seedOrder, seedVariant } from './utils/order-fixture.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Pedidos (lectura del admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/api/admin/orders${path}`).set('Cookie', cookie);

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
    const api = request(app.getHttpServer());
    await api.get('/api/admin/orders').expect(401);
    await api.get('/api/admin/orders/pending-count').expect(401);
    await api.get('/api/admin/orders/x').expect(401);
  });

  it('detalle: muestra la copia de la segunda moneda (null si el pedido no la tenía)', async () => {
    const variant = await seedVariant(app, 10);
    const sinMoneda = await seedOrder(app, [[variant, 1]]);
    const conMoneda = await seedOrder(app, [[variant, 2]]);
    await prisma.order.update({
      where: { id: conMoneda },
      data: { secondaryCurrencyName: 'Bs', secondaryRate: '36.5', secondaryTotal: '730' },
    });

    expect((await get(`/${conMoneda}`).expect(200)).body).toMatchObject({
      secondaryCurrencyName: 'Bs',
      secondaryRate: '36.5',
      secondaryTotal: '730.00',
    });
    expect((await get(`/${sinMoneda}`).expect(200)).body).toMatchObject({
      secondaryCurrencyName: null,
      secondaryRate: null,
      secondaryTotal: null,
    });
  });

  it('listado: más nuevos primero, con cantidad de ítems y sin la IP del cliente', async () => {
    const variant = await seedVariant(app, 10);
    await seedOrder(app, [[variant, 1]], { customerName: 'Primera' });
    await seedOrder(app, [[variant, 2]], { customerName: 'Segunda' });

    const res = await get('').expect(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((o: { customerName: string }) => o.customerName)).toEqual([
      'Segunda',
      'Primera',
    ]);
    expect(res.body.items[0]).toMatchObject({ status: 'PENDING', itemCount: 1, total: '20.00' });
    expect(JSON.stringify(res.body)).not.toContain('clientIp');
  });

  it('filtros por estado y búsqueda por código, nombre o teléfono', async () => {
    const variant = await seedVariant(app, 10);
    const a = await seedOrder(app, [[variant, 1]], { customerName: 'Laura Gómez', customerPhone: '+573111111111' });
    await seedOrder(app, [[variant, 1]], { customerName: 'Pedro Ruiz', customerPhone: '+573222222222' });
    await prisma.order.update({ where: { id: a }, data: { status: 'CANCELLED' } });
    const code = (await prisma.order.findUniqueOrThrow({ where: { id: a } })).code;

    expect((await get('?status=CANCELLED').expect(200)).body.total).toBe(1);
    expect((await get('?q=laura').expect(200)).body.items[0].customerName).toBe('Laura Gómez');
    expect((await get('?q=2222').expect(200)).body.items[0].customerName).toBe('Pedro Ruiz');
    expect((await get(`?q=${code.toLowerCase()}`).expect(200)).body.items[0].id).toBe(a);
    expect((await get('?q=%25').expect(200)).body.total).toBe(0);
  });

  it.each([
    ['estado inválido', '?status=PAGADO'],
    ['fecha inválida', '?from=ayer'],
    ['pageSize fuera de rango', '?pageSize=500'],
  ])('rechaza %s → 400', async (_label, query) => {
    await get(query).expect(400);
  });

  it('detalle: muestra si hoy alcanza el stock para cada ítem, antes de confirmar', async () => {
    const plenty = await seedVariant(app, 10);
    const scarce = await seedVariant(app, 1);
    const order = await seedOrder(app, [
      [plenty, 2],
      [scarce, 3],
    ]);

    const res = await get(`/${order}`).expect(200);
    const items = res.body.items as { variantId: string; currentStock: number; canFulfill: boolean }[];
    expect(items.find((i) => i.variantId === plenty)).toMatchObject({ currentStock: 10, canFulfill: true });
    expect(items.find((i) => i.variantId === scarce)).toMatchObject({ currentStock: 1, canFulfill: false });
    expect(res.body.canFulfill).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('clientIp');
  });

  it('detalle de un ítem cuya variante ya no existe: currentStock null, no se puede cumplir', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 1]]);
    await prisma.orderItem.updateMany({ where: { orderId: order }, data: { variantId: null } });
    const res = await get(`/${order}`).expect(200);
    expect(res.body.items[0]).toMatchObject({ currentStock: null, canFulfill: false });
  });

  it('pedido inexistente → 404', async () => {
    await get('/no-existe').expect(404);
  });

  it('contador de pendientes para el badge del menú', async () => {
    const variant = await seedVariant(app, 10);
    await seedOrder(app, [[variant, 1]]);
    const b = await seedOrder(app, [[variant, 1]]);
    await prisma.order.update({ where: { id: b }, data: { status: 'CONFIRMED' } });
    expect((await get('/pending-count').expect(200)).body).toEqual({ count: 1 });
  });

  it('detalle: cada línea trae sus adicionales (copia de nombre y precio)', async () => {
    const variant = await seedVariant(app, 10);
    const order = await seedOrder(app, [[variant, 1], [variant, 2]]);
    const [conAdicionales, sinAdicionales] = await prisma.orderItem.findMany({ where: { orderId: order }, orderBy: { id: 'asc' } });
    await prisma.orderItemAddon.create({ data: { orderItemId: conAdicionales.id, name: 'Antirreflejo', price: '5.00' } });
    await prisma.orderItemAddon.create({ data: { orderItemId: conAdicionales.id, name: 'Filtro azul', price: '2.50' } });

    const res = await get(`/${order}`).expect(200);
    const byId = new Map(res.body.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.get(conAdicionales.id)).toMatchObject({
      addons: [
        { name: 'Antirreflejo', price: '5.00' },
        { name: 'Filtro azul', price: '2.50' },
      ],
    });
    expect(byId.get(sinAdicionales.id)).toMatchObject({ addons: [] });
  });

  it('canFulfill suma las líneas de la misma variante (stock 4, líneas 3 + 2 → no alcanza)', async () => {
    const variant = await seedVariant(app, 4);
    const order = await seedOrder(app, [[variant, 3], [variant, 2]]);
    const res = await get(`/${order}`).expect(200);
    expect(res.body.canFulfill).toBe(false);
    expect(res.body.items.every((item: { canFulfill: boolean }) => !item.canFulfill)).toBe(true);
  });
});
