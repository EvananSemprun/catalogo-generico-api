import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type { MemoryStorageService } from '../src/storage/memory-storage.service.js';
import { STORAGE_SERVICE } from '../src/storage/storage.service.js';
import { createAdminSession } from './utils/admin-session.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

const IMG = (key: string) => `https://img.ejemplo.com/${key}`;

describe('Banners (admin)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let storage: MemoryStorageService;
  let cookie: string;

  const api = () => request(app.getHttpServer());
  const create = (body: object) => api().post('/api/admin/banners').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    storage = app.get<MemoryStorageService>(STORAGE_SERVICE);
  });

  beforeEach(async () => {
    await resetDb(app);
    storage.objects.clear();
    ({ cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('todas las rutas exigen sesión', async () => {
    await api().get('/api/admin/banners').expect(401);
    await api().post('/api/admin/banners').send({ imageUrl: IMG('banner/a.webp') }).expect(401);
    await api().patch('/api/admin/banners/x').send({ title: 'x' }).expect(401);
    await api().delete('/api/admin/banners/x').expect(401);
  });

  it('crea un banner: la key del storage la deriva el servidor desde la URL', async () => {
    const res = await create({
      imageUrl: IMG('banner/abc.webp'),
      title: 'Nueva colección',
      linkUrl: '/p/lentes-aviador',
    }).expect(201);
    expect(res.body).toMatchObject({ title: 'Nueva colección', active: true, linkUrl: '/p/lentes-aviador' });
    const saved = await prisma.banner.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(saved.storageKey).toBe('banner/abc.webp');
  });

  it('no acepta storageKey del cliente (podría apuntar a un archivo ajeno)', async () => {
    await create({ imageUrl: IMG('banner/a.webp'), storageKey: 'products/otro.webp' }).expect(400);
  });

  it.each([
    ['imagen de otro dominio', { imageUrl: 'https://evil.example/banner/a.webp' }],
    ['imagen de otra carpeta del storage (no banner/)', { imageUrl: IMG('products/a.webp') }],
    ['link externo absoluto', { imageUrl: IMG('banner/a.webp'), linkUrl: 'https://evil.example' }],
    ['link protocol-relative //', { imageUrl: IMG('banner/a.webp'), linkUrl: '//evil.example' }],
    ['link con barra invertida /\\', { imageUrl: IMG('banner/a.webp'), linkUrl: '/\\evil.example' }],
    ['link javascript:', { imageUrl: IMG('banner/a.webp'), linkUrl: 'javascript:alert(1)' }],
    ['título demasiado largo', { imageUrl: IMG('banner/a.webp'), title: 'x'.repeat(81) }],
  ])('rechaza %s → 400', async (_label, body) => {
    await create(body).expect(400);
  });

  it('acepta links internos con query (filtro de categoría)', async () => {
    await create({ imageUrl: IMG('banner/a.webp'), linkUrl: '/?categoria=pla' }).expect(201);
  });

  it('máximo 8 banners', async () => {
    for (let i = 0; i < 8; i++) await create({ imageUrl: IMG(`banner/${i}.webp`) }).expect(201);
    const res = await create({ imageUrl: IMG('banner/9.webp') }).expect(400);
    expect(res.body.message).toMatch(/8/);
  });

  it('listado ordenado y reorder', async () => {
    const a = (await create({ imageUrl: IMG('banner/a.webp'), title: 'A' })).body.id;
    const b = (await create({ imageUrl: IMG('banner/b.webp'), title: 'B' })).body.id;
    await api()
      .patch('/api/admin/banners/reorder')
      .set('Cookie', cookie)
      .send({ ids: [b, a] })
      .expect(200);
    const res = await api().get('/api/admin/banners').set('Cookie', cookie).expect(200);
    expect(res.body.map((x: { title: string }) => x.title)).toEqual(['B', 'A']);
  });

  it('cambiar la imagen borra la anterior del storage', async () => {
    await storage.put('banner/vieja.webp', Buffer.from('x'), 'image/webp');
    const { body } = await create({ imageUrl: IMG('banner/vieja.webp') }).expect(201);
    await api()
      .patch(`/api/admin/banners/${body.id}`)
      .set('Cookie', cookie)
      .send({ imageUrl: IMG('banner/nueva.webp') })
      .expect(200);
    expect(storage.objects.has('banner/vieja.webp')).toBe(false);
  });

  it('borrar el banner borra su imagen; uno inexistente → 404', async () => {
    await storage.put('banner/a.webp', Buffer.from('x'), 'image/webp');
    const { body } = await create({ imageUrl: IMG('banner/a.webp') }).expect(201);
    await api().delete(`/api/admin/banners/${body.id}`).set('Cookie', cookie).expect(204);
    expect(storage.objects.size).toBe(0);
    await api().delete(`/api/admin/banners/${body.id}`).set('Cookie', cookie).expect(404);
  });
});
