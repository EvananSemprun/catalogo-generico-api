import { Module } from '@nestjs/common';
import { OrderFulfillmentService } from './order-fulfillment.service.js';
import { OrdersAdminController } from './orders.admin.controller.js';
import { OrdersAdminService } from './orders-admin.service.js';
import { OrdersPublicController } from './orders.public.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  controllers: [OrdersPublicController, OrdersAdminController],
  providers: [OrdersService, OrdersAdminService, OrderFulfillmentService],
})
export class OrdersModule {}
