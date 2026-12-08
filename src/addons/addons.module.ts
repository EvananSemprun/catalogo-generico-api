import { Module } from '@nestjs/common';
import { AddonsAdminController } from './addons.admin.controller.js';
import { AddonsService } from './addons.service.js';

@Module({
  controllers: [AddonsAdminController],
  providers: [AddonsService],
})
export class AddonsModule {}
