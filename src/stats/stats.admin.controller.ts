import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { StatsRangeQuery } from './dto/stats-range.query.js';
import { resolveRange } from './stats-range.js';
import { StatsService } from './stats.service.js';
import {
  CategorySales,
  CustomerStats,
  InventoryValue,
  OrderFunnel,
  ProfitSummary,
  StatsSummary,
  TimeseriesPoint,
  TopProduct,
  TopVariant,
} from './stats.view.js';

@ApiTags('admin: estadísticas')
@ApiCookieAuth('session')
@Controller('admin/stats')
export class StatsAdminController {
  constructor(private readonly stats: StatsService) {}

  @Get('summary')
  summary(@Query() query: StatsRangeQuery): Promise<StatsSummary> {
    return this.stats.summary(resolveRange(query.from, query.to));
  }

  @Get('timeseries')
  timeseries(@Query() query: StatsRangeQuery): Promise<TimeseriesPoint[]> {
    return this.stats.timeseries(resolveRange(query.from, query.to));
  }

  @Get('top-products')
  topProducts(@Query() query: StatsRangeQuery): Promise<TopProduct[]> {
    return this.stats.topProducts(resolveRange(query.from, query.to), query.limit);
  }

  @Get('top-variants')
  topVariants(@Query() query: StatsRangeQuery): Promise<TopVariant[]> {
    return this.stats.topVariants(resolveRange(query.from, query.to), query.limit);
  }

  @Get('by-category')
  byCategory(@Query() query: StatsRangeQuery): Promise<CategorySales[]> {
    return this.stats.byCategory(resolveRange(query.from, query.to));
  }

  @Get('funnel')
  funnel(@Query() query: StatsRangeQuery): Promise<OrderFunnel> {
    return this.stats.funnel(resolveRange(query.from, query.to));
  }

  @Get('profit')
  profit(@Query() query: StatsRangeQuery): Promise<ProfitSummary> {
    return this.stats.profit(resolveRange(query.from, query.to));
  }

  /** Foto del stock actual: no usa rango. */
  @Get('inventory')
  inventory(): Promise<InventoryValue> {
    return this.stats.inventory();
  }

  @Get('customers')
  customers(@Query() query: StatsRangeQuery): Promise<CustomerStats[]> {
    return this.stats.customers(resolveRange(query.from, query.to), query.limit);
  }
}
