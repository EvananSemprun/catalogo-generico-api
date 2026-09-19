import { Module } from '@nestjs/common';
import { StockAdminController } from './stock.admin.controller.js';
import { StockService } from './stock.service.js';

@Module({
  controllers: [StockAdminController],
  providers: [StockService],
})
export class StockModule {}
