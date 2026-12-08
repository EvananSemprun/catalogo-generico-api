import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Addon } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { money } from '../products/product.mapper.js';
import type { AddonView, AddonWithCount } from './addon.view.js';
import type { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto.js';

const toView = (addon: Addon): AddonView => ({
  id: addon.id,
  name: addon.name,
  price: money(addon.price),
  active: addon.active,
  sortOrder: addon.sortOrder,
  createdAt: addon.createdAt,
  updatedAt: addon.updatedAt,
});

@Injectable()
export class AddonsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<AddonWithCount[]> {
    const addons = await this.prisma.addon.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    return addons.map((addon) => ({ ...toView(addon), productCount: addon._count.products }));
  }

  async create(dto: CreateAddonDto): Promise<AddonView> {
    const last = await this.prisma.addon.aggregate({ _max: { sortOrder: true } });
    const addon = await this.prisma.addon.create({
      data: { ...dto, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    return toView(addon);
  }

  async update(id: string, dto: UpdateAddonDto): Promise<AddonView> {
    await this.findOrFail(id);
    return toView(await this.prisma.addon.update({ where: { id }, data: dto }));
  }

  async reorder(ids: string[]): Promise<void> {
    const found = await this.prisma.addon.count({ where: { id: { in: ids } } });
    if (found !== ids.length) {
      throw new BadRequestException('El orden incluye adicionales que no existen');
    }
    await this.prisma.$transaction(
      ids.map((id, index) => this.prisma.addon.update({ where: { id }, data: { sortOrder: index } })),
    );
  }

  /**
   * Un adicional con pedidos NO se borra (la historia lo referencia): se desactiva. Sin pedidos,
   * se borra y desaparece de los productos que lo tenían.
   */
  async remove(id: string): Promise<void> {
    await this.findOrFail(id);
    await this.prisma.$transaction(async (tx) => {
      // Bloquear el adicional ANTES de contar pedidos. Insertar un OrderItemAddon toma un lock de
      // clave foránea sobre él: un pedido en curso termina antes de que contemos (y lo vemos), o
      // espera al borrado y falla limpio. Contar y borrar sin el lock no ve un insert en curso.
      await tx.$queryRaw`SELECT "id" FROM "Addon" WHERE "id" = ${id} FOR UPDATE`;
      const orders = await tx.orderItemAddon.count({ where: { addonId: id } });
      if (orders > 0) {
        throw new ConflictException('El adicional tiene pedidos; desactívalo en lugar de borrarlo');
      }
      await tx.addon.delete({ where: { id } });
    });
  }

  private async findOrFail(id: string): Promise<Addon> {
    const addon = await this.prisma.addon.findUnique({ where: { id } });
    if (!addon) throw new NotFoundException('Adicional no encontrado');
    return addon;
  }
}
