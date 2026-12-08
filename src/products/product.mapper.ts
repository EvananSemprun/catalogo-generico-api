import type { Prisma } from '../generated/prisma/client.js';
import type { AdminProduct, ProductAttribute } from './product.view.js';
import { buildVariantLabel } from './variants/option-key.js';

export const ADMIN_PRODUCT_INCLUDE = {
  category: true,
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  addons: { orderBy: [{ addon: { sortOrder: 'asc' } }, { addonId: 'asc' }], select: { addonId: true } },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof ADMIN_PRODUCT_INCLUDE }>;

/** Dinero siempre como string con 2 decimales: nunca float en la API. */
export const money = (value: Prisma.Decimal): string => value.toFixed(2);

export function toAdminProduct(product: ProductWithRelations): AdminProduct {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    basePrice: money(product.basePrice),
    category: {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
    },
    active: product.active,
    featured: product.featured,
    sortOrder: product.sortOrder,
    optionNames: product.optionNames,
    attributes: product.attributes as unknown as ProductAttribute[],
    images: product.images.map((image) => ({
      id: image.id,
      url: image.url,
      thumbUrl: image.thumbUrl,
      alt: image.alt,
      sortOrder: image.sortOrder,
    })),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      optionValues: variant.optionValues,
      label: buildVariantLabel(variant.optionValues),
      sku: variant.sku,
      priceOverride: variant.priceOverride ? money(variant.priceOverride) : null,
      price: money(variant.priceOverride ?? product.basePrice),
      cost: variant.cost ? money(variant.cost) : null,
      stock: variant.stock,
      active: variant.active,
    })),
    addonIds: product.addons.map((assignment) => assignment.addonId),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}
