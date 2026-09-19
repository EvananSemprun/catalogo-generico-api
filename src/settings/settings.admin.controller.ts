import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { UpdateSettingsDto } from './dto/update-settings.dto.js';
import { SettingsService } from './settings.service.js';
import { AdminSettings } from './settings.view.js';

@ApiTags('admin: configuración')
@ApiCookieAuth('session')
@Controller('admin/settings')
export class SettingsAdminController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(): Promise<AdminSettings> {
    return this.settings.get();
  }

  @Put()
  update(@Body() dto: UpdateSettingsDto): Promise<AdminSettings> {
    return this.settings.update(dto);
  }
}
