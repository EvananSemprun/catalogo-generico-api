// Corre UNA vez antes de toda la suite e2e: deja la base de test con las migraciones al día.
import 'dotenv/config';
import { execSync } from 'node:child_process';

export default function setup(): void {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl || !testUrl.includes('_test')) {
    throw new Error('DATABASE_URL_TEST debe estar definida y apuntar a una base *_test');
  }
  execSync('pnpm prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: testUrl },
  });
}
