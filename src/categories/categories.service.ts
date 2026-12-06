import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { uniqueSlug } from '../common/slug/unique-slug.js';
import type { Category } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CategoryWithCount } from './category.view.js';
import type { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<CategoryWithCount[]> {
    const categories = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    return categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    }));
  }

  async create(dto: CreateCategoryDto): Promise<Category> {
    const slug = await uniqueSlug(dto.name, (candidate) => this.isSlugTaken(candidate));
    const last = await this.prisma.category.aggregate({ _max: { sortOrder: true } });
    return this.prisma.category.create({
      data: { ...dto, slug, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
  }

  async update(id: string, dto: UpdateCategoryDto): Promise<Category> {
    await this.findOrFail(id);
    if (dto.slug && (await this.isSlugTaken(dto.slug, id))) {
      throw new ConflictException('Ya existe una categoría con ese slug');
    }
    return this.prisma.category.update({ where: { id }, data: dto });
  }

  async reorder(ids: string[]): Promise<void> {
    const found = await this.prisma.category.count({ where: { id: { in: ids } } });
    if (found !== ids.length) {
      throw new BadRequestException('El orden incluye categorías que no existen');
    }
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.category.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
  }

  async remove(id: string): Promise<void> {
    await this.findOrFail(id);
    const products = await this.prisma.product.count({ where: { categoryId: id } });
    if (products > 0) {
      throw new ConflictException(
        'No se puede borrar una categoría con productos. Desactívala o mueve los productos a otra categoría.',
      );
    }
    await this.prisma.category.delete({ where: { id } });
  }

  private async findOrFail(id: string): Promise<Category> {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Categoría no encontrada');
    return category;
  }

  private async isSlugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const existing = await this.prisma.category.findUnique({ where: { slug } });
    return existing !== null && existing.id !== exceptId;
  }
}
