import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { storageKeyFromUrl } from '../common/validation/validators.js';
import type { Banner } from '../generated/prisma/client.js';
import { ImagesService } from '../images/images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto.js';

import type { BannerView } from './banner.view.js';

export const MAX_BANNERS = 8;

const toView = (banner: Banner): BannerView => ({
  id: banner.id,
  imageUrl: banner.imageUrl,
  title: banner.title,
  linkUrl: banner.linkUrl,
  sortOrder: banner.sortOrder,
  active: banner.active,
});

/** La URL ya pasó @IsStorageUrl('banner'): la key existe. */
const keyOf = (imageUrl: string): string => storageKeyFromUrl(imageUrl)!;

@Injectable()
export class BannersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagesService,
  ) {}

  async list(): Promise<BannerView[]> {
    const banners = await this.prisma.banner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return banners.map(toView);
  }

  async create(dto: CreateBannerDto): Promise<BannerView> {
    const count = await this.prisma.banner.count();
    if (count >= MAX_BANNERS) {
      throw new BadRequestException(`Se permiten como máximo ${MAX_BANNERS} banners`);
    }
    const banner = await this.prisma.banner.create({
      data: { ...dto, storageKey: keyOf(dto.imageUrl), sortOrder: count },
    });
    return toView(banner);
  }

  async update(id: string, dto: UpdateBannerDto): Promise<BannerView> {
    const current = await this.findOrFail(id);
    const banner = await this.prisma.banner.update({
      where: { id },
      data: { ...dto, storageKey: dto.imageUrl ? keyOf(dto.imageUrl) : undefined },
    });
    if (dto.imageUrl && banner.storageKey !== current.storageKey) {
      await this.images.deleteKeys([current.storageKey]);
    }
    return toView(banner);
  }

  async reorder(ids: string[]): Promise<void> {
    const found = await this.prisma.banner.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new BadRequestException('El orden incluye banners que no existen');
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.banner.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
  }

  async remove(id: string): Promise<void> {
    const banner = await this.findOrFail(id);
    await this.prisma.banner.delete({ where: { id } });
    await this.images.deleteKeys([banner.storageKey]);
  }

  private async findOrFail(id: string): Promise<Banner> {
    const banner = await this.prisma.banner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException('Banner no encontrado');
    return banner;
  }
}
