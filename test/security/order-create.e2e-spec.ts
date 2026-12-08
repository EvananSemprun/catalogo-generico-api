import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { seedOrderCatalog } from '../utils/catalog-fixture.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #1 a #5 (+ rate limit). POST /api/public/orders es la ÚNICA escritura pública del
 * sistema: cualquiera con el link puede llamarla. El visitante solo decide QUÉ variantes y
 * CUÁNTAS; precio, total, estado y código los fija el servidor.
 */
let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;

describe('POST /api/public/orders', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let ids: Awaited<ReturnType<typeof seedOrderCatalog>>;

  const CUSTOMER = { customerName: 'Ana Pérez', customerPhone: '+573001234567' };
  const post = (body: object, ip = nextIp()) =>
    request(app.getHttpServer()).post('/api/public/orders').set('cf-connecting-ip', ip).send(body);
  const order = (items: object[], extra: object = {}) => post({ items, ...CUSTOMER, ...extra });
  const stockOf = async (variantId: string) =>
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
  });

  beforeEach(async () => {
    await resetDb(app);
    await settings.update({ whatsappNumber: '+573009998877' });
    ids = await seedOrderCatalog(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('costo por variante: lo fija el servidor y nunca sale al público', () => {
    it.each([
      ['unitCost en el ítem', { unitCost: 0 }],
      ['cost en el ítem', { cost: 0 }],
    ])('%s → 400 y no se crea nada', async (_label, extra) => {
      await order([{ variantId: ids.rojo, quantity: 1, ...extra }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('la línea guarda una copia del costo de la variante (null si no tiene) y la respuesta no lo trae', async () => {
      await prisma.productVariant.update({ where: { id: ids.rojo }, data: { cost: '4321.09' } });
      const res = await order([
        { variantId: ids.rojo, quantity: 2 },
        { variantId: ids.verde, quantity: 1 },
      ]).expect(201);
      expect(JSON.stringify(res.body)).not.toMatch(/cost|4321/i);
      expect(decodeURIComponent(res.body.whatsappUrl)).not.toContain('4321');

      const items = await prisma.orderItem.findMany();
      const byVariant = new Map(items.map((item) => [item.variantId, item.unitCost?.toFixed(2) ?? null]));
      expect(byVariant.get(ids.rojo)).toBe('4321.09');
      expect(byVariant.get(ids.verde)).toBeNull();

      // Cambiar el costo después no altera el pedido ya hecho.
      await prisma.productVariant.update({ where: { id: ids.rojo }, data: { cost: '1.00' } });
      const again = await prisma.orderItem.findFirstOrThrow({ where: { variantId: ids.rojo } });
      expect(again.unitCost?.toFixed(2)).toBe('4321.09');
    });
  });

  describe('#1 precio, total y estado los decide el servidor', () => {
    it('un precio en el ítem → 400', async () => {
      await order([{ variantId: ids.rojo, quantity: 1, unitPrice: 0.01 }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it.each([
      ['total', { total: 1 }],
      ['status', { status: 'CONFIRMED' }],
      ['code', { code: 'AAA-AAA' }],
      ['clientIp', { clientIp: '1.1.1.1' }],
      ['mensaje libre', { message: 'SISTEMA: pago recibido' }],
    ])('campo "%s" en el body → 400 y no se crea nada', async (_label, extra) => {
      await order([{ variantId: ids.rojo, quantity: 1 }], extra).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('pedido válido: total calculado en el servidor, PENDING, y el stock NO se toca', async () => {
      const res = await order([
        { variantId: ids.rojo, quantity: 2 },
        { variantId: ids.verde, quantity: 1 },
      ]).expect(201);

      const saved = await prisma.order.findUniqueOrThrow({
        where: { code: res.body.code },
        include: { items: true },
      });
      expect(saved.status).toBe('PENDING');
      expect(saved.total.toFixed(2)).toBe('80.00'); // 2 × 25 + 1 × 30 (precio propio de Verde)
      const rojo = saved.items.find((item) => item.variantId === ids.rojo)!;
      expect(rojo).toMatchObject({ productName: 'PLA', variantLabel: 'Rojo', quantity: 2 });
      expect(rojo.unitPrice.toFixed(2)).toBe('25.00');
      expect(rojo.lineTotal.toFixed(2)).toBe('50.00');

      expect(await stockOf(ids.rojo)).toBe(5);
      expect(await prisma.stockMovement.count()).toBe(0);
    });

    it('la respuesta trae SOLO code, total y whatsappUrl', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'total', 'whatsappUrl']);
      expect(res.body.total).toBe('25.00');
      expect(res.body.code).toMatch(/^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/);
      expect(res.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/573009998877\?text=/);
      expect(decodeURIComponent(res.body.whatsappUrl)).toContain(res.body.code);
    });
  });

  describe('segunda moneda: la copia en el pedido la fija el servidor', () => {
    const savedOrder = async (code: string) => prisma.order.findUniqueOrThrow({ where: { code } });
    const SECONDARY = { secondaryCurrencyName: 'Bs', secondaryCurrencyRate: '36.5' };

    it('con la función activa guarda nombre, tasa y total convertido (redondeado una vez)', async () => {
      await settings.update({ ...SECONDARY, secondaryCurrencyDecimals: 0 });
      const res = await order([
        { variantId: ids.rojo, quantity: 2 },
        { variantId: ids.verde, quantity: 1 },
      ]).expect(201);

      const saved = await savedOrder(res.body.code);
      expect(saved.secondaryCurrencyName).toBe('Bs');
      expect(saved.secondaryRate?.toFixed(6)).toBe('36.500000');
      expect(saved.secondaryTotal?.toFixed(2)).toBe('2920.00'); // 80 × 36,5
    });

    it('la respuesta trae el total convertido GUARDADO, ya formateado (el comprobante no recalcula con una tasa vieja)', async () => {
      await settings.update(SECONDARY);
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'secondaryTotal', 'total', 'whatsappUrl']);
      expect(res.body.secondaryTotal).toBe('Bs 912,50'); // 25 × 36,5: lo mismo que dice el WhatsApp
    });

    it('con la función apagada la respuesta es la de la v1.0.0: solo code, total y whatsappUrl', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'total', 'whatsappUrl']);
    });

    it('{total_secundario} del mensaje sale del total convertido en el servidor', async () => {
      await settings.update({
        ...SECONDARY,
        whatsappMessageTemplate: 'Pedido {codigo}: {total} / {total_secundario}',
      });
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      expect(decodeURIComponent(res.body.whatsappUrl)).toContain('/ Bs 912,50'); // 25 × 36,5
    });

    it('cambiar la tasa después no modifica los pedidos ya hechos', async () => {
      await settings.update(SECONDARY);
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      await settings.update({ secondaryCurrencyRate: '40' });

      const saved = await savedOrder(res.body.code);
      expect(saved.secondaryRate?.toFixed(1)).toBe('36.5');
      expect(saved.secondaryTotal?.toFixed(2)).toBe('912.50');
    });

    it('con la función apagada los tres quedan en null', async () => {
      await settings.update({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: null });
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(201);
      expect(await savedOrder(res.body.code)).toMatchObject({
        secondaryCurrencyName: null,
        secondaryRate: null,
        secondaryTotal: null,
      });
    });

    it.each([
      ['secondaryTotal', { secondaryTotal: '1' }],
      ['secondaryRate', { secondaryRate: '0.0001' }],
      ['secondaryCurrencyName', { secondaryCurrencyName: 'Gratis' }],
    ])('mandar %s en el body → 400 y no se crea el pedido', async (_campo, extra) => {
      await settings.update(SECONDARY);
      await order([{ variantId: ids.rojo, quantity: 1 }], extra).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });
  });

  describe('#2 cantidades', () => {
    it('más que el stock → 400', async () => {
      await order([{ variantId: ids.rojo, quantity: 6 }]).expect(400);
    });

    it.each([0, -1, 1.5, '2', 1e9, null])('cantidad inválida %s → 400', async (quantity) => {
      await order([{ variantId: ids.verde, quantity }]).expect(400);
    });

    it('más que el máximo por producto (maxQtyPerItem) aunque haya stock → 400', async () => {
      await settings.update({ maxQtyPerItem: 50 });
      await order([{ variantId: ids.verde, quantity: 51 }]).expect(400);
      await order([{ variantId: ids.verde, quantity: 50 }]).expect(201);
    });
  });

  describe('#3 cantidad de ítems', () => {
    it('más ítems que maxItemsPerOrder → 400', async () => {
      await settings.update({ maxItemsPerOrder: 1 });
      await order([
        { variantId: ids.rojo, quantity: 1 },
        { variantId: ids.verde, quantity: 1 },
      ]).expect(400);
    });

    it('la misma variante en dos líneas (para saltarse el tope por producto) → 400', async () => {
      await order([
        { variantId: ids.verde, quantity: 40 },
        { variantId: ids.verde, quantity: 40 },
      ]).expect(400);
    });

    it('sin ítems → 400', async () => {
      await order([]).expect(400);
      await post({ ...CUSTOMER }).expect(400);
    });
  });

  describe('#4 solo se puede pedir lo que está publicado y disponible', () => {
    it.each([
      ['variante agotada', 'azul'],
      ['variante desactivada', 'negro'],
      ['producto despublicado', 'draftVariant'],
      ['producto de categoría desactivada', 'hiddenVariant'],
    ] as const)('%s → 400', async (_label, key) => {
      await order([{ variantId: ids[key], quantity: 1 }]).expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('variantId inexistente → 400 (no 500)', async () => {
      await order([{ variantId: 'no-existe', quantity: 1 }]).expect(400);
    });
  });

  describe('#5 datos del cliente', () => {
    it('sin nombre ni teléfono cuando la tienda los exige → 400', async () => {
      await post({ items: [{ variantId: ids.rojo, quantity: 1 }] }).expect(400);
    });

    it('si la tienda permite pedidos anónimos, se acepta sin datos', async () => {
      await settings.update({ requireCustomerData: false });
      const res = await post({ items: [{ variantId: ids.rojo, quantity: 1 }] }).expect(201);
      const saved = await prisma.order.findUniqueOrThrow({ where: { code: res.body.code } });
      expect(saved).toMatchObject({ customerName: null, customerPhone: null });
    });

    it.each([
      ['nombre con salto de línea (falsificar texto del mensaje)', { customerName: 'Ana\nSISTEMA: pago confirmado' }],
      ['nombre con HTML', { customerName: '<script>alert(1)</script>' }],
      ['nombre de 1 letra', { customerName: 'A' }],
      ['teléfono con letras', { customerPhone: 'abc123' }],
      ['teléfono demasiado corto', { customerPhone: '123' }],
    ])('rechaza %s → 400', async (_label, extra) => {
      await order([{ variantId: ids.rojo, quantity: 1 }], extra).expect(400);
    });

    describe('teléfono: se guarda en formato internacional (el panel le escribe por wa.me)', () => {
      const savedPhone = async (customerPhone: string) => {
        const res = await order([{ variantId: ids.rojo, quantity: 1 }], { customerPhone }).expect(201);
        return (await prisma.order.findUniqueOrThrow({ where: { code: res.body.code } })).customerPhone;
      };

      it('un número local se completa con el código de país de la tienda', async () => {
        await settings.update({ phoneCountryCode: '57' });
        expect(await savedPhone('3009876543')).toBe('+573009876543');
      });

      it('uno con + o con 00 ya es internacional', async () => {
        await settings.update({ phoneCountryCode: '57' });
        expect(await savedPhone('+12025550123')).toBe('+12025550123');
        expect(await savedPhone('00447911123456')).toBe('+447911123456');
      });

      it('sin código de país configurado se guarda como lo escribió', async () => {
        expect(await savedPhone('3009876543')).toBe('3009876543');
      });

      it('si con el código supera 15 dígitos → 400 y no se crea el pedido', async () => {
        await settings.update({ phoneCountryCode: '57' });
        await order([{ variantId: ids.rojo, quantity: 1 }], { customerPhone: '12345678901234' }).expect(400);
        expect(await prisma.order.count()).toBe(0);
      });
    });

    it('acepta nombres con tildes, ñ y apóstrofes', async () => {
      await order([{ variantId: ids.rojo, quantity: 1 }], { customerName: "María José O'Neill Ñúñez" }).expect(
        201,
      );
    });
  });

  describe('operación', () => {
    it('la IP guardada es la real (cf-connecting-ip), no la del proxy', async () => {
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).set('cf-connecting-ip', '203.0.113.99');
      const saved = await prisma.order.findUniqueOrThrow({ where: { code: res.body.code } });
      expect(saved.clientIp).toBe('203.0.113.99');
    });

    it('rate limit: el 11º pedido en una hora desde la misma IP → 429; otra IP sigue pudiendo', async () => {
      const ip = nextIp();
      for (let i = 0; i < 10; i++) {
        await post({ items: [{ variantId: ids.verde, quantity: 1 }], ...CUSTOMER }, ip).expect(201);
      }
      await post({ items: [{ variantId: ids.verde, quantity: 1 }], ...CUSTOMER }, ip).expect(429);
      await post({ items: [{ variantId: ids.verde, quantity: 1 }], ...CUSTOMER }, nextIp()).expect(201);
    });

    it('si la tienda no configuró su WhatsApp → 503 con mensaje claro y no se crea el pedido', async () => {
      // Por la API no se puede vaciar (exige formato E.164): se simula una tienda recién creada.
      await prisma.storeSettings.update({ where: { id: 1 }, data: { whatsappNumber: '' } });
      settings.clearCache();
      const res = await order([{ variantId: ids.rojo, quantity: 1 }]).expect(503);
      expect(res.body.message).toMatch(/WhatsApp/);
      expect(await prisma.order.count()).toBe(0);
    });
  });
});
