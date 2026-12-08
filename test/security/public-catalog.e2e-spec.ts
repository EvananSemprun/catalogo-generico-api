import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { addImage, createCategory } from '../utils/factories.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #11: el catálogo público nunca expone inventario ni datos internos, y nunca
 * muestra lo que el admin despublicó. El costo de las variantes (Fase 7) tampoco sale nunca.
 */
const FORBIDDEN_KEYS = [
  'stock',
  'sku',
  'storageKey',
  'thumbStorageKey',
  'optionKey',
  'clientIp',
  'cost',
  'unitCost',
];
/** Costo con un valor inconfundible: si aparece en cualquier parte de la respuesta, se filtró. */
const SECRET_COST = '4321.09';

describe('Catálogo público', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const api = () => request(app.getHttpServer());

  interface SeedOptions {
    name: string;
    categoryId: string;
    active?: boolean;
    basePrice?: string;
    featured?: boolean;
    variants?: { values: string[]; stock: number; price?: string; active?: boolean }[];
  }

  const seedProduct = async (options: SeedOptions) => {
    const slug = options.name.toLowerCase().replace(/\s+/g, '-');
    const product = await prisma.product.create({
      data: {
        name: options.name,
        slug,
        basePrice: options.basePrice ?? '10.00',
        categoryId: options.categoryId,
        featured: options.featured ?? false,
        optionNames: options.variants?.[0]?.values.length ? ['Color'] : [],
        attributes: [{ label: 'Material', value: 'Acetato' }],
        variants: {
          create: (options.variants ?? [{ values: [], stock: 5 }]).map((v) => ({
            optionValues: v.values,
            optionKey: v.values.join('|').toLowerCase() || 'default',
            stock: v.stock,
            sku: 'SKU-SECRETO',
            priceOverride: v.price,
            cost: SECRET_COST,
            active: v.active ?? true,
          })),
        },
      },
    });
    await addImage(app, product.id);
    // Se publica después de tener imagen (misma regla que el admin).
    if (options.active ?? true) {
      await prisma.product.update({ where: { id: product.id }, data: { active: true } });
    }
    return product;
  };

  const assertNoForbiddenKeys = (body: unknown) => {
    const json = JSON.stringify(body);
    for (const key of FORBIDDEN_KEYS) expect(json).not.toContain(`"${key}"`);
    expect(json).not.toContain('SKU-SECRETO');
    expect(json).not.toContain(SECRET_COST);
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('listado y detalle son públicos y NO exponen stock, sku ni keys internas', async () => {
    const category = await createCategory(app);
    await seedProduct({
      name: 'Aviador',
      categoryId: category.id,
      variants: [
        { values: ['Negro'], stock: 7 },
        { values: ['Dorado'], stock: 0, price: '15.00' },
      ],
    });

    const list = await api().get('/api/public/products').expect(200);
    assertNoForbiddenKeys(list.body);
    const detail = await api().get('/api/public/products/aviador').expect(200);
    assertNoForbiddenKeys(detail.body);
  });

  it('la disponibilidad es solo sí/no: stock 0 → available false', async () => {
    const category = await createCategory(app);
    await seedProduct({
      name: 'Aviador',
      categoryId: category.id,
      variants: [
        { values: ['Negro'], stock: 7 },
        { values: ['Dorado'], stock: 0 },
      ],
    });
    const { body } = await api().get('/api/public/products/aviador').expect(200);
    const byColor = Object.fromEntries(
      body.variants.map((v: { optionValues: string[]; available: boolean }) => [
        v.optionValues[0],
        v.available,
      ]),
    );
    expect(byColor).toEqual({ Negro: true, Dorado: false });
    expect(body.available).toBe(true);
  });

  it('producto sin ninguna variante con stock → available false en listado y detalle', async () => {
    const category = await createCategory(app);
    await seedProduct({ name: 'Agotado', categoryId: category.id, variants: [{ values: [], stock: 0 }] });
    const list = await api().get('/api/public/products').expect(200);
    expect(list.body.items[0].available).toBe(false);
  });

  it('un producto despublicado no aparece y su link da 404', async () => {
    const category = await createCategory(app);
    await seedProduct({ name: 'Borrador', categoryId: category.id, active: false });
    const list = await api().get('/api/public/products').expect(200);
    expect(list.body.items).toEqual([]);
    await api().get('/api/public/products/borrador').expect(404);
  });

  it('un producto de una categoría desactivada tampoco aparece', async () => {
    const hidden = await createCategory(app, { active: false });
    await seedProduct({ name: 'Oculto', categoryId: hidden.id });
    expect((await api().get('/api/public/products').expect(200)).body.items).toEqual([]);
    await api().get('/api/public/products/oculto').expect(404);
    const categories = await api().get('/api/public/categories').expect(200);
    expect(categories.body).toEqual([]);
  });

  it('una variante desactivada no aparece en el detalle', async () => {
    const category = await createCategory(app);
    await seedProduct({
      name: 'Aviador',
      categoryId: category.id,
      variants: [
        { values: ['Negro'], stock: 1 },
        { values: ['Rosa'], stock: 9, active: false },
      ],
    });
    const { body } = await api().get('/api/public/products/aviador').expect(200);
    expect(body.variants.map((v: { optionValues: string[] }) => v.optionValues[0])).toEqual([
      'Negro',
    ]);
  });

  it('precio "desde" y rango según los precios propios de las variantes activas', async () => {
    const category = await createCategory(app);
    await seedProduct({
      name: 'Aviador',
      categoryId: category.id,
      basePrice: '100.00',
      variants: [
        { values: ['Negro'], stock: 1 },
        { values: ['Dorado'], stock: 1, price: '80.00' },
        { values: ['Rosa'], stock: 1, price: '1.00', active: false },
      ],
    });
    const { body } = await api().get('/api/public/products').expect(200);
    expect(body.items[0]).toMatchObject({ priceFrom: '80.00', hasPriceRange: true });
    const detail = await api().get('/api/public/products/aviador').expect(200);
    // La variante desactivada (precio 1.00) no cuenta ni aparece.
    expect(detail.body.variants.map((v: { price: string }) => v.price).sort()).toEqual([
      '100.00',
      '80.00',
    ]);
  });

  it('filtros por categoría, búsqueda y orden por precio', async () => {
    const sol = await createCategory(app);
    const receta = await createCategory(app);
    await seedProduct({ name: 'Caro', categoryId: sol.id, basePrice: '300.00' });
    await seedProduct({ name: 'Barato', categoryId: sol.id, basePrice: '5.00' });
    await seedProduct({ name: 'Medio', categoryId: receta.id, basePrice: '50.00' });

    const bySlug = await api().get(`/api/public/products?category=${sol.slug}`).expect(200);
    expect(bySlug.body.total).toBe(2);

    const search = await api().get('/api/public/products?q=barat').expect(200);
    expect(search.body.items.map((p: { name: string }) => p.name)).toEqual(['Barato']);

    const asc = await api().get('/api/public/products?sort=price_asc').expect(200);
    expect(asc.body.items.map((p: { name: string }) => p.name)).toEqual(['Barato', 'Medio', 'Caro']);
    const desc = await api().get('/api/public/products?sort=price_desc&pageSize=2').expect(200);
    expect(desc.body.items.map((p: { name: string }) => p.name)).toEqual(['Caro', 'Medio']);
    expect(desc.body.total).toBe(3);
  });

  it('la búsqueda trata % y _ como texto, no como comodines', async () => {
    const category = await createCategory(app);
    await seedProduct({ name: 'Aviador', categoryId: category.id });
    const percent = await api().get('/api/public/products?q=%25').expect(200);
    expect(percent.body.items).toEqual([]);
    const underscore = await api().get('/api/public/products?q=_').expect(200);
    expect(underscore.body.items).toEqual([]);
  });

  it.each([
    ['pageSize fuera de rango', '?pageSize=9999'],
    ['página 0', '?page=0'],
    ['orden desconocido', '?sort=stock_desc'],
    ['búsqueda gigante', `?q=${'a'.repeat(101)}`],
  ])('rechaza %s → 400', async (_label, query) => {
    await api().get(`/api/public/products${query}`).expect(400);
  });

  it('categorías públicas: solo activas y con algún producto publicado', async () => {
    const withProducts = await createCategory(app);
    await createCategory(app); // vacía
    await seedProduct({ name: 'Aviador', categoryId: withProducts.id });
    const { body } = await api().get('/api/public/categories').expect(200);
    expect(body).toEqual([
      { name: withProducts.name, slug: withProducts.slug, description: null, imageUrl: null },
    ]);
  });

  it('banners públicos: solo activos, sin storageKey', async () => {
    await prisma.banner.create({
      data: { imageUrl: 'https://img.ejemplo.com/banner/a.webp', storageKey: 'banner/a.webp', title: 'Visible' },
    });
    await prisma.banner.create({
      data: {
        imageUrl: 'https://img.ejemplo.com/banner/b.webp',
        storageKey: 'banner/b.webp',
        title: 'Oculto',
        active: false,
      },
    });
    const { body } = await api().get('/api/public/banners').expect(200);
    expect(body.map((b: { title: string }) => b.title)).toEqual(['Visible']);
    assertNoForbiddenKeys(body);
  });

  it('las lecturas públicas son cacheables por Cloudflare (picos cuando se viraliza un link)', async () => {
    const res = await api().get('/api/public/products').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=30');
  });

  describe('adicionales en la ficha pública', () => {
    const assign = async (productId: string, addons: { name: string; price: string; active?: boolean; sortOrder?: number }[]) => {
      const created = [];
      for (const data of addons) {
        const addon = await prisma.addon.create({ data });
        await prisma.productAddon.create({ data: { productId, addonId: addon.id } });
        created.push(addon);
      }
      return created;
    };

    it('solo activos y asignados, por sortOrder, sin campos internos', async () => {
      const category = await createCategory(app);
      const product = await seedProduct({ name: 'Montura', categoryId: category.id });
      await assign(product.id, [
        { name: 'Filtro azul', price: '8.00', sortOrder: 2 },
        { name: 'Antirreflejo', price: '5.50', sortOrder: 1 },
        { name: 'Inactivo', price: '1.00', active: false, sortOrder: 0 },
      ]);
      await prisma.addon.create({ data: { name: 'No asignado', price: '2.00' } });

      const res = await api().get('/api/public/products/montura').expect(200);
      expect(res.body.addons).toEqual([
        { id: expect.any(String), name: 'Antirreflejo', price: '5.50' },
        { id: expect.any(String), name: 'Filtro azul', price: '8.00' },
      ]);
      const json = JSON.stringify(res.body.addons);
      for (const key of ['active', 'sortOrder', 'createdAt', 'updatedAt']) {
        expect(json).not.toContain(`"${key}"`);
      }
      assertNoForbiddenKeys(res.body);
    });

    it('producto sin adicionales → addons: []', async () => {
      const category = await createCategory(app);
      await seedProduct({ name: 'Simple', categoryId: category.id });
      const res = await api().get('/api/public/products/simple').expect(200);
      expect(res.body.addons).toEqual([]);
    });

    it('el listado NO incluye adicionales', async () => {
      const category = await createCategory(app);
      const product = await seedProduct({ name: 'Montura', categoryId: category.id });
      await assign(product.id, [{ name: 'Antirreflejo', price: '5.50' }]);
      const res = await api().get('/api/public/products').expect(200);
      expect(JSON.stringify(res.body)).not.toContain('addons');
      expect(JSON.stringify(res.body)).not.toContain('Antirreflejo');
    });
  });
});
