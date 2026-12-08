/** Respuesta del pedido público: nada más que esto (sin ids internos ni IP). */
export class CreatedOrder {
  code: string;
  total: string;
  /**
   * Total en la segunda moneda, YA formateado (ej: "Bs 912,50"), con la tasa guardada en el pedido.
   * Solo viene si la función está encendida.
   */
  secondaryTotal?: string;
  /** Link wa.me con el pedido armado: el visitante lo abre con un toque. */
  whatsappUrl: string;
}

export class AdminOrderSummary {
  id: string;
  code: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  customerName: string | null;
  customerPhone: string | null;
  total: string;
  createdAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
}

export class AdminOrderListItem extends AdminOrderSummary {
  itemCount: number;
}

export class AdminOrderPage {
  items: AdminOrderListItem[];
  total: number;
}

/** Copia de un adicional al crear el pedido. */
export class AdminOrderItemAddon {
  name: string;
  /** String con 2 decimales. Ya está sumado en el unitPrice de la línea. */
  price: string;
}

export class AdminOrderItem {
  id: string;
  variantId: string | null;
  productName: string;
  variantLabel: string;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  addons: AdminOrderItemAddon[];
  /** Stock de HOY de la variante (null si ya no existe): para decidir antes de confirmar. */
  currentStock: number | null;
  /** Considera TODAS las líneas de la misma variante (con distintos adicionales). */
  canFulfill: boolean;
}

export class AdminOrderDetail extends AdminOrderSummary {
  /** Copia de la segunda moneda al crear el pedido (null si estaba apagada). */
  secondaryCurrencyName: string | null;
  /** Tasa usada, como string decimal (ej: "36.5"). */
  secondaryRate: string | null;
  /** Total en la segunda moneda, como string con 2 decimales. */
  secondaryTotal: string | null;
  items: AdminOrderItem[];
  /** ¿Alcanza hoy el stock para confirmar el pedido completo? */
  canFulfill: boolean;
}

export class PendingCount {
  count: number;
}
