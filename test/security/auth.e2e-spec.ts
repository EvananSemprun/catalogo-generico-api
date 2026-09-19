import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #13 (fuerza bruta en login) y #14 (rate limit por IP real).
 * El throttler cuenta por IP: cada caso usa su propia cf-connecting-ip para no gastar
 * el cupo de otro caso.
 */
const EMAIL = 'admin@test.local';
const PASSWORD = 'Secreta123!';
const GENERIC_ERROR = 'Credenciales inválidas';

let ipCounter = 0;
const nextIp = () => `203.0.113.${++ipCounter}`;

describe('Auth — login por cookie', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const login = (body: object, ip = nextIp()) =>
    request(app.getHttpServer()).post('/api/auth/login').set('cf-connecting-ip', ip).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetDb(app);
    await prisma.adminUser.create({
      data: { email: EMAIL, name: 'Admin', passwordHash: await argon2.hash(PASSWORD) },
    });
    await prisma.adminUser.create({
      data: {
        email: 'inactivo@test.local',
        name: 'Inactivo',
        passwordHash: await argon2.hash(PASSWORD),
        active: false,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('login correcto → 200 con cookie httpOnly y sin datos sensibles en el body', async () => {
    const res = await login({ email: EMAIL, password: PASSWORD }).expect(200);

    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/^session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    expect(res.body).toMatchObject({ email: EMAIL, name: 'Admin' });
  });

  it('normaliza el email (mayúsculas y espacios)', async () => {
    await login({ email: '  ADMIN@test.local ', password: PASSWORD }).expect(200);
  });

  it('password incorrecta → 401 con mensaje genérico', async () => {
    const res = await login({ email: EMAIL, password: 'otra-cosa' }).expect(401);
    expect(res.body.message).toBe(GENERIC_ERROR);
  });

  it('email inexistente → 401 con EL MISMO mensaje (no revela si el email existe)', async () => {
    const res = await login({ email: 'nadie@test.local', password: PASSWORD }).expect(401);
    expect(res.body.message).toBe(GENERIC_ERROR);
  });

  it('usuario desactivado → 401 con el mismo mensaje', async () => {
    const res = await login({ email: 'inactivo@test.local', password: PASSWORD }).expect(401);
    expect(res.body.message).toBe(GENERIC_ERROR);
  });

  it('campo extra en el body (mass-assignment) → 400', async () => {
    await login({ email: EMAIL, password: PASSWORD, role: 'master' }).expect(400);
  });

  it('body mal formado → 400', async () => {
    await login({ email: 'no-es-email', password: PASSWORD }).expect(400);
    await login({ email: EMAIL }).expect(400);
  });

  it('#13: el 6º intento desde la misma IP en 15 min → 429', async () => {
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      await login({ email: EMAIL, password: 'mal' }, ip).expect(401);
    }
    await login({ email: EMAIL, password: PASSWORD }, ip).expect(429);
  });

  it('#14: el cupo es por IP real (cf-connecting-ip), no por la IP del proxy', async () => {
    const attackerIp = nextIp();
    for (let i = 0; i < 5; i++) {
      await login({ email: EMAIL, password: 'mal' }, attackerIp).expect(401);
    }
    await login({ email: EMAIL, password: 'mal' }, attackerIp).expect(429);
    // Otro visitante detrás del MISMO proxy (misma IP de socket) no queda bloqueado.
    await login({ email: EMAIL, password: PASSWORD }, nextIp()).expect(200);
  });

  it('logout limpia la cookie', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/logout').expect(204);
    expect(String(res.headers['set-cookie'])).toMatch(/session=;.*Expires=Thu, 01 Jan 1970/i);
  });
});
