import { Global, Module } from '@nestjs/common';
import { SettingsAdminController } from './settings.admin.controller.js';
import { SettingsPublicController } from './settings.public.controller.js';
import { SettingsService } from './settings.service.js';

/** Global: pedidos, estadísticas y Open Graph leen la configuración. */
@Global()
@Module({
  controllers: [SettingsAdminController, SettingsPublicController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
