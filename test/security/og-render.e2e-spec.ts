import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { addImage, createCategory } from '../utils/factories.js';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #15. El index.html se sirve con Open Graph armado con datos de la BD: ningún valor
 * (nombre de tienda/producto) puede inyectar HTML ni script, y el path no puede leer archivos.
 */
const TEMPLATE =
  '<!doctype html><html lang="es"><head><meta charset="UTF-8" /><!--app-head--><title>Catálogo</title></head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>';

describe('GET /api/og/render (index.html con vista previa del link)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let distDir: string;

  const render = (path: string) => request(app.getHttpServer()).get('/api/og/render').query({ path });

  beforeAll(async () => {
    distDir = mkdtempSync(join(tmpdir(), 'catalogo-dist-'));
    writeFileSync(join(distDir, 'index.html'), TEMPLATE);
    process.env.WEB_DIST_PATH = distDir;
    process.env.PUBLIC_BASE_URL = 'https://tienda.ejemplo.com';
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    await app.get(SettingsService).update({ storeName: 'Óptica Sol', description: 'Lentes con estilo' });
  });

  afterAll(async () => {
    await app.close();
    rmSync(distDir, { recursive: true, force: true });
  });

  const seedProduct = async (name: string, active = true) => {
    const category = await createCategory(app);
    const product = await prisma.product.create({
      data: { name, slug: 'aviador', basePrice: '10.00', categoryId: category.id, optionNames: [], description: 'Clásicos de metal' },
    });
    await addImage(app, product.id);
    if (active) await prisma.product.update({ where: { id: product.id }, data: { active: true } });
    return product;
  };

  it('es pública y devuelve el HTML con Open Graph de la tienda', async () => {
    const res = await render('/').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    // private: la respuesta lleva un nonce de CSP propio; un caché compartido no debe reutilizarla.
    expect(res.headers['cache-control']).toBe('private, max-age=60');
    expect(res.text).toContain('<title>Óptica Sol</title>');
    expect(res.text).toContain('<meta property="og:title" content="Óptica Sol" />');
    expect(res.text).toContain('<meta property="og:url" content="https://tienda.ejemplo.com/" />');
    expect(res.text).toContain('window.__STORE_SETTINGS__=');
    expect(res.text).toContain('/assets/index.js');
  });

  it('CSP con nonce distinto por respuesta, que coincide con el del script inline', async () => {
    const first = await render('/').expect(200);
    const second = await render('/').expect(200);
    const nonceOf = (text: string) => text.match(/<script nonce="([^"]+)">/)![1];
    const csp = first.headers['content-security-policy'];
    expect(csp).toContain(`'nonce-${nonceOf(first.text)}'`);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(nonceOf(first.text)).not.toBe(nonceOf(second.text));
  });

  it('la configuración embebida es SOLO la pública (sin límites internos ni plantilla)', async () => {
    const res = await render('/').expect(200);
    expect(res.text).not.toMatch(/maxQtyPerItem|whatsappMessageTemplate|lowStockThreshold/);
  });

  it('link de producto: título, descripción y el JPEG para compartir del producto', async () => {
    await seedProduct('Aviador Dorado');
    const res = await render('/p/aviador').expect(200);
    expect(res.text).toContain('<title>Aviador Dorado · Óptica Sol</title>');
    expect(res.text).toContain('<meta property="og:description" content="Clásicos de metal" />');
    expect(res.text).toMatch(/<meta property="og:image" content="https:\/\/img\.ejemplo\.com\/products\/img-[^"]+-og\.jpg" \/>/);
  });

  it('un producto despublicado NO se filtra en la vista previa (usa los datos de la tienda)', async () => {
    await seedProduct('Borrador secreto', false);
    const res = await render('/p/aviador').expect(200);
    expect(res.text).not.toContain('Borrador secreto');
    expect(res.text).toContain('<title>Óptica Sol</title>');
  });

  it('nombre de producto con <script> sale escapado', async () => {
    await seedProduct('<script>alert(1)</script>');
    const res = await render('/p/aviador').expect(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('nombre de tienda con intento de romper atributos y cerrar el <script> sale neutralizado', async () => {
    await prisma.storeSettings.update({
      where: { id: 1 },
      data: { storeName: '"><img src=x onerror=alert(1)></script><script>alert(2)</script>' },
    });
    app.get(SettingsService).clearCache();
    const res = await render('/').expect(200);
    expect(res.text).not.toMatch(/<img src=x onerror/);
    expect(res.text).not.toContain('</script><script>alert(2)');
    expect(res.text.match(/<script/g)).toHaveLength(2); // el de settings y el del bundle, nada más
  });

  it('/admin lleva noindex', async () => {
    const res = await render('/admin/pedidos').expect(200);
    expect(res.text).toContain('<meta name="robots" content="noindex" />');
  });

  it.each([
    ['path traversal', '/../../etc/passwd'],
    ['sin barra inicial', 'p/aviador'],
    ['caracteres raros', '/p/<script>'],
    ['demasiado largo', `/${'a'.repeat(250)}`],
  ])('rechaza %s → 400', async (_label, path) => {
    await render(path).expect(400);
  });

  it('un error inesperado al armar la página → 503 (nginx cae al estático), nunca un 500 crudo', async () => {
    const prismaService = app.get(PrismaService);
    const spy = vi.spyOn(prismaService.product, 'findFirst').mockRejectedValueOnce(new TypeError('bug inesperado'));
    const res = await render('/p/aviador').expect(503);
    expect(res.text).not.toContain('bug inesperado');
    spy.mockRestore();
  });

  it('sin el build de la web configurado → 503 (nginx cae al index.html estático)', async () => {
    const previous = process.env.WEB_DIST_PATH;
    process.env.WEB_DIST_PATH = join(distDir, 'no-existe');
    await render('/').expect(503);
    process.env.WEB_DIST_PATH = previous;
  });
});
