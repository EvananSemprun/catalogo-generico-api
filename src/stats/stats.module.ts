import { Module } from '@nestjs/common';
import { StatsAdminController } from './stats.admin.controller.js';
import { StatsService } from './stats.service.js';

@Module({
  controllers: [StatsAdminController],
  providers: [StatsService],
})
export class StatsModule {}
