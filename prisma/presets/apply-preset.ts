import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { ImageProcessor } from '../../src/images/image-processor.js';
import { slugify } from '../../src/common/slug/slugify.js';
import { buildOptionKey } from '../../src/products/variants/option-key.js';
import type { StorageService } from '../../src/storage/storage.service.js';
import type { Preset, PresetProduct } from './types.js';

export interface ApplyPresetOptions {
  /** Sin storage (R2 sin configurar), los productos se publican sin imagen: se ve el placeholder. */
  storage?: StorageService;
  log?: (message: string) => void;
}

/** Imagen de demostración: color de fondo + nombre del producto. Se genera, no se descarga. */
async function placeholderImage(product: PresetProduct): Promise<Buffer> {
  const safe = product.name.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500">
    <rect width="100%" height="100%" fill="${product.swatch}"/>
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="Georgia, serif"
      font-size="72" fill="#ffffff" fill-opacity="0.9">${safe}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function uploadImage(storage: StorageService, product: PresetProduct) {
  const processed = await new ImageProcessor().process(await placeholderImage(product), 'product');
  const id = randomUUID();
  const put = async (suffix: string, file: { body: Buffer; contentType: string; extension: string }) => {
    const key = `products/${id}${suffix}.${file.extension}`;
    return { key, url: await storage.put(key, file.body, file.contentType) };
  };
  const full = await put('', processed.full);
  const thumb = await put('-thumb', processed.thumb!);
  await put('-og', processed.og!);
  return { url: full.url, storageKey: full.key, thumbUrl: thumb.url, thumbStorageKey: thumb.key };
}

/**
 * Carga un catálogo de demo. Se niega si ya hay productos: nunca pisa datos de un cliente real.
 * Deja el mismo rastro que la app: variantes con optionKey, stock inicial con su movimiento.
 */
export async function applyPreset(prisma: PrismaClient, preset: Preset, options: ApplyPresetOptions = {}): Promise<void> {
  const log = options.log ?? (() => undefined);
  if ((await prisma.product.count()) > 0) {
    throw new Error('La base ya tiene productos: el catálogo de demo solo se carga en una tienda vacía');
  }

  await prisma.storeSettings.upsert({ where: { id: 1 }, create: { id: 1, ...preset.settings }, update: preset.settings });

  const categoryIds = new Map<string, string>();
  for (const [index, name] of preset.categories.entries()) {
    const category = await prisma.category.create({ data: { name, slug: slugify(name), sortOrder: index } });
    categoryIds.set(name, category.id);
  }

  const addonIds = new Map<string, string>();
  for (const [index, addon] of (preset.addons ?? []).entries()) {
    const created = await prisma.addon.create({ data: { name: addon.name, price: addon.price, sortOrder: index } });
    addonIds.set(addon.name, created.id);
  }

  if (!options.storage) log('Sin almacenamiento de imágenes (R2): los productos quedan con el placeholder.');

  for (const [index, product] of preset.products.entries()) {
    const image = options.storage ? await uploadImage(options.storage, product) : undefined;
    const created = await prisma.product.create({
      data: {
        name: product.name,
        slug: slugify(product.name),
        description: product.description,
        basePrice: product.basePrice,
        categoryId: categoryIds.get(product.category)!,
        featured: product.featured ?? false,
        sortOrder: index,
        active: true,
        optionNames: product.optionNames,
        attributes: product.attributes,
        images: image ? { create: image } : undefined,
        addons: product.addons?.length
          ? { create: product.addons.map((name) => ({ addonId: addonIds.get(name)! })) }
          : undefined,
        variants: {
          create: product.variants.map((variant) => ({
            optionValues: variant.values,
            optionKey: buildOptionKey(variant.values),
            stock: variant.stock,
            priceOverride: variant.price,
          })),
        },
      },
      include: { variants: true },
    });
    const withStock = created.variants.filter((variant) => variant.stock > 0);
    if (withStock.length) {
      await prisma.stockMovement.createMany({
        data: withStock.map((variant) => ({ variantId: variant.id, delta: variant.stock, reason: 'INITIAL', note: 'Catálogo de demo' })),
      });
    }
    log(`  ✓ ${product.name}`);
  }
}
