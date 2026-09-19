import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { SessionAdmin } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/current-admin.decorator.js';
import { AdjustStockDto, ListMovementsQuery } from './dto/stock.dto.js';
import { StockService } from './stock.service.js';
import { LowStockVariant, StockLevel, StockMovementPage } from './stock.view.js';

@ApiTags('admin: stock')
@ApiCookieAuth('session')
@Controller('admin/stock')
export class StockAdminController {
  constructor(private readonly stock: StockService) {}

  @Post('adjust')
  adjust(
    @Body() dto: AdjustStockDto,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<StockLevel> {
    return this.stock.adjust(dto, admin.id);
  }

  @Get('movements')
  movements(@Query() query: ListMovementsQuery): Promise<StockMovementPage> {
    return this.stock.movements(query);
  }

  @Get('low')
  low(): Promise<LowStockVariant[]> {
    return this.stock.lowStock();
  }
}
