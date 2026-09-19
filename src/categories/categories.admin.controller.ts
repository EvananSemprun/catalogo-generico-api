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
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { OkView } from '../common/dto/ok.view.js';
import { ReorderDto } from '../common/dto/reorder.dto.js';
import { CategoriesService } from './categories.service.js';
import { CategoryView, CategoryWithCount } from './category.view.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto.js';

@ApiTags('admin: categorías')
@ApiCookieAuth('session')
@Controller('admin/categories')
export class CategoriesAdminController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list(): Promise<CategoryWithCount[]> {
    return this.categories.list();
  }

  @Post()
  create(@Body() dto: CreateCategoryDto): Promise<CategoryView> {
    return this.categories.create(dto);
  }

  // Declarada ANTES de ':id' para que "reorder" no se interprete como un id.
  @Patch('reorder')
  async reorder(@Body() dto: ReorderDto): Promise<OkView> {
    await this.categories.reorder(dto.ids);
    return { ok: true };
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCategoryDto): Promise<CategoryView> {
    return this.categories.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.categories.remove(id);
  }
}
