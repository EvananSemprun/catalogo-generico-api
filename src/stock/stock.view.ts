export class StockLevel {
  variantId: string;
  stock: number;
}

export class StockMovementView {
  id: string;
  /** Positivo = entró stock; negativo = salió. */
  delta: number;
  reason: 'INITIAL' | 'ORDER_CONFIRMED' | 'ORDER_REVERTED' | 'MANUAL_ADJUST';
  note: string | null;
  createdAt: Date;
  productName: string;
  variantLabel: string;
  adminName: string | null;
  orderCode: string | null;
}

export class StockMovementPage {
  items: StockMovementView[];
  total: number;
}

export class LowStockVariant {
  variantId: string;
  productId: string;
  productName: string;
  variantLabel: string;
  stock: number;
}
