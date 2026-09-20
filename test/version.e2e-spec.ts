import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import { createRequire } from 'node:module';
import request from 'supertest';
import { SESSION_COOKIE } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

/**
 * Qué versión de la plantilla corre esta tienda. Detrás de la sesión: al público no le importa
 * y saber la versión exacta de un servidor le sirve a quien busca fallas conocidas.
 */
describe('GET /api/version', () => {
  let app: NestExpressApplication;
  let token: string;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb(app);
    const admin = await app.get(PrismaService).adminUser.create({
      data: { email: 'version@test.local', name: 'A', passwordHash: await argon2.hash('Secreta123!') },
    });
    token = await app.get(JwtService).signAsync({ sub: admin.id });
  });

  afterAll(async () => {
    await app.close();
  });

  it('sin sesión → 401 (la versión no se expone al público)', async () => {
    await request(app.getHttpServer()).get('/api/version').expect(401);
  });

  it('con sesión devuelve la versión del package.json', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/version')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(200);
    expect(res.body).toEqual({ api: version });
    expect(res.body.api).toMatch(/^\d+\.\d+\.\d+/);
  });
});
