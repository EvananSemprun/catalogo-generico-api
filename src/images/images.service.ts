import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { productOgKey } from '../og/og-html.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.service.js';
import { ImageProcessor, type ImagePurpose, type ProcessedFile } from './image-processor.js';
import type { ImageRemovalResult, ProductImageView, UploadedAsset } from './image.view.js';

export const MAX_IMAGES_PER_PRODUCT = 10;

/** Todos los archivos de una imagen de producto en el storage (imagen, miniatura y JPEG para compartir). */
export const productImageKeys = (image: { storageKey: string; thumbStorageKey: string }): string[] => [
  image.storageKey,
  image.thumbStorageKey,
  productOgKey(image.storageKey),
];

@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: ImageProcessor,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async uploadProductImage(productId: string, file: Buffer): Promise<ProductImageView> {
    await this.assertProductExists(productId);
    const count = await this.prisma.productImage.count({ where: { productId } });
    if (count >= MAX_IMAGES_PER_PRODUCT) {
      throw new BadRequestException(
        `Un producto puede tener como máximo ${MAX_IMAGES_PER_PRODUCT} imágenes`,
      );
    }

    const processed = await this.processor.process(file, 'product');
    const id = randomUUID();
    const full = await this.store(`products/${id}`, processed.full);
    const thumb = await this.store(`products/${id}-thumb`, processed.thumb!);
    // Key derivada de la de la imagen (productOgKey): no hace falta guardarla en la BD.
    const og = await this.store(`products/${id}-og`, processed.og!);

    try {
      const image = await this.prisma.productImage.create({
        data: {
          productId,
          url: full.url,
          storageKey: full.storageKey,
          thumbUrl: thumb.url,
          thumbStorageKey: thumb.storageKey,
          sortOrder: count,
        },
      });
      return toView(image);
    } catch (error) {
      // Si la BD falla, no dejar archivos huérfanos.
      await this.deleteKeys([full.storageKey, thumb.storageKey, og.storageKey]);
      throw error;
    }
  }

  /** Logo, banner, categoría, og, favicon: se sube y la URL se guarda después en su entidad. */
  async uploadAsset(purpose: Exclude<ImagePurpose, 'product'>, file: Buffer): Promise<UploadedAsset> {
    const processed = await this.processor.process(file, purpose);
    return this.store(`${purpose}/${randomUUID()}`, processed.full);
  }

  async reorder(productId: string, ids: string[]): Promise<void> {
    const found = await this.prisma.productImage.count({ where: { productId, id: { in: ids } } });
    if (found !== ids.length) {
      throw new BadRequestException('El orden incluye imágenes que no son de este producto');
    }
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.productImage.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
  }

  async updateAlt(productId: string, imageId: string, alt: string | null): Promise<ProductImageView> {
    await this.findOwnedImage(productId, imageId);
    return toView(await this.prisma.productImage.update({ where: { id: imageId }, data: { alt } }));
  }

  /**
   * Borra la imagen. Si era la última de un producto publicado, lo despublica: un producto
   * sin imagen no puede estar en el catálogo (misma regla que al publicar).
   */
  async remove(productId: string, imageId: string): Promise<ImageRemovalResult> {
    const image = await this.findOwnedImage(productId, imageId);
    const productDeactivated = await this.prisma.$transaction(async (tx) => {
      await tx.productImage.delete({ where: { id: imageId } });
      const remaining = await tx.productImage.count({ where: { productId } });
      if (remaining > 0) return false;
      const updated = await tx.product.updateMany({
        where: { id: productId, active: true },
        data: { active: false },
      });
      return updated.count > 0;
    });
    await this.deleteKeys(productImageKeys(image));
    return { productDeactivated };
  }

  /** Borrado best-effort (lo usa también el borrado de productos y banners). */
  async deleteKeys(keys: string[]): Promise<void> {
    await Promise.all(
      keys.map((key) =>
        this.storage.delete(key).catch((error: Error) => {
          this.logger.warn(`No se pudo borrar ${key}: ${error.message}`);
        }),
      ),
    );
  }

  private async store(baseKey: string, file: ProcessedFile): Promise<UploadedAsset> {
    const storageKey = `${baseKey}.${file.extension}`;
    const url = await this.storage.put(storageKey, file.body, file.contentType);
    return { url, storageKey };
  }

  private async assertProductExists(productId: string): Promise<void> {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Producto no encontrado');
  }

  /** La imagen debe pertenecer al producto de la URL: nada de tocar imágenes ajenas por id. */
  private async findOwnedImage(productId: string, imageId: string) {
    const image = await this.prisma.productImage.findFirst({ where: { id: imageId, productId } });
    if (!image) throw new NotFoundException('Imagen no encontrada');
    return image;
  }
}

function toView(image: ProductImageView): ProductImageView {
  return {
    id: image.id,
    url: image.url,
    thumbUrl: image.thumbUrl,
    alt: image.alt,
    sortOrder: image.sortOrder,
  };
}
