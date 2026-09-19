import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { toPublicSettings } from './public-settings.mapper.js';
import { SettingsService } from './settings.service.js';
import { PublicSettings } from './settings.view.js';

@ApiTags('público')
@Controller('public/settings')
export class SettingsPublicController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=30')
  async get(): Promise<PublicSettings> {
    return toPublicSettings(await this.settings.get());
  }
}
