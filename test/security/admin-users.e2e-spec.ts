import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { createAdminSession } from '../utils/admin-session.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Gestión de administradores: superficie de autenticación.
 * - Nunca se expone el hash. Nunca queda la tienda sin un admin activo.
 * - Cambiar la PROPIA contraseña exige la actual (una sesión robada no puede adueñarse de la cuenta).
 */
describe('Administradores', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;
  let adminId: string;

  const api = () => request(app.getHttpServer());
  // El cambio de contraseña tiene rate limit por IP: cada request usa una IP distinta para que un
  // caso no gaste el cupo del siguiente.
  let ipCounter = 0;
  const as = (method: 'get' | 'post' | 'patch', path: string, auth = cookie) =>
    api()
      [method](`/api/admin/users${path}`)
      .set('Cookie', auth)
      .set('cf-connecting-ip', `198.51.100.${++ipCounter % 250}`);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie, adminId } = await createAdminSession(app, 'duenio@test.local'));
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    await api().get('/api/admin/users').expect(401);
    await api().post('/api/admin/users').send({}).expect(401);
    await api().patch('/api/admin/users/x').send({ active: false }).expect(401);
    await api().post('/api/admin/users/x/password').send({ password: 'x' }).expect(401);
  });

  it('lista administradores sin el hash de la contraseña', async () => {
    const res = await as('get', '').expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ id: adminId, email: 'duenio@test.local', active: true });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
  });

  it('crea un admin (email normalizado) que puede iniciar sesión', async () => {
    const res = await as('post', '')
      .send({ email: '  Empleado@Test.Local ', name: 'Empleado', password: 'Segura12345' })
      .expect(201);
    expect(res.body).toMatchObject({ email: 'empleado@test.local', active: true });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|Segura12345/);

    await api()
      .post('/api/auth/login')
      .set('cf-connecting-ip', '198.51.100.201')
      .send({ email: 'empleado@test.local', password: 'Segura12345' })
      .expect(200);
  });

  it.each([
    ['password corta', { email: 'a@test.local', name: 'A', password: 'corta123' }],
    ['email inválido', { email: 'no-es-email', name: 'A', password: 'Segura12345' }],
    ['nombre vacío', { email: 'a@test.local', name: '', password: 'Segura12345' }],
    ['campo "active" en el alta', { email: 'a@test.local', name: 'A', password: 'Segura12345', active: false }],
    ['hash directo (mass-assignment)', { email: 'a@test.local', name: 'A', password: 'Segura12345', passwordHash: 'x' }],
  ])('rechaza %s → 400', async (_label, body) => {
    await as('post', '').send(body).expect(400);
  });

  it('email repetido → 409', async () => {
    await as('post', '').send({ email: 'duenio@test.local', name: 'X', password: 'Segura12345' }).expect(409);
  });

  it('un admin NO puede desactivarse a sí mismo', async () => {
    const res = await as('patch', `/${adminId}`).send({ active: false }).expect(409);
    expect(res.body.message).toMatch(/vos mismo/i);
  });

  it('desactivar a otro admin le corta la sesión al instante', async () => {
    const other = await createAdminSession(app, 'otro@test.local');
    await api().get('/api/auth/me').set('Cookie', other.cookie).expect(200);
    await as('patch', `/${other.adminId}`).send({ active: false }).expect(200);
    await api().get('/api/auth/me').set('Cookie', other.cookie).expect(401);
  });

  it('nunca queda la tienda sin un admin activo', async () => {
    const other = await createAdminSession(app, 'otro@test.local');
    // "otro" desactiva al dueño: todavía queda "otro" activo → se permite.
    await as('patch', `/${adminId}`, other.cookie).send({ active: false }).expect(200);
    // Si "otro" es el último activo, nadie puede desactivarlo (ni él mismo).
    await as('patch', `/${other.adminId}`, other.cookie).send({ active: false }).expect(409);
    expect(await prisma.adminUser.count({ where: { active: true } })).toBe(1);
  });

  it('cambiar la contraseña PROPIA exige la actual', async () => {
    await prisma.adminUser.update({
      where: { id: adminId },
      data: { passwordHash: await argon2.hash('Actual12345') },
    });
    await as('post', `/${adminId}/password`).send({ password: 'Nueva123456' }).expect(400);
    await as('post', `/${adminId}/password`)
      .send({ password: 'Nueva123456', currentPassword: 'Incorrecta99' })
      .expect(401);
    await as('post', `/${adminId}/password`)
      .send({ password: 'Nueva123456', currentPassword: 'Actual12345' })
      .expect(201);
    const user = await prisma.adminUser.findUniqueOrThrow({ where: { id: adminId } });
    expect(await argon2.verify(user.passwordHash, 'Nueva123456')).toBe(true);
  });

  it('restablecer la contraseña de OTRO admin no pide la suya (un solo rol)', async () => {
    const other = await createAdminSession(app, 'otro@test.local');
    await as('post', `/${other.adminId}/password`).send({ password: 'Reseteada123' }).expect(201);
  });

  it('probar la contraseña actual por fuerza bruta: el 6º intento desde la misma IP → 429', async () => {
    const attempt = () =>
      api()
        .post(`/api/admin/users/${adminId}/password`)
        .set('Cookie', cookie)
        .set('cf-connecting-ip', '203.0.113.250')
        .send({ password: 'Nueva123456', currentPassword: 'Adivinando1' });
    for (let i = 0; i < 5; i++) await attempt().expect(401);
    await attempt().expect(429);
  });

  it('password nueva corta → 400; admin inexistente → 404', async () => {
    await as('post', `/${adminId}/password`).send({ password: 'corta', currentPassword: 'x' }).expect(400);
    await as('patch', '/no-existe').send({ name: 'X' }).expect(404);
    await as('post', '/no-existe/password').send({ password: 'Reseteada123' }).expect(404);
  });
});
