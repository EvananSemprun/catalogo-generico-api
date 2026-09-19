import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { SessionAdmin } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/current-admin.decorator.js';
import { ListOrdersQuery } from './dto/list-orders.query.js';
import { OrderFulfillmentService } from './order-fulfillment.service.js';
import { AdminOrderDetail, AdminOrderPage, PendingCount } from './order.view.js';
import { OrdersAdminService } from './orders-admin.service.js';

@ApiTags('admin: pedidos')
@ApiCookieAuth('session')
@Controller('admin/orders')
export class OrdersAdminController {
  constructor(
    private readonly orders: OrdersAdminService,
    private readonly fulfillment: OrderFulfillmentService,
  ) {}

  @Get()
  list(@Query() query: ListOrdersQuery): Promise<AdminOrderPage> {
    return this.orders.list(query);
  }

  // Antes de ':id' para que "pending-count" no se lea como un id.
  @Get('pending-count')
  pendingCount(): Promise<PendingCount> {
    return this.orders.pendingCount();
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminOrderDetail> {
    return this.orders.get(id);
  }

  /** Sin body: no hay nada que el cliente pueda decidir al confirmar. */
  @Post(':id/confirm')
  async confirm(
    @Param('id') id: string,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<AdminOrderDetail> {
    await this.fulfillment.confirm(id, admin.id);
    return this.orders.get(id);
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id') id: string,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<AdminOrderDetail> {
    await this.fulfillment.cancel(id, admin.id);
    return this.orders.get(id);
  }
}
