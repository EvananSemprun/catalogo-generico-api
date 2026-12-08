// Prepara la base de TEST para las pruebas de punta a punta de la web (Playwright):
// migraciones al día, base vacía, catálogo de demo "filamentos" y un admin con sesión firmada.
// Imprime en stdout (última línea) un JSON con la cookie de sesión para que el test hable con la API
// como admin SIN escribir ninguna contraseña. Solo corre contra una base *_test.
import 'dotenv/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { applyPreset } from '../prisma/presets/apply-preset.js';
import { filamentos } from '../prisma/presets/filamentos.js';
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from '../src/auth/session-cookie.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL_TEST;
  if (!url?.includes('_test')) throw new Error('DATABASE_URL_TEST debe apuntar a una base *_test');
  if (!process.env.JWT_SECRET) throw new Error('Falta JWT_SECRET');

  execSync('pnpm prisma migrate deploy', { stdio: 'ignore', env: { ...process.env, DATABASE_URL: url } });
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${tables.map(({ tablename }) => `"public"."${tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    await applyPreset(prisma, filamentos);
    // Un adicional para el flujo de compra con adicionales. Va acá y no en el preset: "filamentos"
    // prueba que la función apagada no deja rastro. (Por API no se puede: sin R2 los productos de
    // demo quedan publicados sin imagen y la API rechaza editarlos.)
    const kit = await prisma.product.findFirstOrThrow({ where: { name: { startsWith: 'Kit de muestras' } } });
    await prisma.addon.create({
      data: { name: 'Empaque de regalo', price: '5000', products: { create: { productId: kit.id } } },
    });
    // Contraseña aleatoria que nadie usa: la sesión se firma directamente.
    const admin = await prisma.adminUser.create({
      data: { email: 'e2e@test.local', name: 'E2E', passwordHash: await argon2.hash(randomBytes(24).toString('hex')) },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync(
      { sub: admin.id },
      { expiresIn: SESSION_TTL_SECONDS },
    );
    console.log(JSON.stringify({ cookie: `${SESSION_COOKIE}=${token}` }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`Preparación e2e fallida: ${(error as Error).message}`);
  process.exit(1);
});
