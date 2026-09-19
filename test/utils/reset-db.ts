import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';

/**
 * Vacía todas las tablas, recrea la fila de settings y limpia las cachés en memoria de la app.
 * Se niega a correr fuera de una base *_test: un e2e mal configurado nunca puede borrar la
 * base de desarrollo.
 */
export async function resetDb(app: INestApplication): Promise<void> {
  if (!process.env.DATABASE_URL?.includes('_test')) {
    throw new Error('resetDb solo corre contra una base *_test');
  }
  const prisma = app.get(PrismaService);
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }
  await prisma.storeSettings.create({ data: { id: 1 } });
  app.get(SettingsService, { strict: false }).clearCache();
}
