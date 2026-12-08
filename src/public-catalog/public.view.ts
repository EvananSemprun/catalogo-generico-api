import { ProductAttribute } from '../products/product.view.js';

/**
 * Contrato PÚBLICO. Nunca stock exacto, SKU ni keys del storage: la disponibilidad es sí/no.
 */

export class PublicProductListItem {
  id: string;
  slug: string;
  name: string;
  thumbUrl: string | null;
  /** Precio más bajo entre las variantes activas. */
  priceFrom: string;
  /** true si las variantes tienen precios distintos (mostrar "desde"). */
  hasPriceRange: boolean;
  available: boolean;
  categorySlug: string;
  featured: boolean;
}

export class PublicProductPage {
  items: PublicProductListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export class PublicVariant {
  id: string;
  optionValues: string[];
  price: string;
  available: boolean;
}

export class PublicProductImage {
  url: string;
  thumbUrl: string;
  alt: string | null;
}

export class PublicCategoryRef {
  name: string;
  slug: string;
}

export class PublicProductDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: PublicCategoryRef;
  optionNames: string[];
  attributes: ProductAttribute[];
  images: PublicProductImage[];
  variants: PublicVariant[];
  /** Adicionales activos asignados, en orden. El precio se suma al de la variante. */
  addons: PublicAddon[];
  priceFrom: string;
  hasPriceRange: boolean;
  available: boolean;
}

export class PublicAddon {
  id: string;
  name: string;
  /** String con 2 decimales. */
  price: string;
}

export class PublicCategory {
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
}

export class PublicBanner {
  id: string;
  imageUrl: string;
  title: string | null;
  linkUrl: string | null;
}
