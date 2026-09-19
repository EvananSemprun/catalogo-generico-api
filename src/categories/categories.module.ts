import { Module } from '@nestjs/common';
import { CategoriesAdminController } from './categories.admin.controller.js';
import { CategoriesService } from './categories.service.js';

@Module({
  controllers: [CategoriesAdminController],
  providers: [CategoriesService],
})
export class CategoriesModule {}
