import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/** Fábricas de datos para e2e: crean directo en la BD, sin pasar por la API. */

let counter = 0;
const unique = (prefix: string) => `${prefix}-${++counter}-${Date.now().toString(36)}`;

export async function createCategory(app: INestApplication, overrides: { active?: boolean } = {}) {
  const slug = unique('cat');
  return app.get(PrismaService).category.create({
    data: { name: slug, slug, active: overrides.active ?? true },
  });
}

export async function addImage(app: INestApplication, productId: string, sortOrder = 0) {
  const key = unique('img');
  return app.get(PrismaService).productImage.create({
    data: {
      productId,
      url: `https://img.ejemplo.com/products/${key}.webp`,
      thumbUrl: `https://img.ejemplo.com/products/${key}-thumb.webp`,
      storageKey: `products/${key}.webp`,
      thumbStorageKey: `products/${key}-thumb.webp`,
      sortOrder,
    },
  });
}
