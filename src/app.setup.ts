import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { PrismaExceptionFilter } from './common/errors/prisma-exception.filter.js';

/**
 * Configuración compartida por main.ts y por los tests e2e: los e2e deben correr contra
 * EXACTAMENTE el mismo pipe y middlewares que producción (regla anti-exploit).
 */
export function configureApp(app: NestExpressApplication): void {
  // nginx corre en el mismo VPS: es el único proxy directo en el que confiamos.
  app.set('trust proxy', 'loopback');
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      // Un campo que no está en el DTO (precio, total, rol, estado...) → 400, no se ignora en silencio.
      forbidNonWhitelisted: true,
      transform: true,
      // Sin conversión implícita: "2" (string) NO es un entero válido.
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter));
}
