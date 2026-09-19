/** Respuesta del pedido público: nada más que esto (sin ids internos ni IP). */
export class CreatedOrder {
  code: string;
  total: string;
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

export class AdminOrderItem {
  id: string;
  variantId: string | null;
  productName: string;
  variantLabel: string;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  /** Stock de HOY de la variante (null si ya no existe): para decidir antes de confirmar. */
  currentStock: number | null;
  canFulfill: boolean;
}

export class AdminOrderDetail extends AdminOrderSummary {
  items: AdminOrderItem[];
  /** ¿Alcanza hoy el stock para confirmar el pedido completo? */
  canFulfill: boolean;
}

export class PendingCount {
  count: number;
}
