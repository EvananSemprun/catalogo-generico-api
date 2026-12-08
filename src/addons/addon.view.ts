export class AddonView {
  id: string;
  name: string;
  /** String con 2 decimales (ej: "12.50"), como todo precio de la API. */
  price: string;
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export class AddonWithCount extends AddonView {
  /** Productos que lo tienen asignado. */
  productCount: number;
}
