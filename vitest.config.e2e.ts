import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Antes de cargar la app: apunta DATABASE_URL a la base *_test.
    setupFiles: ['./test/utils/load-test-env.ts'],
    // Una vez por corrida: migraciones al día en la base de test.
    globalSetup: ['./test/utils/global-setup.ts'],
    // Todos los e2e comparten la misma BD de test: en serie, nunca en paralelo.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
