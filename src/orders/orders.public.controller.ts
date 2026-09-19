import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle, hours } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator.js';
import { getClientIp } from '../common/http/client-ip.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { CreatedOrder } from './order.view.js';
import { OrdersService } from './orders.service.js';

@ApiTags('público')
@Controller('public/orders')
export class OrdersPublicController {
  constructor(private readonly orders: OrdersService) {}

  /** 10 pedidos por hora por IP real: de sobra para un cliente, freno para el spam. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @Post()
  create(@Body() dto: CreateOrderDto, @Req() req: Request): Promise<CreatedOrder> {
    return this.orders.create(dto, getClientIp(req));
  }
}
