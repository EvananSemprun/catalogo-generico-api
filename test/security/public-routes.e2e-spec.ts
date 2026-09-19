import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import request from 'supertest';
import { IS_PUBLIC_KEY } from '../../src/auth/public.decorator.js';
import { SESSION_COOKIE } from '../../src/auth/session-cookie.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #6. LISTA CERRADA de rutas sin autenticación.
 *
 * Si este test falla porque agregaste una ruta @Public(), preguntate si de verdad debe ser
 * pública ANTES de sumarla acá. Toda ruta que no esté en esta lista exige sesión de admin.
 */
const ALLOWED_PUBLIC_ROUTES = [
  'POST auth/login',
  'POST auth/logout',
  'GET health',
  'GET public/settings',
  'GET public/banners',
  'GET public/categories',
  'GET public/products',
  'GET public/products/:slug',
  'POST public/orders',
  'GET og/render',
].sort();

const joinPath = (...parts: unknown[]): string =>
  parts
    .flatMap((part) => (Array.isArray(part) ? part : [part]))
    .map((part) => String(part ?? '').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');

/** Recorre todos los controllers registrados y lista las rutas marcadas @Public(). */
function collectPublicRoutes(app: NestExpressApplication): string[] {
  const reflector = app.get(Reflector);
  const scanner = new MetadataScanner();
  const routes: string[] = [];

  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const { instance, metatype } = wrapper;
      if (!instance || !metatype) continue;
      const prototype = Object.getPrototypeOf(instance);
      for (const methodName of scanner.getAllMethodNames(prototype)) {
        const handler = prototype[methodName];
        const method: RequestMethod | undefined = Reflect.getMetadata(METHOD_METADATA, handler);
        if (method === undefined) continue;
        const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
        if (!isPublic) continue;
        const path = joinPath(
          Reflect.getMetadata(PATH_METADATA, metatype),
          Reflect.getMetadata(PATH_METADATA, handler),
        );
        routes.push(`${RequestMethod[method]} ${path}`);
      }
    }
  }
  return routes.sort();
}

describe('Rutas públicas y guard global', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let jwt: JwtService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
    await resetDb(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const createAdmin = (email: string, active = true) =>
    argon2
      .hash('Secreta123!')
      .then((passwordHash) =>
        prisma.adminUser.create({ data: { email, name: 'A', passwordHash, active } }),
      );

  it('solo las rutas de la allowlist están marcadas @Public()', () => {
    expect(collectPublicRoutes(app)).toEqual(ALLOWED_PUBLIC_ROUTES);
  });

  it('una ruta no pública sin cookie → 401', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });

  it('un JWT firmado con otro secreto → 401', async () => {
    const admin = await createAdmin('forjado@test.local');
    const forged = new JwtService({ secret: 'otro-secreto-que-no-es-el-del-servidor-xxxxx' });
    const token = await forged.signAsync({ sub: admin.id });
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });

  it('un JWT válido de un admin desactivado → 401 (desactivar corta la sesión viva)', async () => {
    const admin = await createAdmin('baja@test.local', false);
    const token = await jwt.signAsync({ sub: admin.id });
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });

  it('un JWT válido de un admin borrado → 401', async () => {
    const token = await jwt.signAsync({ sub: 'id-que-no-existe' });
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });

  it('un JWT expirado → 401', async () => {
    const admin = await createAdmin('expirado@test.local');
    const token = await jwt.signAsync({ sub: admin.id }, { expiresIn: -10 });
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });

  it('con sesión válida /auth/me devuelve el admin sin el hash', async () => {
    const admin = await createAdmin('ok@test.local');
    const token = await jwt.signAsync({ sub: admin.id });
    const res = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(200);
    expect(res.body).toEqual({ id: admin.id, email: 'ok@test.local', name: 'A' });
  });

  it('el token por header Authorization NO sirve (solo cookie httpOnly)', async () => {
    const admin = await createAdmin('header@test.local');
    const token = await jwt.signAsync({ sub: admin.id });
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });
});
