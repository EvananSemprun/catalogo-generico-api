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

/**
 * Ganancia del período sobre las líneas confirmadas que tienen costo (copiado al crear el pedido).
 * El precio de los adicionales entra en los ingresos y no tiene costo: cuenta como ganancia.
 */
export class ProfitSummary {
  /** Ingresos de las líneas con costo (incluye sus adicionales). */
  revenueWithCost: string;
  costOfSales: string;
  profit: string;
  /** Unidades vendidas sin costo cargado: no entran en el cálculo. */
  unitsWithoutCost: number;
}

/** Valor del stock actual de las variantes activas, a costo. No depende del rango. */
export class InventoryValue {
  valueAtCost: string;
  unitsWithCost: number;
  /** Unidades en stock de variantes sin costo cargado: no se pueden valorizar. */
  unitsWithoutCost: number;
}

export class CustomerStats {
  customerPhone: string;
  customerName: string | null;
  orders: number;
  total: string;
  lastOrderAt: Date;
}
