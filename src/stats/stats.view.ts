/** Montos siempre como string decimal con 2 decimales. */

export class PeriodSummary {
  revenue: string;
  orders: number;
  units: number;
  averageTicket: string;
}

export class StatsSummary {
  current: PeriodSummary;
  /** El período inmediatamente anterior, del mismo largo (para mostrar la variación). */
  previous: PeriodSummary;
}

export class TimeseriesPoint {
  /** Día local de la tienda, "YYYY-MM-DD". */
  day: string;
  revenue: string;
  orders: number;
}

export class TopProduct {
  productId: string;
  productName: string;
  units: number;
  revenue: string;
}

export class TopVariant extends TopProduct {
  variantLabel: string;
}

export class CategorySales {
  categoryName: string;
  units: number;
  revenue: string;
}

export class OrderFunnel {
  created: number;
  confirmed: number;
  cancelled: number;
  pending: number;
  /** Porcentaje entero de pedidos confirmados sobre creados. */
  confirmationRate: number;
}

export class CustomerStats {
  customerPhone: string;
  customerName: string | null;
  orders: number;
  total: string;
  lastOrderAt: Date;
}
