import { BadRequestException, Injectable } from '@nestjs/common';
import sharp, { type Sharp } from 'sharp';

/** Formatos de entrada aceptados. El formato sale del CONTENIDO, nunca del nombre ni del Content-Type. */
const ALLOWED_INPUT_FORMATS = new Set(['jpeg', 'png', 'webp']);
/** Frena "bombas de descompresión": imágenes chicas en bytes pero gigantes en píxeles. */
const MAX_INPUT_PIXELS = 50_000_000;

export const IMAGE_PURPOSES = ['product', 'banner', 'category', 'logo', 'favicon', 'og'] as const;
export type ImagePurpose = (typeof IMAGE_PURPOSES)[number];

export interface ProcessedFile {
  body: Buffer;
  contentType: string;
  extension: string;
}

export interface ProcessedImage {
  full: ProcessedFile;
  /** Solo productos: miniatura para las grillas (menos datos móviles). */
  thumb?: ProcessedFile;
  /** Solo productos: JPEG 1200x630 para la vista previa del link del producto en WhatsApp. */
  og?: ProcessedFile;
}

const webp = (quality: number) => (image: Sharp) => image.webp({ quality });
const resize = (width: number) => (image: Sharp) =>
  image.resize({ width, withoutEnlargement: true });

interface Output {
  transform: (image: Sharp) => Sharp;
  contentType: string;
  extension: string;
}

const WEBP = (width: number, quality = 82): Output => ({
  transform: (image) => webp(quality)(resize(width)(image)),
  contentType: 'image/webp',
  extension: 'webp',
});

// Vista previa del link: JPEG, porque el soporte de WebP en WhatsApp/Facebook es irregular.
const OG_JPEG: Output = {
  transform: (image) =>
    image.resize(1200, 630, { fit: 'cover' }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }),
  contentType: 'image/jpeg',
  extension: 'jpg',
};

const PROFILES: Record<ImagePurpose, { full: Output; thumb?: Output; og?: Output }> = {
  product: { full: WEBP(1200), thumb: WEBP(400, 78), og: OG_JPEG },
  banner: { full: WEBP(1600) },
  category: { full: WEBP(800) },
  logo: { full: WEBP(512, 90) },
  favicon: {
    full: {
      transform: (image) => image.resize(64, 64, { fit: 'cover' }).png(),
      contentType: 'image/png',
      extension: 'png',
    },
  },
  og: { full: OG_JPEG },
};

/**
 * Valida y re-codifica imágenes subidas. Re-codificar SIEMPRE (nunca guardar el archivo
 * original) descarta los metadatos EXIF (ubicación GPS, cámara) y cualquier payload embebido.
 */
@Injectable()
export class ImageProcessor {
  async process(input: Buffer, purpose: ImagePurpose): Promise<ProcessedImage> {
    const format = await this.detectFormat(input);
    if (!format || !ALLOWED_INPUT_FORMATS.has(format)) {
      throw new BadRequestException('Formato no permitido. Sube una imagen JPG, PNG o WebP.');
    }

    const profile = PROFILES[purpose];
    try {
      // .rotate() sin argumentos aplica la orientación EXIF antes de descartar los metadatos.
      const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
      const optional = (output?: Output) =>
        output ? this.render(base, output) : Promise.resolve(undefined);
      const [full, thumb, og] = await Promise.all([
        this.render(base, profile.full),
        optional(profile.thumb),
        optional(profile.og),
      ]);
      return { full, thumb, og };
    } catch {
      throw new BadRequestException('No se pudo procesar la imagen. Prueba con otro archivo.');
    }
  }

  private async render(base: Sharp, output: Output): Promise<ProcessedFile> {
    const body = await output.transform(base.clone()).toBuffer();
    return { body, contentType: output.contentType, extension: output.extension };
  }

  private async detectFormat(input: Buffer): Promise<string | undefined> {
    if (input.length === 0) return undefined;
    try {
      return (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
    } catch {
      return undefined;
    }
  }
}
