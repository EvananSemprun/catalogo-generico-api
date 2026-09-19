// Exporta el contrato OpenAPI a openapi.json (versionado). La web genera sus tipos desde ahí.
// Uso: pnpm openapi:export  (compila y ejecuta este archivo; no levanta el servidor HTTP)
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { writeFileSync } from 'node:fs';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { buildOpenApiDocument } from './openapi.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error'] });
configureApp(app);
const document = buildOpenApiDocument(app);
writeFileSync('openapi.json', `${JSON.stringify(document, null, 2)}\n`);
await app.close();
console.log(`openapi.json generado (${Object.keys(document.paths).length} rutas)`);
