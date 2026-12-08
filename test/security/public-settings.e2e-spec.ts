import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { resetDb } from '../utils/reset-db.js';
import { createTestApp } from '../utils/test-app.js';

/**
 * Seguridad #12. La configuración pública expone EXACTAMENTE estos campos.
 * Un campo nuevo en StoreSettings no debe filtrarse al público por accidente: si este test
 * falla porque agregaste un campo, decidí a conciencia si es público.
 */
const PUBLIC_KEYS = [
  // Rótulo del selector de adicionales en la ficha ("Filtros", "Extras").
  'addonsLabel',
  'address',
  'colorAccent',
  'colorBackground',
  'colorPrimary',
  'currencyCode',
  'currencyDecimals',
  'currencySymbol',
  'description',
  'faviconUrl',
  'fontFamily',
  'instagramUrl',
  'locale',
  'logoUrl',
  'ogImageUrl',
  // La web lo muestra junto al campo de teléfono del checkout ("+57"). No es un dato interno.
  'phoneCountryCode',
  'radius',
  'requireCustomerData',
  // Segunda moneda de presentación: la web convierte los precios. La fecha de la tasa le dice al
  // comprador qué tan vigente es. Ninguno es un dato interno.
  'secondaryCurrencyDecimals',
  'secondaryCurrencyName',
  'secondaryCurrencyRate',
  'secondaryRateUpdatedAt',
  'storeName',
  'whatsappNumber',
];

describe('GET /api/public/settings', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('es pública (sin sesión) y devuelve exactamente los campos permitidos', async () => {
    const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    expect(Object.keys(res.body).sort()).toEqual(PUBLIC_KEYS);
  });

  it('no expone límites internos, plantilla de mensaje, zona horaria ni metadatos', async () => {
    const res = await request(app.getHttpServer()).get('/api/public/settings').expect(200);
    for (const key of [
      'maxItemsPerOrder',
      'maxQtyPerItem',
      'lowStockThreshold',
      'whatsappMessageTemplate',
      'timezone',
      'id',
      'updatedAt',
    ]) {
      expect(res.body).not.toHaveProperty(key);
    }
  });
});
