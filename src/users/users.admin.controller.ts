import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle, minutes } from '@nestjs/throttler';
import type { SessionAdmin } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/current-admin.decorator.js';
import { OkView } from '../common/dto/ok.view.js';
import { ChangePasswordDto, CreateUserDto, UpdateUserDto } from './dto/user.dto.js';
import { AdminUserView } from './user.view.js';
import { UsersService } from './users.service.js';

@ApiTags('admin: usuarios')
@ApiCookieAuth('session')
@Controller('admin/users')
export class UsersAdminController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(): Promise<AdminUserView[]> {
    return this.users.list();
  }

  @Post()
  create(@Body() dto: CreateUserDto): Promise<AdminUserView> {
    return this.users.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<AdminUserView> {
    return this.users.update(id, dto, admin.id);
  }

  /** Mismo freno que el login: probar la contraseña actual por fuerza bruta no escala. */
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @Post(':id/password')
  async changePassword(
    @Param('id') id: string,
    @Body() dto: ChangePasswordDto,
    @CurrentAdmin() admin: SessionAdmin,
  ): Promise<OkView> {
    await this.users.changePassword(id, dto, admin.id);
    return { ok: true };
  }
}
