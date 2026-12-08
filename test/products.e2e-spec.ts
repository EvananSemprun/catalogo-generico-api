import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { addImage, createCategory } from './utils/factories.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

interface VariantBody {
  id: string;
  optionValues: string[];
  stock: number;
  active: boolean;
  priceOverride: string | null;
}

describe('Productos (admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;
  let adminId: string;
  let categoryId: string;

  const api = () => request(app.getHttpServer());
  const create = (body: object) =>
    api().post('/api/admin/products').set('Cookie', cookie).send(body);
  const update = (id: string, body: object) =>
    api().patch(`/api/admin/products/${id}`).set('Cookie', cookie).send(body);

  const simpleProduct = (overrides: object = {}) => ({
    name: 'Filamento PLA',
    basePrice: 25,
    categoryId,
    optionNames: [],
    attributes: [{ label: 'Material', value: 'PLA' }],
    variants: [{ optionValues: [], initialStock: 10 }],
    ...overrides,
  });

  const colorProduct = () => ({
    name: 'Lentes Aviador',
    basePrice: 100,
    categoryId,
    optionNames: ['Color'],
    attributes: [],
    variants: [
      { optionValues: ['Negro'], initialStock: 5 },
      { optionValues: ['Dorado'], initialStock: 3, priceOverride: 120 },
    ],
  });

  const variantByValue = (variants: VariantBody[], value: string) =>
    variants.find((v) => v.optionValues[0] === value)!;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie, adminId } = await createAdminSession(app));
    categoryId = (await createCategory(app)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    await api().get('/api/admin/products').expect(401);
    await api().get('/api/admin/products/x').expect(401);
    await api().post('/api/admin/products').send(simpleProduct()).expect(401);
    await api().patch('/api/admin/products/x').send({ name: 'Y' }).expect(401);
    await api().delete('/api/admin/products/x').expect(401);
  });

  describe('crear', () => {
    it('producto simple: nace inactivo, con slug, una variante y el stock inicial auditado', async () => {
      const res = await create(simpleProduct()).expect(201);
      expect(res.body).toMatchObject({
        name: 'Filamento PLA',
        slug: 'filamento-pla',
        active: false,
        basePrice: '25.00',
        attributes: [{ label: 'Material', value: 'PLA' }],
      });
      expect(res.body.variants).toHaveLength(1);
      expect(res.body.variants[0]).toMatchObject({ optionValues: [], stock: 10, active: true });

      const movements = await prisma.stockMovement.findMany();
      expect(movements).toHaveLength(1);
      expect(movements[0]).toMatchObject({ delta: 10, reason: 'INITIAL', adminUserId: adminId });
    });

    it('producto con opciones y precio propio por variante', async () => {
      const res = await create(colorProduct()).expect(201);
      const dorado = variantByValue(res.body.variants, 'Dorado');
      expect(dorado).toMatchObject({ priceOverride: '120.00', stock: 3 });
      expect(variantByValue(res.body.variants, 'Negro').priceOverride).toBeNull();
    });

    it('stock inicial 0 no genera movimiento', async () => {
      await create(simpleProduct({ variants: [{ optionValues: [], initialStock: 0 }] })).expect(
        201,
      );
      expect(await prisma.stockMovement.count()).toBe(0);
    });

    it('variantes mal formadas → 400 con el motivo', async () => {
      const res = await create({
        ...colorProduct(),
        variants: [{ optionValues: ['Rojo'] }, { optionValues: [' rojo '] }],
      }).expect(400);
      expect(JSON.stringify(res.body.message)).toMatch(/variantes repetidas/i);
    });

    it('categoría inexistente → 400', async () => {
      await create(simpleProduct({ categoryId: 'no-existe' })).expect(400);
    });

    it('no se puede crear publicado (todavía no tiene imágenes) → 400', async () => {
      await create(simpleProduct({ active: true })).expect(400);
    });

    it.each([
      ['stock directo en la variante (mass-assignment)', { variants: [{ optionValues: [], stock: 99 }] }],
      ['slug en el alta', { slug: 'x' }],
      ['precio negativo', { basePrice: -1 }],
      ['precio con 3 decimales', { basePrice: 1.999 }],
      ['precio como string', { basePrice: '25' }],
      ['más de 20 atributos', { attributes: Array.from({ length: 21 }, () => ({ label: 'a', value: 'b' })) }],
      ['stock inicial negativo', { variants: [{ optionValues: [], initialStock: -5 }] }],
      ['sin variantes', { variants: [] }],
    ])('rechaza %s → 400', async (_label, overrides) => {
      await create(simpleProduct(overrides)).expect(400);
    });
  });

  describe('actualizar variantes', () => {
    it('costo por variante: se crea, se cambia, omitido no se toca y null lo vacía', async () => {
      const created = await create(
        simpleProduct({ variants: [{ optionValues: [], initialStock: 10, cost: 12.5 }] }),
      ).expect(201);
      const id = created.body.variants[0].id;
      expect(created.body.variants[0].cost).toBe('12.50');

      const changed = await update(created.body.id, { variants: [{ id, optionValues: [], cost: 14 }] }).expect(200);
      expect(changed.body.variants[0].cost).toBe('14.00');

      const omitted = await update(created.body.id, { variants: [{ id, optionValues: [] }] }).expect(200);
      expect(omitted.body.variants[0].cost).toBe('14.00');

      const cleared = await update(created.body.id, { variants: [{ id, optionValues: [], cost: null }] }).expect(200);
      expect(cleared.body.variants[0].cost).toBeNull();
    });

    it.each([
      ['negativo', -1],
      ['con 3 decimales', 1.234],
      ['como texto', '10'],
    ])('costo %s → 400', async (_label, cost) => {
      await create(simpleProduct({ variants: [{ optionValues: [], cost }] })).expect(400);
    });

    it('initialStock en una variante EXISTENTE se ignora: el stock solo cambia por pedidos o ajustes', async () => {
      const { body } = await create(simpleProduct()).expect(201);
      const variant = body.variants[0];
      const res = await update(body.id, {
        variants: [{ id: variant.id, optionValues: [], initialStock: 999 }],
      }).expect(200);
      expect(res.body.variants[0].stock).toBe(10);
      expect(await prisma.stockMovement.count()).toBe(1);
    });

    it('una variante nueva se crea con su movimiento INITIAL', async () => {
      const { body } = await create(colorProduct()).expect(201);
      const res = await update(body.id, {
        variants: [
          ...body.variants.map((v: VariantBody) => ({ id: v.id, optionValues: v.optionValues })),
          { optionValues: ['Carey'], initialStock: 7 },
        ],
      }).expect(200);
      expect(variantByValue(res.body.variants, 'Carey')).toMatchObject({ stock: 7, active: true });
      expect(await prisma.stockMovement.count({ where: { delta: 7 } })).toBe(1);
    });

    it('una variante que no viene se DESACTIVA, no se borra', async () => {
      const { body } = await create(colorProduct()).expect(201);
      const negro = variantByValue(body.variants, 'Negro');
      const res = await update(body.id, {
        variants: [{ id: negro.id, optionValues: ['Negro'] }],
      }).expect(200);
      expect(variantByValue(res.body.variants, 'Dorado').active).toBe(false);
      expect(await prisma.productVariant.count()).toBe(2);
    });

    it('volver a agregar una combinación desactivada la REACTIVA con su stock (no duplica)', async () => {
      const { body } = await create(colorProduct()).expect(201);
      const negro = variantByValue(body.variants, 'Negro');
      const dorado = variantByValue(body.variants, 'Dorado');
      await update(body.id, { variants: [{ id: negro.id, optionValues: ['Negro'] }] }).expect(200);

      const res = await update(body.id, {
        variants: [
          { id: negro.id, optionValues: ['Negro'] },
          { optionValues: ['dorado'], initialStock: 50 },
        ],
      }).expect(200);
      const reactivated = variantByValue(res.body.variants, 'dorado');
      expect(reactivated).toMatchObject({ id: dorado.id, active: true, stock: 3 });
      expect(await prisma.productVariant.count()).toBe(2);
    });

    it('intercambiar valores entre dos variantes en un mismo guardado funciona', async () => {
      const { body } = await create(colorProduct()).expect(201);
      const negro = variantByValue(body.variants, 'Negro');
      const dorado = variantByValue(body.variants, 'Dorado');
      const res = await update(body.id, {
        variants: [
          { id: negro.id, optionValues: ['Dorado'] },
          { id: dorado.id, optionValues: ['Negro'] },
        ],
      }).expect(200);
      expect(variantByValue(res.body.variants, 'Dorado').id).toBe(negro.id);
      expect(variantByValue(res.body.variants, 'Negro').id).toBe(dorado.id);
    });

    it('el mismo id de variante dos veces → 400 y nada cambia', async () => {
      const { body } = await create(simpleProduct({ variants: [{ optionValues: [] }] })).expect(201);
      const id = body.variants[0].id;
      await update(body.id, {
        variants: [
          { id, optionValues: [], sku: 'SKU-A' },
          { id, optionValues: [], sku: 'SKU-B' },
        ],
      }).expect(400);
      expect((await prisma.productVariant.findUniqueOrThrow({ where: { id } })).sku).toBeNull();
    });

    it('una variante de OTRO producto no se puede tocar → 400', async () => {
      const a = (await create(simpleProduct())).body;
      const b = (await create(simpleProduct({ name: 'Otro' }))).body;
      await update(a.id, {
        variants: [{ id: b.variants[0].id, optionValues: [] }],
      }).expect(400);
      const untouched = await prisma.productVariant.findUniqueOrThrow({
        where: { id: b.variants[0].id },
      });
      expect(untouched.productId).toBe(b.id);
    });

    it('cambiar las opciones sin mandar las variantes → 400', async () => {
      const { body } = await create(colorProduct()).expect(201);
      await update(body.id, { optionNames: ['Color', 'Talla'] }).expect(400);
    });

    it('cambiar las opciones con variantes nuevas desactiva las viejas', async () => {
      const { body } = await create(colorProduct()).expect(201);
      const res = await update(body.id, {
        optionNames: ['Color', 'Talla'],
        variants: [{ optionValues: ['Negro', 'M'], initialStock: 1 }],
      }).expect(200);
      expect(res.body.optionNames).toEqual(['Color', 'Talla']);
      expect(res.body.variants.filter((v: VariantBody) => v.active)).toHaveLength(1);
    });
  });

  describe('publicar', () => {
    it('sin imagen no se puede publicar; con imagen sí', async () => {
      const { body } = await create(simpleProduct()).expect(201);
      const res = await update(body.id, { active: true }).expect(400);
      expect(res.body.message).toMatch(/imagen/i);

      await addImage(app, body.id);
      await update(body.id, { active: true }).expect(200);
    });

    it('un producto publicado no puede quedarse sin variantes activas', async () => {
      const { body } = await create(colorProduct()).expect(201);
      await addImage(app, body.id);
      await update(body.id, { active: true }).expect(200);
      await update(body.id, {
        variants: body.variants.map((v: VariantBody) => ({
          id: v.id,
          optionValues: v.optionValues,
          active: false,
        })),
      }).expect(400);
    });
  });

  describe('leer y borrar', () => {
    it('listado paginado con stock total, rango de precios y filtros', async () => {
      await create(simpleProduct()).expect(201);
      await create(colorProduct()).expect(201);

      const all = await api().get('/api/admin/products').set('Cookie', cookie).expect(200);
      expect(all.body.total).toBe(2);
      const lentes = all.body.items.find((p: { name: string }) => p.name === 'Lentes Aviador');
      expect(lentes).toMatchObject({ totalStock: 8, variantCount: 2, priceMin: '100.00', priceMax: '120.00' });

      const search = await api()
        .get('/api/admin/products?q=aviador')
        .set('Cookie', cookie)
        .expect(200);
      expect(search.body.items.map((p: { name: string }) => p.name)).toEqual(['Lentes Aviador']);

      const low = await api()
        .get('/api/admin/products?lowStock=true')
        .set('Cookie', cookie)
        .expect(200);
      expect(low.body.items.map((p: { name: string }) => p.name)).toEqual(['Lentes Aviador']);

      await api().get('/api/admin/products?pageSize=101').set('Cookie', cookie).expect(400);
    });

    it('detalle inexistente → 404', async () => {
      await api().get('/api/admin/products/no-existe').set('Cookie', cookie).expect(404);
    });

    it('no se puede borrar un producto con pedidos → 409', async () => {
      const { body } = await create(simpleProduct()).expect(201);
      await prisma.order.create({
        data: {
          code: 'AAA-BBB',
          total: '25.00',
          clientIp: '1.1.1.1',
          items: {
            create: {
              variantId: body.variants[0].id,
              productId: body.id,
              productName: 'Filamento PLA',
              categoryName: 'x',
              variantLabel: 'Único',
              unitPrice: '25.00',
              quantity: 1,
              lineTotal: '25.00',
            },
          },
        },
      });
      const res = await api()
        .delete(`/api/admin/products/${body.id}`)
        .set('Cookie', cookie)
        .expect(409);
      expect(res.body.message).toMatch(/desactívalo/i);
    });

    it('borra un producto sin pedidos', async () => {
      const { body } = await create(simpleProduct()).expect(201);
      await api().delete(`/api/admin/products/${body.id}`).set('Cookie', cookie).expect(204);
      expect(await prisma.product.count()).toBe(0);
      expect(await prisma.productVariant.count()).toBe(0);
    });
  });

  describe('adicionales asignados (addonIds)', () => {
    const addon = (name: string, price = '5.00', active = true) =>
      prisma.addon.create({ data: { name, price, active } });

    it('crear con addonIds los asigna; el admin los ve ordenados por sortOrder', async () => {
      const a = await addon('A');
      const b = await addon('B', '3.00', false); // inactivo: se puede asignar igual
      await prisma.addon.update({ where: { id: a.id }, data: { sortOrder: 2 } });
      const res = await create(simpleProduct({ addonIds: [a.id, b.id] })).expect(201);
      expect(res.body.addonIds).toEqual([b.id, a.id]);
    });

    it('sin addonIds nace sin adicionales', async () => {
      const res = await create(simpleProduct()).expect(201);
      expect(res.body.addonIds).toEqual([]);
    });

    it('update: omitir no toca la asignación; [] la vacía; reemplaza el conjunto', async () => {
      const a = await addon('A');
      const b = await addon('B');
      const { body } = await create(simpleProduct({ addonIds: [a.id] })).expect(201);
      const kept = await update(body.id, { name: 'Otro nombre' }).expect(200);
      expect(kept.body.addonIds).toEqual([a.id]);
      const replaced = await update(body.id, { addonIds: [b.id] }).expect(200);
      expect(replaced.body.addonIds).toEqual([b.id]);
      const cleared = await update(body.id, { addonIds: [] }).expect(200);
      expect(cleared.body.addonIds).toEqual([]);
    });

    it.each([
      ['un id inexistente', (ids: string[]) => [ids[0], 'no-existe']],
      ['ids repetidos', (ids: string[]) => [ids[0], ids[0]]],
      ['no es array de strings', () => [1]],
      ['null en update', () => null],
      ['más de 20', () => Array.from({ length: 21 }, (_, i) => `id-${i}`)],
    ])('rechaza %s → 400 y no toca nada', async (_caso, build) => {
      const a = await addon('A');
      const { body } = await create(simpleProduct({ addonIds: [a.id] })).expect(201);
      await update(body.id, { addonIds: build([a.id]) }).expect(400);
      expect(await prisma.productAddon.count({ where: { productId: body.id } })).toBe(1);
      await create(simpleProduct({ name: 'Otro', addonIds: build([a.id]) ?? 'x' })).expect(400);
    });
  });
});
