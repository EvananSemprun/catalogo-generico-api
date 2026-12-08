import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { applyPreset } from '../prisma/presets/apply-preset.js';
import { filamentos } from '../prisma/presets/filamentos.js';
import { lentes } from '../prisma/presets/lentes.js';
import { slugify } from '../src/common/slug/slugify.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { validateVariants } from '../src/products/variants/validate-variants.js';
import { MemoryStorageService } from '../src/storage/memory-storage.service.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

/** Los catálogos de demo prueban la regla de oro: dos rubros distintos, cero cambios de código. */
describe('Catálogos de demo (presets)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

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

  it.each([
    ['lentes', lentes],
    ['filamentos', filamentos],
  ])('los productos de "%s" cumplen las reglas de variantes de la API', (_name, preset) => {
    for (const product of preset.products) {
      const errors = validateVariants(product.optionNames, product.variants.map((v) => ({ optionValues: v.values })));
      expect({ product: product.name, errors }).toEqual({ product: product.name, errors: [] });
      expect(preset.categories).toContain(product.category);
    }
  });

  it.each([
    ['lentes', lentes],
    ['filamentos', filamentos],
  ])('"%s" se carga y queda visible en el catálogo público', async (_name, preset) => {
    await applyPreset(prisma, preset);
    const { body } = await request(app.getHttpServer()).get('/api/public/products?pageSize=48').expect(200);
    expect(body.total).toBe(preset.products.length);
    const settings = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(settings.body.storeName).toBe(preset.settings.storeName);
    // El stock inicial queda auditado, como cuando lo carga el admin.
    expect(await prisma.stockMovement.count({ where: { reason: 'INITIAL' } })).toBeGreaterThan(0);
  });

  it('con storage, sube las imágenes de demo (incluido el JPEG para compartir)', async () => {
    const storage = new MemoryStorageService();
    await applyPreset(prisma, lentes, { storage });
    const keys = [...storage.objects.keys()];
    expect(keys.filter((key) => key.endsWith('-og.jpg'))).toHaveLength(lentes.products.length);
    expect(await prisma.productImage.count()).toBe(lentes.products.length);
  });

  it('"lentes" trae adicionales de demo asignados a sus marcos, bajo su propio rótulo', async () => {
    await applyPreset(prisma, lentes);
    const settings = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(settings.body.addonsLabel).toBe('Filtros');
    expect(await prisma.addon.count()).toBe(lentes.addons!.length);

    const framed = lentes.products.find((product) => product.addons?.length)!;
    const { body } = await request(app.getHttpServer()).get(`/api/public/products/${slugify(framed.name)}`).expect(200);
    expect(body.addons.map((addon: { name: string }) => addon.name)).toEqual(framed.addons);
  });

  it('todo adicional que asigna un preset existe en su lista', () => {
    for (const preset of [lentes, filamentos]) {
      const names = (preset.addons ?? []).map((addon) => addon.name);
      for (const product of preset.products) {
        for (const name of product.addons ?? []) expect({ product: product.name, name, ok: names.includes(name) }).toMatchObject({ ok: true });
      }
    }
  });

  it('"filamentos" no usa adicionales: la función apagada no deja rastro', async () => {
    await applyPreset(prisma, filamentos);
    expect(await prisma.addon.count()).toBe(0);
    const settings = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(settings.body.addonsLabel).toBe('Adicionales');
  });

  it('se niega a correr si la tienda ya tiene productos (nunca pisa datos reales)', async () => {
    await applyPreset(prisma, filamentos);
    await expect(applyPreset(prisma, lentes)).rejects.toThrow(/ya tiene productos/);
    expect(await prisma.product.count()).toBe(filamentos.products.length);
  });
});
