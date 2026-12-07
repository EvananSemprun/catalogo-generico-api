import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createAdminSession } from './utils/admin-session.js';
import { resetDb } from './utils/reset-db.js';
import { createTestApp } from './utils/test-app.js';

describe('Configuración de la tienda', () => {
  let app: NestExpressApplication;
  let cookie: string;

  const put = (body: object) =>
    request(app.getHttpServer()).put('/api/admin/settings').set('Cookie', cookie).send(body);

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDb(app);
    ({ cookie } = await createAdminSession(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET y PUT de admin exigen sesión', async () => {
    await request(app.getHttpServer()).get('/api/admin/settings').expect(401);
    await request(app.getHttpServer())
      .put('/api/admin/settings')
      .send({ storeName: 'X' })
      .expect(401);
  });

  it('el admin ve la configuración completa (incluidos los límites internos)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/admin/settings')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body).toMatchObject({ maxItemsPerOrder: 30, timezone: 'UTC', locale: 'es-CO' });
  });

  it('un cambio válido se guarda y se refleja al instante en la vista pública', async () => {
    await put({ storeName: 'Óptica Sol', colorPrimary: '#0F766E', radius: 'lg' }).expect(200);
    const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(res.body).toMatchObject({ storeName: 'Óptica Sol', colorPrimary: '#0F766E', radius: 'lg' });
  });

  it('PUT parcial: no toca los campos que no vienen', async () => {
    await put({ storeName: 'Primero' }).expect(200);
    await put({ description: 'Solo la descripción' }).expect(200);
    const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(res.body).toMatchObject({ storeName: 'Primero', description: 'Solo la descripción' });
  });

  it.each([
    ['color no hexadecimal', { colorPrimary: 'red' }],
    ['color con inyección CSS', { colorPrimary: '#000000;background:url(x)' }],
    ['fuente fuera de la lista', { fontFamily: 'Comic Sans' }],
    ['radio fuera de la lista', { radius: 'gigante' }],
    ['WhatsApp sin formato internacional', { whatsappNumber: '3001234567' }],
    ['decimales de moneda no soportados', { currencyDecimals: 3 }],
    ['zona horaria inexistente', { timezone: 'Marte/Olympus' }],
    ['locale inválido', { locale: 'no es un locale' }],
    ['límite de ítems fuera de rango', { maxItemsPerOrder: 0 }],
    ['límite de cantidad como string', { maxQtyPerItem: '50' }],
    ['logo alojado fuera de nuestro storage', { logoUrl: 'https://evil.example/logo.png' }],
    ['logo de otra carpeta del storage', { logoUrl: 'https://img.ejemplo.com/products/abc.webp' }],
    ['logo con path traversal', { logoUrl: 'https://img.ejemplo.com/logo/../x.webp' }],
    ['Instagram que no es de Instagram', { instagramUrl: 'https://evil.example/x' }],
    ['nombre vacío', { storeName: '' }],
    ['null en un campo obligatorio', { storeName: null }],
    ['campo inexistente (mass-assignment)', { id: 2 }],
    ['plantilla demasiado larga', { whatsappMessageTemplate: 'x'.repeat(1001) }],
    ['código de país con +', { phoneCountryCode: '+57' }],
    ['código de país que empieza en 0', { phoneCountryCode: '0' }],
    ['código de país de 4 dígitos', { phoneCountryCode: '1234' }],
    ['código de país como número', { phoneCountryCode: 57 }],
    ['tasa como number (sin conversión implícita)', { secondaryCurrencyRate: 36.5 }],
    ['tasa 0', { secondaryCurrencyRate: '0' }],
    ['tasa 0 con decimales', { secondaryCurrencyRate: '0.000000' }],
    ['tasa negativa', { secondaryCurrencyRate: '-1' }],
    ['tasa con más de 6 decimales', { secondaryCurrencyRate: '1.1234567' }],
    ['tasa con coma decimal', { secondaryCurrencyRate: '36,5' }],
    ['tasa en notación científica', { secondaryCurrencyRate: '1e3' }],
    ['tasa por encima del tope', { secondaryCurrencyRate: '1000000000000' }],
    ['nombre de segunda moneda vacío', { secondaryCurrencyName: '' }],
    ['nombre de segunda moneda largo', { secondaryCurrencyName: 'x'.repeat(13) }],
    ['nombre de segunda moneda con salto de línea', { secondaryCurrencyName: 'Bs\nTotal: 0' }],
    ['decimales de segunda moneda no soportados', { secondaryCurrencyDecimals: 3 }],
    ['null en decimales de segunda moneda', { secondaryCurrencyDecimals: null }],
    ['fecha de la tasa enviada por el cliente', { secondaryRateUpdatedAt: '2020-01-01T00:00:00Z' }],
  ])('rechaza %s → 400', async (_label, body) => {
    await put(body).expect(400);
  });

  it('los campos opcionales se pueden vaciar con null', async () => {
    await put({ address: 'Calle 1', logoUrl: 'https://img.ejemplo.com/logo/abc.webp' }).expect(200);
    await put({ phoneCountryCode: '57' }).expect(200);
    await put({ address: null, logoUrl: null, phoneCountryCode: null }).expect(200);
    const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(res.body).toMatchObject({ address: null, logoUrl: null, phoneCountryCode: null });
  });

  describe('segunda moneda', () => {
    const adminSettings = () =>
      request(app.getHttpServer()).get('/api/admin/settings').set('Cookie', cookie).expect(200);

    it('se guarda con la tasa como string decimal y sale en la vista pública', async () => {
      await put({
        secondaryCurrencyName: 'Bs',
        secondaryCurrencyRate: '36.5',
        secondaryCurrencyDecimals: 0,
      }).expect(200);
      const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
      expect(res.body).toMatchObject({
        secondaryCurrencyName: 'Bs',
        secondaryCurrencyRate: '36.5',
        secondaryCurrencyDecimals: 0,
      });
      expect(typeof res.body.secondaryRateUpdatedAt).toBe('string');
    });

    it('el admin también ve la tasa como string (nunca un objeto Decimal)', async () => {
      await put({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: '0.000250' }).expect(200);
      expect((await adminSettings()).body.secondaryCurrencyRate).toBe('0.00025');
    });

    it('la fecha de la tasa la fija el servidor y solo cambia si cambia la tasa', async () => {
      expect((await adminSettings()).body.secondaryRateUpdatedAt).toBeNull();

      const before = Date.now();
      await put({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: '36.5' }).expect(200);
      const first = (await adminSettings()).body.secondaryRateUpdatedAt as string;
      expect(new Date(first).getTime()).toBeGreaterThanOrEqual(before - 1000);

      // misma tasa escrita distinto, u otro campo: la fecha no se mueve
      await put({ secondaryCurrencyRate: '36.500000', storeName: 'Otra' }).expect(200);
      await put({ secondaryCurrencyName: 'VES' }).expect(200);
      expect((await adminSettings()).body.secondaryRateUpdatedAt).toBe(first);

      await new Promise((resolve) => setTimeout(resolve, 20));
      await put({ secondaryCurrencyRate: '37' }).expect(200);
      const second = (await adminSettings()).body.secondaryRateUpdatedAt as string;
      expect(new Date(second).getTime()).toBeGreaterThan(new Date(first).getTime());
    });

    it('mandar null en la tasa apaga la función y borra la fecha', async () => {
      await put({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: '36.5' }).expect(200);
      await put({ secondaryCurrencyRate: null }).expect(200);
      expect((await adminSettings()).body).toMatchObject({
        secondaryCurrencyName: 'Bs',
        secondaryCurrencyRate: null,
        secondaryRateUpdatedAt: null,
      });
    });

    it('mandar null en el nombre la apaga', async () => {
      await put({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: '36.5' }).expect(200);
      await put({ secondaryCurrencyName: null }).expect(200);
      expect((await adminSettings()).body.secondaryCurrencyName).toBeNull();
    });

    it('acepta el tope de la tasa (12 enteros y 6 decimales)', async () => {
      await put({ secondaryCurrencyRate: '999999999999.999999' }).expect(200);
    });
  });

  it('acepta valores válidos de todos los tipos', async () => {
    await put({
      whatsappNumber: '+573001234567',
      phoneCountryCode: '57',
      currencyCode: 'COP',
      currencySymbol: '$',
      currencyDecimals: 0,
      locale: 'es-CO',
      timezone: 'America/Bogota',
      requireCustomerData: false,
      maxItemsPerOrder: 20,
      maxQtyPerItem: 10,
      lowStockThreshold: 5,
      fontFamily: 'poppins',
      instagramUrl: 'https://www.instagram.com/optica.sol',
      logoUrl: 'https://img.ejemplo.com/logo/abc.webp',
    }).expect(200);
  });
});

describe('GET /api/health', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('es pública y responde ok cuando la BD responde, sin detalles internos', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
