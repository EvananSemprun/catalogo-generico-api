import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { toAdminSettings } from './public-settings.mapper.js';
import { UpdateSettingsDto } from './dto/update-settings.dto.js';
import { SettingsService } from './settings.service.js';
import { AdminSettings } from './settings.view.js';

@ApiTags('admin: configuración')
@ApiCookieAuth('session')
@Controller('admin/settings')
export class SettingsAdminController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  async get(): Promise<AdminSettings> {
    return toAdminSettings(await this.settings.get());
  }

  @Put()
  async update(@Body() dto: UpdateSettingsDto): Promise<AdminSettings> {
    return toAdminSettings(await this.settings.update(dto));
  }
}
