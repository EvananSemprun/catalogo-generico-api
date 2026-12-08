import type { Prisma } from '../generated/prisma/client.js';
import { money } from '../products/product.mapper.js';
import type { ProductAttribute } from '../products/product.view.js';
import type { PublicProductDetail, PublicProductListItem } from './public.view.js';

/**
 * Proyecciones PÚBLICAS, campo por campo y sin spread: el stock exacto, el SKU y las keys del
 * storage nunca salen de acá. La disponibilidad se expone solo como sí/no.
 */

export const PUBLIC_LIST_INCLUDE = {
  category: { select: { slug: true } },
  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
  variants: { where: { active: true }, select: { priceOverride: true, stock: true } },
} satisfies Prisma.ProductInclude;

export const PUBLIC_DETAIL_INCLUDE = {
  category: { select: { name: true, slug: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  // Desempate por id: variantes creadas en el mismo milisegundo empatan en createdAt y sin
  // esto el orden (y los chips del selector) cambiaría entre recargas.
  variants: { where: { active: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  // Solo los activos; mismo orden que en el admin (sortOrder + desempate por id).
  addons: {
    where: { addon: { active: true } },
    orderBy: [{ addon: { sortOrder: 'asc' } }, { addonId: 'asc' }],
    select: { addon: { select: { id: true, name: true, price: true } } },
  },
} satisfies Prisma.ProductInclude;

type ListProduct = Prisma.ProductGetPayload<{ include: typeof PUBLIC_LIST_INCLUDE }>;
type DetailProduct = Prisma.ProductGetPayload<{ include: typeof PUBLIC_DETAIL_INCLUDE }>;

interface PricedVariant {
  priceOverride: Prisma.Decimal | null;
  stock: number;
}

/** Precio "desde" y si hay rango, sobre las variantes activas. */
export function priceSummary(basePrice: Prisma.Decimal, variants: PricedVariant[]) {
  const prices = variants.map((variant) => variant.priceOverride ?? basePrice);
  if (prices.length === 0) return { min: basePrice, hasRange: false };
  const sorted = [...prices].sort((a, b) => a.comparedTo(b));
  return { min: sorted[0], hasRange: !sorted[0].equals(sorted[sorted.length - 1]) };
}

export function toPublicListItem(product: ListProduct): PublicProductListItem {
  const { min, hasRange } = priceSummary(product.basePrice, product.variants);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    thumbUrl: product.images[0]?.thumbUrl ?? null,
    priceFrom: money(min),
    hasPriceRange: hasRange,
    available: product.variants.some((variant) => variant.stock > 0),
    categorySlug: product.category.slug,
    featured: product.featured,
  };
}

export function toPublicDetail(product: DetailProduct): PublicProductDetail {
  const { min, hasRange } = priceSummary(product.basePrice, product.variants);
  const variants = product.variants.map((variant) => ({
    id: variant.id,
    optionValues: variant.optionValues,
    price: money(variant.priceOverride ?? product.basePrice),
    available: variant.stock > 0,
  }));
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    category: { name: product.category.name, slug: product.category.slug },
    optionNames: product.optionNames,
    attributes: (product.attributes as unknown as ProductAttribute[]).map((attribute) => ({
      label: attribute.label,
      value: attribute.value,
    })),
    images: product.images.map((image) => ({
      url: image.url,
      thumbUrl: image.thumbUrl,
      alt: image.alt,
    })),
    variants,
    addons: product.addons.map(({ addon }) => ({
      id: addon.id,
      name: addon.name,
      price: money(addon.price),
    })),
    priceFrom: money(min),
    hasPriceRange: hasRange,
    available: variants.some((variant) => variant.available),
  };
}
