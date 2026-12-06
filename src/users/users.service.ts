import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import type { AdminUser } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ChangePasswordDto, CreateUserDto, UpdateUserDto } from './dto/user.dto.js';
import type { AdminUserView } from './user.view.js';

const toView = (user: AdminUser): AdminUserView => ({
  id: user.id,
  email: user.email,
  name: user.name,
  active: user.active,
  createdAt: user.createdAt,
});

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<AdminUserView[]> {
    const users = await this.prisma.adminUser.findMany({ orderBy: { createdAt: 'asc' } });
    return users.map(toView);
  }

  async create(dto: CreateUserDto): Promise<AdminUserView> {
    const existing = await this.prisma.adminUser.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Ya existe un administrador con ese email');
    const user = await this.prisma.adminUser.create({
      data: { email: dto.email, name: dto.name.trim(), passwordHash: await argon2.hash(dto.password) },
    });
    return toView(user);
  }

  /**
   * Nunca queda la tienda sin un admin activo. Se bloquean las filas de admins activos antes de
   * contar: dos admins desactivándose mutuamente al mismo tiempo no pueden dejarla en cero.
   */
  async update(id: string, dto: UpdateUserDto, actingAdminId: string): Promise<AdminUserView> {
    await this.findOrFail(id);
    if (dto.active === false && id === actingAdminId) {
      throw new ConflictException('No puedes desactivarte a ti mismo');
    }
    const user = await this.prisma.$transaction(async (tx) => {
      if (dto.active === false) {
        const active = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "AdminUser" WHERE "active" = true FOR UPDATE`;
        const othersActive = active.filter((row) => row.id !== id).length;
        if (othersActive === 0) {
          throw new ConflictException('No se puede desactivar al último administrador activo');
        }
      }
      return tx.adminUser.update({
        where: { id },
        data: { name: dto.name?.trim(), active: dto.active },
      });
    });
    return toView(user);
  }

  /** La PROPIA contraseña exige la actual; la de otro admin se restablece (un solo rol). */
  async changePassword(id: string, dto: ChangePasswordDto, actingAdminId: string): Promise<void> {
    const user = await this.findOrFail(id);
    if (id === actingAdminId) {
      if (!dto.currentPassword) {
        throw new BadRequestException('Para cambiar tu contraseña ingresa la actual');
      }
      const valid = await argon2.verify(user.passwordHash, dto.currentPassword).catch(() => false);
      if (!valid) throw new UnauthorizedException('La contraseña actual no es correcta');
    }
    await this.prisma.adminUser.update({
      where: { id },
      data: { passwordHash: await argon2.hash(dto.password) },
    });
  }

  private async findOrFail(id: string): Promise<AdminUser> {
    const user = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Administrador no encontrado');
    return user;
  }
}
