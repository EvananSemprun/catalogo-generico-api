import { Module } from '@nestjs/common';
import { BannersAdminController } from './banners.admin.controller.js';
import { BannersService } from './banners.service.js';

@Module({
  controllers: [BannersAdminController],
  providers: [BannersService],
})
export class BannersModule {}
