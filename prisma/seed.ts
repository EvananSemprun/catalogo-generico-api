// Seed base: fila de settings + primer admin. Idempotente (upsert): se puede correr de nuevo.
// Uso: pnpm seed   (lee SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD del .env)
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client.js';

const MIN_PASSWORD_LENGTH = 10;

function readAdminCredentials(): { email: string; password: string } {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? '';
  if (!email) throw new Error('Falta SEED_ADMIN_EMAIL en el .env');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_ADMIN_PASSWORD debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }
  return { email, password };
}

async function main(): Promise<void> {
  const { email, password } = readAdminCredentials();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    await prisma.storeSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

    // Si el admin ya existe NO se le pisa la contraseña: pudo haberla cambiado desde el admin.
    const existing = await prisma.adminUser.findUnique({ where: { email } });
    if (existing) {
      console.log(`Admin ${email} ya existía: no se modificó.`);
    } else {
      await prisma.adminUser.create({
        data: { email, name: 'Administrador', passwordHash: await argon2.hash(password) },
      });
      console.log(`Admin ${email} creado.`);
    }
    console.log('Seed completo.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`Seed fallido: ${(error as Error).message}`);
  process.exit(1);
});
