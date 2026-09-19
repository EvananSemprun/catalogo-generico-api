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
import { BannerView } from './banner.view.js';
import { BannersService } from './banners.service.js';
import { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto.js';

@ApiTags('admin: banners')
@ApiCookieAuth('session')
@Controller('admin/banners')
export class BannersAdminController {
  constructor(private readonly banners: BannersService) {}

  @Get()
  list(): Promise<BannerView[]> {
    return this.banners.list();
  }

  @Post()
  create(@Body() dto: CreateBannerDto): Promise<BannerView> {
    return this.banners.create(dto);
  }

  // Antes de ':id' para que "reorder" no se lea como un id.
  @Patch('reorder')
  async reorder(@Body() dto: ReorderDto): Promise<OkView> {
    await this.banners.reorder(dto.ids);
    return { ok: true };
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBannerDto): Promise<BannerView> {
    return this.banners.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.banners.remove(id);
  }
}
