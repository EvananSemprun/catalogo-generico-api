import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Infraestructura e2e', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('corre contra la base de test, nunca la de desarrollo', async () => {
    const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
    expect(db).toMatch(/_test$/);
  });

  it('resetDb deja la BD vacía con la fila única de settings', async () => {
    await resetDb(app);
    expect(await prisma.storeSettings.count()).toBe(1);
    expect(await prisma.product.count()).toBe(0);
  });

  it('la BD rechaza stock negativo aunque la app lo intente (CHECK)', async () => {
    await resetDb(app);
    const category = await prisma.category.create({ data: { name: 'C', slug: 'c' } });
    const product = await prisma.product.create({
      data: { name: 'P', slug: 'p', basePrice: '10.00', categoryId: category.id, optionNames: [] },
    });
    await expect(
      prisma.productVariant.create({
        data: { productId: product.id, optionValues: [], optionKey: 'default', stock: -1 },
      }),
    ).rejects.toThrow();
  });

  it('la BD rechaza una segunda fila de settings (CHECK id = 1)', async () => {
    await resetDb(app);
    await expect(prisma.storeSettings.create({ data: { id: 2 } })).rejects.toThrow();
  });
});
