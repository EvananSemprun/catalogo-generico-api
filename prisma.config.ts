// Prisma 7 no carga el .env solo: se carga acá para los comandos del CLI (migrate, generate, seed).
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // process.env y no env(): env() lanza si falta la variable, y eso rompía `pnpm install` en un
    // clon nuevo (el postinstall corre `prisma generate`, que no necesita la base). Los comandos que
    // sí la usan (migrate, seed) fallan igual sin ella, con su propio error.
    url: process.env.DATABASE_URL,
  },
});
