import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Categorías (admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let cookie: string;

  const api = () => request(app.getHttpServer());
  const create = (body: object) =>
    api().post('/api/admin/categories').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    await api().get('/api/admin/categories').expect(401);
    await api().post('/api/admin/categories').send({ name: 'X' }).expect(401);
    await api().patch('/api/admin/categories/x').send({ name: 'Y' }).expect(401);
    await api().patch('/api/admin/categories/reorder').send({ ids: [] }).expect(401);
    await api().delete('/api/admin/categories/x').expect(401);
  });

  it('crea con slug derivado del nombre', async () => {
    const res = await create({ name: 'Lentes de Sol' }).expect(201);
    expect(res.body).toMatchObject({ name: 'Lentes de Sol', slug: 'lentes-de-sol', active: true });
  });

  it('un nombre repetido genera un slug con sufijo, no un error', async () => {
    await create({ name: 'PLA' }).expect(201);
    const second = await create({ name: 'pla' }).expect(201);
    const third = await create({ name: 'PLA!' }).expect(201);
    expect(second.body.slug).toBe('pla-2');
    expect(third.body.slug).toBe('pla-3');
  });

  it('renombrar NO cambia el slug (los links compartidos no se rompen)', async () => {
    const { body } = await create({ name: 'Oftálmicos' }).expect(201);
    const res = await api()
      .patch(`/api/admin/categories/${body.id}`)
      .set('Cookie', cookie)
      .send({ name: 'Lentes oftálmicos' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Lentes oftálmicos', slug: 'oftalmicos' });
  });

  it('el slug se puede editar explícitamente, validado y único', async () => {
    const a = await create({ name: 'A' }).expect(201);
    await create({ name: 'B' }).expect(201);
    const patch = (slug: string) =>
      api().patch(`/api/admin/categories/${a.body.id}`).set('Cookie', cookie).send({ slug });
    await patch('Con Espacios').expect(400);
    await patch('b').expect(409);
    await patch('nuevo-slug').expect(200);
  });

  it('listado ordenado por sortOrder con conteo de productos', async () => {
    await create({ name: 'Uno' });
    await create({ name: 'Dos' });
    const res = await api().get('/api/admin/categories').set('Cookie', cookie).expect(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(['Uno', 'Dos']);
    expect(res.body[0]).toHaveProperty('productCount', 0);
  });

  it('reorder persiste el orden y rechaza ids desconocidos o repetidos', async () => {
    const a = (await create({ name: 'A' })).body.id;
    const b = (await create({ name: 'B' })).body.id;
    const c = (await create({ name: 'C' })).body.id;
    const reorder = (ids: string[]) =>
      api().patch('/api/admin/categories/reorder').set('Cookie', cookie).send({ ids });

    await reorder([c, a, b]).expect(200);
    const res = await api().get('/api/admin/categories').set('Cookie', cookie).expect(200);
    expect(res.body.map((x: { name: string }) => x.name)).toEqual(['C', 'A', 'B']);

    await reorder([a, 'no-existe']).expect(400);
    await reorder([a, a]).expect(400);
  });

  it('no se puede borrar una categoría con productos → 409', async () => {
    const { body } = await create({ name: 'Con productos' }).expect(201);
    await prisma.product.create({
      data: { name: 'P', slug: 'p', basePrice: '1.00', categoryId: body.id, optionNames: [] },
    });
    const res = await api()
      .delete(`/api/admin/categories/${body.id}`)
      .set('Cookie', cookie)
      .expect(409);
    expect(res.body.message).toMatch(/desactívala|mueve los productos/i);
  });

  it('borra una categoría vacía; borrar una inexistente → 404', async () => {
    const { body } = await create({ name: 'Vacía' }).expect(201);
    await api().delete(`/api/admin/categories/${body.id}`).set('Cookie', cookie).expect(204);
    await api().delete(`/api/admin/categories/${body.id}`).set('Cookie', cookie).expect(404);
    await api()
      .patch('/api/admin/categories/no-existe')
      .set('Cookie', cookie)
      .send({ name: 'X' })
      .expect(404);
  });

  it.each([
    ['nombre vacío', { name: '' }],
    ['nombre demasiado largo', { name: 'x'.repeat(61) }],
    ['imagen externa', { name: 'X', imageUrl: 'https://evil.example/a.png' }],
    ['campo inexistente', { name: 'X', sortOrder: 99 }],
    ['null en el nombre', { name: null }],
  ])('rechaza %s → 400', async (_label, body) => {
    await create(body).expect(400);
  });
});
