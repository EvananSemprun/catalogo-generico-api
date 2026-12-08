import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { money } from '../products/product.mapper.js';
import { SettingsService } from '../settings/settings.service.js';
import { localDays, previousRange, type DateRange } from './stats-range.js';
import type {
  CategorySales,
  CustomerStats,
  InventoryValue,
  OrderFunnel,
  PeriodSummary,
  ProfitSummary,
  StatsSummary,
  TimeseriesPoint,
  TopProduct,
  TopVariant,
} from './stats.view.js';

/**
 * Estadísticas de ventas. Reglas:
 * - Solo pedidos CONFIRMADOS, fechados por `confirmedAt` (salvo el embudo, por `createdAt`).
 * - Se agrupa por los SNAPSHOTS de OrderItem: renombrar o archivar un producto no cambia la historia.
 * - Solo $queryRaw con template tag (parametrizado). $queryRawUnsafe está prohibido.
 * - Sin tablas de agregados: a la escala de una tienda chica, las queries directas alcanzan.
 */

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async summary(range: DateRange): Promise<StatsSummary> {
    const [current, previous] = await Promise.all([
      this.periodSummary(range),
      this.periodSummary(previousRange(range)),
    ]);
    return { current, previous };
  }

  async timeseries(range: DateRange): Promise<TimeseriesPoint[]> {
    const { timezone } = await this.settings.get();
    const rows = await this.query<{ day: string; revenue: Prisma.Decimal; orders: number }>(
      Prisma.sql`
        SELECT to_char((o."confirmedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS day,
               SUM(o."total") AS revenue,
               COUNT(*)::int AS orders
        FROM "Order" o
        WHERE ${this.confirmedIn(range)}
        GROUP BY 1`,
    );
    const byDay = new Map(rows.map((row) => [row.day, row]));
    return localDays(range, timezone).map((day) => ({
      day,
      revenue: money(byDay.get(day)?.revenue ?? ZERO),
      orders: byDay.get(day)?.orders ?? 0,
    }));
  }

  async topProducts(range: DateRange, limit: number): Promise<TopProduct[]> {
    const rows = await this.query<{
      productId: string;
      productName: string;
      units: number;
      revenue: Prisma.Decimal;
    }>(Prisma.sql`
      SELECT oi."productId" AS "productId",
             (array_agg(oi."productName" ORDER BY o."confirmedAt" DESC))[1] AS "productName",
             SUM(oi."quantity")::int AS units,
             SUM(oi."lineTotal") AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
      WHERE ${this.confirmedIn(range)}
      GROUP BY oi."productId"
      ORDER BY revenue DESC, units DESC, "productId"
      LIMIT ${limit}`);
    return rows.map((row) => ({ ...row, revenue: money(row.revenue) }));
  }

  async topVariants(range: DateRange, limit: number): Promise<TopVariant[]> {
    const rows = await this.query<{
      productId: string;
      productName: string;
      variantLabel: string;
      units: number;
      revenue: Prisma.Decimal;
    }>(Prisma.sql`
      SELECT oi."productId" AS "productId",
             (array_agg(oi."productName" ORDER BY o."confirmedAt" DESC))[1] AS "productName",
             oi."variantLabel" AS "variantLabel",
             SUM(oi."quantity")::int AS units,
             SUM(oi."lineTotal") AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
      WHERE ${this.confirmedIn(range)}
      GROUP BY oi."productId", oi."variantLabel"
      ORDER BY revenue DESC, units DESC, "productId", "variantLabel"
      LIMIT ${limit}`);
    return rows.map((row) => ({ ...row, revenue: money(row.revenue) }));
  }

  async byCategory(range: DateRange): Promise<CategorySales[]> {
    const rows = await this.query<{ categoryName: string; units: number; revenue: Prisma.Decimal }>(
      Prisma.sql`
        SELECT oi."categoryName" AS "categoryName",
               SUM(oi."quantity")::int AS units,
               SUM(oi."lineTotal") AS revenue
        FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
        WHERE ${this.confirmedIn(range)}
        GROUP BY oi."categoryName"
        ORDER BY revenue DESC, "categoryName"`,
    );
    return rows.map((row) => ({ ...row, revenue: money(row.revenue) }));
  }

  /** Embudo por fecha de CREACIÓN: de lo que se pidió en el rango, cuánto se confirmó. */
  async funnel(range: DateRange): Promise<OrderFunnel> {
    const rows = await this.query<{ status: string; count: number }>(Prisma.sql`
      SELECT o."status"::text AS status, COUNT(*)::int AS count
      FROM "Order" o
      WHERE o."createdAt" >= ${range.from} AND o."createdAt" < ${range.to}
      GROUP BY o."status"`);
    const count = (status: string) => rows.find((row) => row.status === status)?.count ?? 0;
    const created = rows.reduce((sum, row) => sum + row.count, 0);
    const confirmed = count('CONFIRMED');
    return {
      created,
      confirmed,
      cancelled: count('CANCELLED'),
      pending: count('PENDING'),
      confirmationRate: created === 0 ? 0 : Math.round((confirmed / created) * 100),
    };
  }

  /** Clientes que más compraron (solo pedidos con teléfono). */
  async customers(range: DateRange, limit: number): Promise<CustomerStats[]> {
    const rows = await this.query<{
      customerPhone: string;
      customerName: string | null;
      orders: number;
      total: Prisma.Decimal;
      lastOrderAt: Date;
    }>(Prisma.sql`
      SELECT o."customerPhone" AS "customerPhone",
             (array_agg(o."customerName" ORDER BY o."confirmedAt" DESC))[1] AS "customerName",
             COUNT(*)::int AS orders,
             SUM(o."total") AS total,
             MAX(o."confirmedAt") AS "lastOrderAt"
      FROM "Order" o
      WHERE ${this.confirmedIn(range)} AND o."customerPhone" IS NOT NULL
      GROUP BY o."customerPhone"
      ORDER BY total DESC, orders DESC, "customerPhone"
      LIMIT ${limit}`);
    return rows.map((row) => ({ ...row, total: money(row.total) }));
  }

  /** Ganancia del período: solo líneas confirmadas con `unitCost`. */
  async profit(range: DateRange): Promise<ProfitSummary> {
    const [row] = await this.query<{ revenue: Prisma.Decimal; cost: Prisma.Decimal; unitsWithoutCost: number }>(
      Prisma.sql`
        SELECT COALESCE(SUM(oi."lineTotal") FILTER (WHERE oi."unitCost" IS NOT NULL), 0) AS revenue,
               COALESCE(SUM(oi."unitCost" * oi."quantity"), 0) AS cost,
               COALESCE(SUM(oi."quantity") FILTER (WHERE oi."unitCost" IS NULL), 0)::int AS "unitsWithoutCost"
        FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
        WHERE ${this.confirmedIn(range)}`,
    );
    const revenue = new Prisma.Decimal(row.revenue);
    const cost = new Prisma.Decimal(row.cost);
    return {
      revenueWithCost: money(revenue),
      costOfSales: money(cost),
      profit: money(revenue.sub(cost)),
      unitsWithoutCost: row.unitsWithoutCost,
    };
  }

  /**
   * Valor del stock actual a costo. Cuenta las variantes ACTIVAS (igual que el stock total del
   * listado de productos), estén o no publicadas: el inventario existe aunque no se venda.
   */
  async inventory(): Promise<InventoryValue> {
    const [row] = await this.query<{ value: Prisma.Decimal; unitsWithCost: number; unitsWithoutCost: number }>(
      Prisma.sql`
        SELECT COALESCE(SUM(v."cost" * v."stock"), 0) AS value,
               COALESCE(SUM(v."stock") FILTER (WHERE v."cost" IS NOT NULL), 0)::int AS "unitsWithCost",
               COALESCE(SUM(v."stock") FILTER (WHERE v."cost" IS NULL), 0)::int AS "unitsWithoutCost"
        FROM "ProductVariant" v
        WHERE v."active" = true AND v."stock" > 0`,
    );
    return {
      valueAtCost: money(new Prisma.Decimal(row.value)),
      unitsWithCost: row.unitsWithCost,
      unitsWithoutCost: row.unitsWithoutCost,
    };
  }

  private async periodSummary(range: DateRange): Promise<PeriodSummary> {
    const [row] = await this.query<{ revenue: Prisma.Decimal; orders: number; units: number }>(
      Prisma.sql`
        SELECT COALESCE(SUM(o."total"), 0) AS revenue,
               COUNT(*)::int AS orders,
               COALESCE((
                 SELECT SUM(oi."quantity") FROM "OrderItem" oi
                 JOIN "Order" o2 ON o2."id" = oi."orderId"
                 WHERE o2."status" = 'CONFIRMED'
                   AND o2."confirmedAt" >= ${range.from} AND o2."confirmedAt" < ${range.to}
               ), 0)::int AS units
        FROM "Order" o
        WHERE ${this.confirmedIn(range)}`,
    );
    const revenue = new Prisma.Decimal(row.revenue);
    return {
      revenue: money(revenue),
      orders: row.orders,
      units: row.units,
      averageTicket: money(row.orders === 0 ? ZERO : revenue.div(row.orders)),
    };
  }

  private confirmedIn(range: DateRange): Prisma.Sql {
    return Prisma.sql`o."status" = 'CONFIRMED'
      AND o."confirmedAt" >= ${range.from} AND o."confirmedAt" < ${range.to}`;
  }

  /** Lecturas: se reintentan ante cortes de conexión. */
  private query<T>(sql: Prisma.Sql): Promise<T[]> {
    return withConnectionRetry(() => this.prisma.$queryRaw<T[]>(sql));
  }
}
