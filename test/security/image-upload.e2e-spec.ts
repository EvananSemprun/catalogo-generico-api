import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import type { MemoryStorageService } from '../../src/storage/memory-storage.service.js';
import { STORAGE_SERVICE } from '../../src/storage/storage.service.js';
import { createAdminSession } from '../utils/admin-session.js';
import { createCategory } from '../utils/factories.js';
import {
  htmlDisguisedAsJpeg,
  jpegWithExif,
  smallPng,
  svgWithScript,
} from '../utils/images.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/** Seguridad #10: solo entran imágenes reales, re-codificadas, con keys generadas por el servidor. */
describe('Subida de imágenes', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let storage: MemoryStorageService;
  let cookie: string;
  let productId: string;

  const api = () => request(app.getHttpServer());
  const upload = (buffer: Buffer, filename = 'foto.jpg', contentType = 'image/jpeg', id = productId) =>
    api()
      .post(`/api/admin/products/${id}/images`)
      .set('Cookie', cookie)
      .attach('file', buffer, { filename, contentType });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    storage = app.get<MemoryStorageService>(STORAGE_SERVICE);
  });

  beforeEach(async () => {
    await resetDb(app);
    storage.objects.clear();
    ({ cookie } = await createAdminSession(app));
    const category = await createCategory(app);
    const product = await prisma.product.create({
      data: {
        name: 'Lentes',
        slug: 'lentes',
        basePrice: '10.00',
        categoryId: category.id,
        optionNames: [],
        variants: { create: { optionValues: [], optionKey: 'default', stock: 1 } },
      },
    });
    productId = product.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('sin sesión → 401', async () => {
    await api()
      .post(`/api/admin/products/${productId}/images`)
      .attach('file', await smallPng(), 'a.png')
      .expect(401);
    await api()
      .post('/api/admin/uploads?purpose=logo')
      .attach('file', await smallPng(), 'a.png')
      .expect(401);
  });

  it('una imagen real se sube re-codificada, con key del servidor (no el nombre del usuario)', async () => {
    const res = await upload(await jpegWithExif(), '../../etc/mi-foto-privada.jpg').expect(201);

    expect(res.body.url).toMatch(/^https:\/\/img\.ejemplo\.com\/products\/[0-9a-f-]+\.webp$/);
    expect(res.body.thumbUrl).toMatch(/-thumb\.webp$/);
    expect(JSON.stringify(res.body)).not.toMatch(/mi-foto-privada|etc/);

    // Imagen, miniatura y el JPEG para compartir (WhatsApp no siempre muestra WebP en la vista previa).
    const keys = [...storage.objects.keys()].sort();
    expect(keys).toHaveLength(3);
    expect(keys.every((key) => key.startsWith('products/'))).toBe(true);
    expect(keys.filter((key) => key.endsWith('.webp'))).toHaveLength(2);
    const og = keys.find((key) => key.endsWith('-og.jpg'));
    expect(og).toBeDefined();
    expect(storage.objects.get(og!)!.contentType).toBe('image/jpeg');
  });

  it('HTML disfrazado de JPEG (nombre y Content-Type de imagen) → 400 y nada se guarda', async () => {
    await upload(htmlDisguisedAsJpeg(), 'foto.jpg', 'image/jpeg').expect(400);
    expect(storage.objects.size).toBe(0);
    expect(await prisma.productImage.count()).toBe(0);
  });

  it('SVG (puede llevar scripts) → 400', async () => {
    await upload(svgWithScript(), 'logo.svg', 'image/svg+xml').expect(400);
    expect(storage.objects.size).toBe(0);
  });

  it('archivo de más de 8 MB → 413 con mensaje en español', async () => {
    const res = await upload(Buffer.alloc(9 * 1024 * 1024, 1), 'grande.jpg').expect(413);
    expect(res.body.message).toMatch(/8 MB/);
  });

  it('request sin archivo → 400', async () => {
    await api()
      .post(`/api/admin/products/${productId}/images`)
      .set('Cookie', cookie)
      .expect(400);
  });

  it('producto inexistente → 404', async () => {
    await upload(await smallPng(), 'a.png', 'image/png', 'no-existe').expect(404);
  });

  it('máximo 10 imágenes por producto', async () => {
    const png = await smallPng();
    for (let i = 0; i < 10; i++) await upload(png, 'a.png', 'image/png').expect(201);
    const res = await upload(png, 'a.png', 'image/png').expect(400);
    expect(res.body.message).toMatch(/10/);
  });

  it('borrar la última imagen de un producto publicado lo despublica y borra los archivos', async () => {
    const { body: image } = await upload(await smallPng(), 'a.png', 'image/png').expect(201);
    await prisma.product.update({ where: { id: productId }, data: { active: true } });

    const res = await api()
      .delete(`/api/admin/products/${productId}/images/${image.id}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(res.body).toEqual({ productDeactivated: true });
    expect(storage.objects.size).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).active).toBe(false);
  });

  it('una imagen no se puede tocar a través de OTRO producto → 404', async () => {
    const { body: image } = await upload(await smallPng(), 'a.png', 'image/png').expect(201);
    const other = await prisma.product.create({
      data: {
        name: 'Otro',
        slug: 'otro',
        basePrice: '1.00',
        categoryId: (await createCategory(app)).id,
        optionNames: [],
      },
    });
    await api()
      .delete(`/api/admin/products/${other.id}/images/${image.id}`)
      .set('Cookie', cookie)
      .expect(404);
    await api()
      .patch(`/api/admin/products/${other.id}/images/${image.id}`)
      .set('Cookie', cookie)
      .send({ alt: 'x' })
      .expect(404);
    expect(await prisma.productImage.count()).toBe(1);
  });

  it('reordenar y editar el texto alternativo', async () => {
    const png = await smallPng();
    const a = (await upload(png, 'a.png', 'image/png')).body;
    const b = (await upload(png, 'b.png', 'image/png')).body;

    await api()
      .patch(`/api/admin/products/${productId}/images/reorder`)
      .set('Cookie', cookie)
      .send({ ids: [b.id, a.id] })
      .expect(200);
    await api()
      .patch(`/api/admin/products/${productId}/images/${a.id}`)
      .set('Cookie', cookie)
      .send({ alt: 'Vista lateral' })
      .expect(200);

    const images = await prisma.productImage.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(images.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(images[1].alt).toBe('Vista lateral');
  });

  it('borrar el producto borra también sus archivos del storage', async () => {
    await upload(await smallPng(), 'a.png', 'image/png').expect(201);
    expect(storage.objects.size).toBe(3);
    await api().delete(`/api/admin/products/${productId}`).set('Cookie', cookie).expect(204);
    expect(storage.objects.size).toBe(0);
  });

  describe('subidas sueltas (logo, banner, categoría, og, favicon)', () => {
    // Ojo: NO async. Un request de supertest es "thenable": si un helper async lo devuelve,
    // el await lo ejecuta antes de poder encadenar .expect().
    const uploadAsset = (purpose: string, buffer: Buffer) =>
      api()
        .post(`/api/admin/uploads?purpose=${purpose}`)
        .set('Cookie', cookie)
        .attach('file', buffer, { filename: 'x.jpg', contentType: 'image/jpeg' });

    it('og sale como JPEG (compatible con la vista previa de WhatsApp)', async () => {
      const res = await uploadAsset('og', await jpegWithExif()).expect(201);
      expect(res.body.url).toMatch(/^https:\/\/img\.ejemplo\.com\/og\/.+\.jpg$/);
      expect(res.body).toHaveProperty('storageKey');
    });

    it('un propósito no permitido → 400', async () => {
      const jpeg = await jpegWithExif();
      await uploadAsset('product', jpeg).expect(400);
      await uploadAsset('../../x', jpeg).expect(400);
    });

    it('rechaza lo que no es imagen', async () => {
      await uploadAsset('logo', htmlDisguisedAsJpeg()).expect(400);
    });
  });
});
