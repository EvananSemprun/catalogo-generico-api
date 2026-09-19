// Corre en cada worker de Vitest ANTES de importar la app: la apunta a la base *_test.
import 'dotenv/config';

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl || !testUrl.includes('_test')) {
  throw new Error('DATABASE_URL_TEST debe estar definida y apuntar a una base *_test');
}

process.env.DATABASE_URL = testUrl;
process.env.NODE_ENV = 'test';
