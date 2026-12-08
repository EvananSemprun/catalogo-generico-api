import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { OrderFulfillmentService } from '../src/orders/order-fulfillment.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { seedOrderCatalog } from './utils/catalog-fixture.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

interface ItemSeed {
  productId: string;
  productName: string;
  categoryName: string;
  variantLabel?: string;
  unitPrice: number;
  /** Costo copiado al crear el pedido; omitido = la variante no tenía costo. */
  unitCost?: number;
  quantity: number;
}

describe('Estadísticas (admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;
  let counter = 0;

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/api/admin/stats/${path}`).set('Cookie', cookie);

  const seed = async (options: {
    status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
    createdAt: string;
    confirmedAt?: string;
    items: ItemSeed[];
    customer?: [name: string, phone: string];
  }) => {
    const total = options.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    await prisma.order.create({
      data: {
        code: `S${++counter}`,
        status: options.status,
        total: total.toFixed(2),
        clientIp: '203.0.113.1',
        customerName: options.customer?.[0] ?? null,
        customerPhone: options.customer?.[1] ?? null,
        createdAt: new Date(options.createdAt),
        confirmedAt: options.confirmedAt ? new Date(options.confirmedAt) : null,
        items: {
          create: options.items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            categoryName: item.categoryName,
            variantLabel: item.variantLabel ?? 'Único',
            unitPrice: item.unitPrice.toFixed(2),
            unitCost: item.unitCost?.toFixed(2) ?? null,
            quantity: item.quantity,
            lineTotal: (item.unitPrice * item.quantity).toFixed(2),
          })),
        },
      },
    });
  };

  const PLA = { productId: 'p-pla', productName: 'PLA', categoryName: 'Filamentos' };
  const PETG = { productId: 'p-petg', productName: 'PETG', categoryName: 'Filamentos' };
  const AVIADOR = { productId: 'p-avi', productName: 'Aviador', categoryName: 'Lentes' };
  const RANGE = 'from=2026-03-01T05:00:00.000Z&to=2026-03-11T05:00:00.000Z';

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie } = await createAdminSession(app));
    await app.get(SettingsService).update({ timezone: 'America/Bogota' });

    // En rango, confirmados.
    await seed({
      status: 'CONFIRMED',
      createdAt: '2026-03-02T15:00:00Z',
      confirmedAt: '2026-03-02T16:00:00Z',
      items: [{ ...PLA, variantLabel: 'Rojo', unitPrice: 25, unitCost: 15, quantity: 2 }], // 50, costo 30
      customer: ['Ana', '+573001111111'],
    });
    await seed({
      status: 'CONFIRMED',
      createdAt: '2026-03-05T15:00:00Z',
      confirmedAt: '2026-03-05T15:30:00Z',
      items: [
        { ...PLA, variantLabel: 'Azul', unitPrice: 25, quantity: 1 }, // 25
        { ...AVIADOR, unitPrice: 105, unitCost: 60, quantity: 1 }, // 105, costo 60
      ],
      customer: ['Ana', '+573001111111'],
    });
    // 23:30 del 9 de marzo en Bogotá = 04:30 UTC del 10: debe caer el día 9.
    await seed({
      status: 'CONFIRMED',
      createdAt: '2026-03-10T04:00:00Z',
      confirmedAt: '2026-03-10T04:30:00Z',
      items: [{ ...PETG, unitPrice: 30, quantity: 1 }], // 30
      customer: ['Beto', '+573002222222'],
    });
    // En rango pero NO confirmados: no suman ingresos.
    await seed({ status: 'PENDING', createdAt: '2026-03-06T15:00:00Z', items: [{ ...PLA, unitPrice: 999, unitCost: 1, quantity: 1 }] });
    await seed({ status: 'CANCELLED', createdAt: '2026-03-07T15:00:00Z', items: [{ ...PLA, unitPrice: 777, quantity: 1 }] });
    // Período anterior (mismo largo: 10 días antes).
    await seed({
      status: 'CONFIRMED',
      createdAt: '2026-02-25T15:00:00Z',
      confirmedAt: '2026-02-25T15:00:00Z',
      items: [{ ...PLA, unitPrice: 20, quantity: 1 }],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    for (const path of ['summary', 'timeseries', 'top-products', 'top-variants', 'by-category', 'funnel', 'customers', 'profit', 'inventory']) {
      await request(app.getHttpServer()).get(`/api/admin/stats/${path}`).expect(401);
    }
  });

  it('resumen: solo pedidos CONFIRMADOS, con comparación contra el período anterior', async () => {
    const { body } = await get(`summary?${RANGE}`).expect(200);
    expect(body.current).toEqual({ revenue: '210.00', orders: 3, units: 5, averageTicket: '70.00' });
    expect(body.previous).toEqual({ revenue: '20.00', orders: 1, units: 1, averageTicket: '20.00' });
  });

  it('serie diaria en la zona horaria de la tienda, con días sin ventas en 0', async () => {
    const { body } = await get(`timeseries?${RANGE}`).expect(200);
    expect(body).toHaveLength(10);
    expect(body[0]).toEqual({ day: '2026-03-01', revenue: '0.00', orders: 0 });
    const byDay = Object.fromEntries(body.map((d: { day: string; revenue: string }) => [d.day, d.revenue]));
    expect(byDay['2026-03-02']).toBe('50.00');
    expect(byDay['2026-03-05']).toBe('130.00');
    expect(byDay['2026-03-09']).toBe('30.00'); // 23:30 hora local, no el 10
    expect(byDay['2026-03-10']).toBe('0.00');
  });

  it('top productos por ingresos, usando los datos guardados en el pedido', async () => {
    // Renombrar/borrar el producto real después no cambia la historia (snapshots).
    const { body } = await get(`top-products?${RANGE}`).expect(200);
    expect(body).toEqual([
      { productId: 'p-avi', productName: 'Aviador', units: 1, revenue: '105.00' },
      { productId: 'p-pla', productName: 'PLA', units: 3, revenue: '75.00' },
      { productId: 'p-petg', productName: 'PETG', units: 1, revenue: '30.00' },
    ]);
    expect((await get(`top-products?${RANGE}&limit=1`).expect(200)).body).toHaveLength(1);
  });

  it('top variantes', async () => {
    const { body } = await get(`top-variants?${RANGE}`).expect(200);
    expect(body.slice(0, 2)).toEqual([
      { productId: 'p-avi', productName: 'Aviador', variantLabel: 'Único', units: 1, revenue: '105.00' },
      { productId: 'p-pla', productName: 'PLA', variantLabel: 'Rojo', units: 2, revenue: '50.00' },
    ]);
  });

  it('ventas por categoría', async () => {
    const { body } = await get(`by-category?${RANGE}`).expect(200);
    expect(body).toEqual([
      { categoryName: 'Filamentos', units: 4, revenue: '105.00' },
      { categoryName: 'Lentes', units: 1, revenue: '105.00' },
    ]);
  });

  it('embudo: pedidos creados en el rango por estado y % de confirmación', async () => {
    const { body } = await get(`funnel?${RANGE}`).expect(200);
    expect(body).toEqual({ created: 5, confirmed: 3, cancelled: 1, pending: 1, confirmationRate: 60 });
  });

  it('clientes recurrentes por teléfono', async () => {
    const { body } = await get(`customers?${RANGE}`).expect(200);
    expect(body[0]).toMatchObject({ customerPhone: '+573001111111', customerName: 'Ana', orders: 2, total: '180.00' });
    expect(body).toHaveLength(2);
  });

  it('ganancia: solo líneas confirmadas CON costo; las que no lo tienen se cuentan aparte', async () => {
    const { body } = await get(`profit?${RANGE}`).expect(200);
    // Con costo: PLA Rojo (50 − 30) y Aviador (105 − 60). Sin costo: PLA Azul y PETG.
    // El pendiente (con costo) no cuenta.
    expect(body).toEqual({ revenueWithCost: '155.00', costOfSales: '90.00', profit: '65.00', unitsWithoutCost: 2 });
  });

  it('ganancia sin ventas en el período: ceros, no null', async () => {
    const { body } = await get('profit?from=2025-01-01T00:00:00Z&to=2025-01-10T00:00:00Z').expect(200);
    expect(body).toEqual({ revenueWithCost: '0.00', costOfSales: '0.00', profit: '0.00', unitsWithoutCost: 0 });
  });

  it('valor del inventario a costo: stock de las variantes activas × costo', async () => {
    const ids = await seedOrderCatalog(app);
    // Rojo 5 u., Verde 100 u., Negro (desactivada) 5 u., Borrador 5 u., Oculto 5 u.
    const setCost = (id: string, cost: string) => prisma.productVariant.update({ where: { id }, data: { cost } });
    await setCost(ids.rojo, '10.00'); // 50
    await setCost(ids.verde, '12.50'); // 1250
    await setCost(ids.azul, '99.00'); // stock 0: no suma
    await setCost(ids.negro, '99.00'); // desactivada: no cuenta
    await setCost(ids.hiddenVariant, '2.00'); // categoría oculta: el stock existe igual → 10
    // Borrador sin costo: 5 unidades que no se pueden valorizar.
    const { body } = await get('inventory').expect(200);
    expect(body).toEqual({ valueAtCost: '1310.00', unitsWithCost: 110, unitsWithoutCost: 5 });
  });

  it('sin rango usa los últimos 30 días (y una tienda sin ventas da ceros, no NaN)', async () => {
    const { body } = await get('summary').expect(200);
    expect(body.current).toEqual({ revenue: '0.00', orders: 0, units: 0, averageTicket: '0.00' });
  });

  it.each([
    ['rango de más de 366 días', 'from=2024-01-01T00:00:00Z&to=2026-01-01T00:00:00Z'],
    ['"hasta" anterior a "desde"', 'from=2026-03-10T00:00:00Z&to=2026-03-01T00:00:00Z'],
    ['fecha inválida', 'from=ayer&to=hoy'],
    ['limit fuera de rango', `${RANGE}&limit=1000`],
  ])('rechaza %s → 400', async (_label, query) => {
    await get(`top-products?${query}`).expect(400);
  });

  it('los ingresos incluyen el precio de los adicionales (agrupan por lineTotal)', async () => {
    const { adminId } = await createAdminSession(app);
    await app.get(SettingsService).update({ whatsappNumber: '+573009998877' });
    const ids = await seedOrderCatalog(app);
    const { productId } = await prisma.productVariant.findUniqueOrThrow({ where: { id: ids.rojo } });
    const addon = await prisma.addon.create({ data: { name: 'Antirreflejo', price: '5.00' } });
    await prisma.productAddon.create({ data: { productId, addonId: addon.id } });

    const res = await request(app.getHttpServer())
      .post('/api/public/orders')
      .set('cf-connecting-ip', '198.51.102.1')
      .send({ items: [{ variantId: ids.rojo, quantity: 2, addonIds: [addon.id] }], customerName: 'Ana', customerPhone: '+573001234567' })
      .expect(201);
    const order = await prisma.order.findUniqueOrThrow({ where: { code: res.body.code } });
    await app.get(OrderFulfillmentService).confirm(order.id, adminId);

    const range = `from=${new Date(Date.now() - 86_400_000).toISOString()}&to=${new Date(Date.now() + 86_400_000).toISOString()}`;
    const summary = await get(`summary?${range}`).expect(200);
    expect(summary.body.current.revenue).toBe('60.00'); // (25 + 5) × 2
    const top = await get(`top-products?${range}`).expect(200);
    expect(top.body[0]).toMatchObject({ productName: 'PLA', units: 2, revenue: '60.00' });
  });
});
