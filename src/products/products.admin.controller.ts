import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { SessionAdmin } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/current-admin.decorator.js';
import { ListProductsQuery } from './dto/list-products.query.js';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto.js';
import { AdminProduct, AdminProductPage } from './product.view.js';
import { ProductsService } from './products.service.js';

@ApiTags('admin: productos')
@ApiCookieAuth('session')
@Controller('admin/products')
export class ProductsAdminController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@Query() query: ListProductsQuery): Promise<AdminProductPage> {
    return this.products.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminProduct> {
    return this.products.get(id);
  }

  @Post()
  create(@Body() dto: CreateProductDto, @CurrentAdmin() admin: SessionAdmin): Promise<AdminProduct> {
    return this.products.create(dto, admin.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<AdminProduct> {
    return this.products.update(id, dto, admin.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.products.remove(id);
  }
}
