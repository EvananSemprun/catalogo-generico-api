// Catálogo de DEMOSTRACIÓN para mostrarle la plantilla a un cliente.
// Uso: pnpm seed:demo --preset=lentes | --preset=filamentos
// Se niega a correr si la tienda ya tiene productos (nunca pisa datos reales).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { R2StorageService } from '../src/storage/r2-storage.service.js';
import { applyPreset } from './presets/apply-preset.js';
import { filamentos } from './presets/filamentos.js';
import { lentes } from './presets/lentes.js';

const PRESETS = { lentes, filamentos };
const R2_VARS = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL'];

async function main(): Promise<void> {
  const name = process.argv.find((arg) => arg.startsWith('--preset='))?.split('=')[1];
  const preset = PRESETS[name as keyof typeof PRESETS];
  if (!preset) throw new Error(`Indica el catálogo: --preset=${Object.keys(PRESETS).join(' | --preset=')}`);

  const storage = R2_VARS.every((key) => process.env[key]) ? new R2StorageService() : undefined;
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    console.log(`Cargando catálogo de demo "${name}"...`);
    await applyPreset(prisma, preset, { storage, log: console.log });
    console.log('Listo. Recuerda configurar el WhatsApp real de la tienda en el admin.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`No se pudo cargar el catálogo de demo: ${(error as Error).message}`);
  process.exit(1);
});
