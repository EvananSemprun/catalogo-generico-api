import type { INestApplication } from '@nestjs/common';
import { buildOptionKey } from '../../src/products/variants/option-key.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { addImage, createCategory } from './factories.js';

/**
 * Catálogo mínimo para probar pedidos:
 * - PLA (publicado, base 25.00): Rojo stock 5 · Azul stock 0 · Verde precio 30.00 stock 100 · Negro desactivada
 * - Borrador (despublicado) con stock
 * - Oculto (publicado, pero su categoría está desactivada) con stock
 */
export async function seedOrderCatalog(app: INestApplication) {
  const prisma = app.get(PrismaService);
  const category = await createCategory(app);
  const hiddenCategory = await createCategory(app, { active: false });

  const variant = (values: string[], stock: number, extra: object = {}) => ({
    optionValues: values,
    optionKey: buildOptionKey(values),
    stock,
    ...extra,
  });

  const pla = await prisma.product.create({
    data: {
      name: 'PLA',
      slug: 'pla',
      basePrice: '25.00',
      categoryId: category.id,
      optionNames: ['Color'],
      variants: {
        create: [
          variant(['Rojo'], 5),
          variant(['Azul'], 0),
          variant(['Verde'], 100, { priceOverride: '30.00' }),
          variant(['Negro'], 5, { active: false }),
        ],
      },
    },
    include: { variants: true },
  });
  await addImage(app, pla.id);
  await prisma.product.update({ where: { id: pla.id }, data: { active: true } });

  const draft = await prisma.product.create({
    data: {
      name: 'Borrador',
      slug: 'borrador',
      basePrice: '10.00',
      categoryId: category.id,
      optionNames: [],
      variants: { create: [variant([], 5)] },
    },
    include: { variants: true },
  });

  const hidden = await prisma.product.create({
    data: {
      name: 'Oculto',
      slug: 'oculto',
      basePrice: '10.00',
      categoryId: hiddenCategory.id,
      active: true,
      optionNames: [],
      variants: { create: [variant([], 5)] },
    },
    include: { variants: true },
  });

  const byColor = (color: string) => pla.variants.find((v) => v.optionValues[0] === color)!.id;
  return {
    productId: pla.id,
    rojo: byColor('Rojo'),
    azul: byColor('Azul'),
    verde: byColor('Verde'),
    negro: byColor('Negro'),
    draftVariant: draft.variants[0].id,
    hiddenVariant: hidden.variants[0].id,
  };
}
