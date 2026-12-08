import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { seedOrderCatalog } from '../utils/catalog-fixture.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #16 a #22: pedidos con adicionales. El visitante elige QUÉ adicionales, nunca su
 * precio; el servidor valida que existan, estén activos y asignados al producto, y aplica los
 * topes por variante SUMANDO todas sus líneas (si no, partir la cantidad en líneas con distintos
 * adicionales saltaría el tope por producto: el mismo ataque que cerraba la regla original).
 */
let ipCounter = 0;
const nextIp = () => `198.51.101.${++ipCounter}`;

describe('POST /api/public/orders con adicionales', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let ids: Awaited<ReturnType<typeof seedOrderCatalog>>;
  let addon: Record<'anti' | 'azul' | 'noAsignado' | 'inactivo', string>;

  const CUSTOMER = { customerName: 'Ana Pérez', customerPhone: '+573001234567' };
  const order = (items: object[], extra: object = {}) =>
    request(app.getHttpServer())
      .post('/api/public/orders')
      .set('cf-connecting-ip', nextIp())
      .send({ items, ...CUSTOMER, ...extra });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
  });

  beforeEach(async () => {
    await resetDb(app);
    await settings.update({ whatsappNumber: '+573009998877' });
    ids = await seedOrderCatalog(app);
    const { productId } = await prisma.productVariant.findUniqueOrThrow({ where: { id: ids.rojo } });
    const make = async (name: string, price: string, assigned: boolean, active = true) => {
      const created = await prisma.addon.create({ data: { name, price, active } });
      if (assigned) await prisma.productAddon.create({ data: { productId, addonId: created.id } });
      return created.id;
    };
    addon = {
      anti: await make('Antirreflejo', '5.00', true),
      azul: await make('Filtro azul', '2.50', true),
      noAsignado: await make('Otro', '1.00', false),
      inactivo: await make('Pausado', '1.00', true, false),
    };
  });

  afterAll(async () => {
    await app.close();
  });

  describe('pedido válido', () => {
    it('precio unitario = variante + adicionales, calculado en el servidor, con copia de cada uno', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 2, addonIds: [addon.anti, addon.azul] }]).expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'total', 'whatsappUrl']);
      expect(res.body.total).toBe('65.00'); // (25 + 5 + 2.50) × 2

      const saved = await prisma.order.findUniqueOrThrow({
        where: { code: res.body.code },
        include: { items: { include: { addons: { orderBy: { name: 'asc' } } } } },
      });
      const [line] = saved.items;
      expect(line.unitPrice.toFixed(2)).toBe('32.50');
      expect(line.lineTotal.toFixed(2)).toBe('65.00');
      expect(line.addons.map((a) => [a.name, a.price.toFixed(2), a.addonId])).toEqual([
        ['Antirreflejo', '5.00', addon.anti],
        ['Filtro azul', '2.50', addon.azul],
      ]);
      expect(await prisma.stockMovement.count()).toBe(0); // crear no toca el stock
    });

    it('cambiar el precio del adicional después no cambia el pedido (snapshot)', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.anti] }]).expect(201);
      await prisma.addon.update({ where: { id: addon.anti }, data: { name: 'Renombrado', price: '99.00' } });
      const saved = await prisma.orderItemAddon.findFirstOrThrow({
        where: { orderItem: { order: { code: res.body.code } } },
      });
      expect([saved.name, saved.price.toFixed(2)]).toEqual(['Antirreflejo', '5.00']);
    });

    it('misma variante con conjuntos DISTINTOS de adicionales: dos líneas válidas', async () => {
      const res = await order([
        { variantId: ids.rojo, quantity: 1, addonIds: [addon.anti] },
        { variantId: ids.rojo, quantity: 1 },
      ]).expect(201);
      expect(res.body.total).toBe('55.00');
      const saved = await prisma.order.findUniqueOrThrow({ where: { code: res.body.code }, include: { items: true } });
      expect(saved.items).toHaveLength(2);
    });

    it('addonIds: [] equivale a no mandar adicionales', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1, addonIds: [] }]).expect(201);
      expect(res.body.total).toBe('25.00');
      expect(await prisma.orderItemAddon.count()).toBe(0);
    });

    it('el mensaje de WhatsApp nombra los adicionales de la línea', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.azul, addon.anti] }]).expect(201);
      const text = decodeURIComponent(res.body.whatsappUrl);
      // En el orden del admin (sortOrder, después id), no en el que los mandó el visitante.
      expect(text).toMatch(/• 1 × PLA \(Rojo\) \+ Antirreflejo, Filtro azul — \$/);
    });
  });

  describe('#16 adicional inexistente o inactivo', () => {
    it.each([
      ['inexistente', () => 'no-existe'],
      ['inactivo', () => addon.inactivo],
    ])('%s → 400 y no se crea nada', async (_caso, id) => {
      await order([{ variantId: ids.rojo, quantity: 1, addonIds: [id()] }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });
  });

  it('#17 adicional activo pero NO asignado a ese producto → 400', async () => {
    await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.noAsignado] }]).expect(400);
    expect(await prisma.order.count()).toBe(0);
  });

  it('#16/#17 el mensaje no revela cuál adicional existe', async () => {
    const inexistente = await order([{ variantId: ids.rojo, quantity: 1, addonIds: ['no-existe'] }]).expect(400);
    const noAsignado = await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.noAsignado] }]).expect(400);
    const inactivo = await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.inactivo] }]).expect(400);
    expect(noAsignado.body.message).toEqual(inexistente.body.message);
    expect(inactivo.body.message).toEqual(inexistente.body.message);
  });

  it('#18 el mismo adicional repetido en una línea → 400', async () => {
    await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.anti, addon.anti] }]).expect(400);
    expect(await prisma.order.count()).toBe(0);
  });

  describe('#19 misma variante + mismo conjunto en dos líneas', () => {
    it.each([
      ['mismo orden', () => [[addon.anti, addon.azul], [addon.anti, addon.azul]]],
      ['otro orden', () => [[addon.anti, addon.azul], [addon.azul, addon.anti]]],
      ['sin adicionales: omitido y []', () => [undefined, []]],
    ])('%s → 400', async (_caso, sets) => {
      const [a, b] = sets();
      await order([
        { variantId: ids.rojo, quantity: 1, ...(a ? { addonIds: a } : {}) },
        { variantId: ids.rojo, quantity: 1, ...(b ? { addonIds: b } : {}) },
      ]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });
  });

  describe('#20 los topes se aplican a la SUMA por variante', () => {
    it('suma sobre maxQtyPerItem → 400; justo en el tope → 201', async () => {
      await settings.update({ maxQtyPerItem: 3 });
      await order([
        { variantId: ids.verde, quantity: 2, addonIds: [] },
        { variantId: ids.verde, quantity: 2, addonIds: [addon.anti] },
      ]).expect(400);
      await order([
        { variantId: ids.verde, quantity: 2 },
        { variantId: ids.verde, quantity: 1, addonIds: [addon.anti] },
      ]).expect(201);
    });

    it('suma sobre el stock → 400 (Rojo tiene 5)', async () => {
      await order([
        { variantId: ids.rojo, quantity: 3 },
        { variantId: ids.rojo, quantity: 3, addonIds: [addon.anti] },
      ]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('maxItemsPerOrder cuenta líneas', async () => {
      await settings.update({ maxItemsPerOrder: 1 });
      await order([
        { variantId: ids.rojo, quantity: 1 },
        { variantId: ids.rojo, quantity: 1, addonIds: [addon.anti] },
      ]).expect(400);
    });
  });

  describe('#21 precios de adicionales en el body', () => {
    it.each([
      ['addons con precio', { addons: [{ id: 'x', price: 0 }] }],
      ['unitPrice', { unitPrice: 0.01 }],
      ['addonsTotal', { addonsTotal: 0 }],
    ])('%s → 400 y no se crea nada', async (_caso, extra) => {
      await order([{ variantId: ids.rojo, quantity: 1, addonIds: [addon.anti], ...extra }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });
  });

  describe('#22 forma de addonIds', () => {
    it.each([
      ['más de 10', () => Array.from({ length: 11 }, (_, i) => `id-${i}`)],
      ['no es array', () => addon.anti],
      ['array de números', () => [1, 2]],
      ['null', () => null],
    ])('%s → 400', async (_caso, value) => {
      await order([{ variantId: ids.rojo, quantity: 1, addonIds: value() }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });
  });
});
