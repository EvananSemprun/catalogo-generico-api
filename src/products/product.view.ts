/** Un par de la ficha técnica: "Material: PLA". */
export class ProductAttribute {
  label: string;
  value: string;
}

export class ProductCategoryRef {
  id: string;
  name: string;
  slug: string;
}

export class AdminProductImage {
  id: string;
  url: string;
  thumbUrl: string;
  alt: string | null;
  sortOrder: number;
}

export class AdminVariant {
  id: string;
  optionValues: string[];
  label: string;
  sku: string | null;
  /** Precio propio (string decimal) o null si usa el precio base. */
  priceOverride: string | null;
  /** Precio efectivo: precio propio o, si no tiene, el precio base. */
  price: string;
  /** Costo unitario (string decimal) o null si no se cargó. Solo admin. */
  cost: string | null;
  stock: number;
  active: boolean;
}

export class AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  basePrice: string;
  category: ProductCategoryRef;
  active: boolean;
  featured: boolean;
  sortOrder: number;
  optionNames: string[];
  attributes: ProductAttribute[];
  images: AdminProductImage[];
  variants: AdminVariant[];
  /** Adicionales asignados, en el orden de /admin/addons. */
  addonIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export class AdminProductListItem {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  featured: boolean;
  categoryName: string;
  thumbUrl: string | null;
  /** Suma del stock de las variantes activas. */
  totalStock: number;
  variantCount: number;
  priceMin: string;
  priceMax: string;
}

export class AdminProductPage {
  items: AdminProductListItem[];
  total: number;
}
