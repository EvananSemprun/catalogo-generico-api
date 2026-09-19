import { Module } from '@nestjs/common';
import { ProductsAdminController } from './products.admin.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  controllers: [ProductsAdminController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
