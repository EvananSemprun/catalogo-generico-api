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
import { AddonView, AddonWithCount } from './addon.view.js';
import { AddonsService } from './addons.service.js';
import { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto.js';

@ApiTags('admin: adicionales')
@ApiCookieAuth('session')
@Controller('admin/addons')
export class AddonsAdminController {
  constructor(private readonly addons: AddonsService) {}

  @Get()
  list(): Promise<AddonWithCount[]> {
    return this.addons.list();
  }

  @Post()
  create(@Body() dto: CreateAddonDto): Promise<AddonView> {
    return this.addons.create(dto);
  }

  // Declarada ANTES de ':id' para que "reorder" no se interprete como un id.
  @Patch('reorder')
  async reorder(@Body() dto: ReorderDto): Promise<OkView> {
    await this.addons.reorder(dto.ids);
    return { ok: true };
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAddonDto): Promise<AddonView> {
    return this.addons.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.addons.remove(id);
  }
}
