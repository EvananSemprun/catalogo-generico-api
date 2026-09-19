import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import {
  htmlDisguisedAsJpeg,
  jpegWithExif,
  smallPng,
  svgWithScript,
} from '../../test/utils/images.js';
import { ImageProcessor } from './image-processor.js';

describe('ImageProcessor', () => {
  const processor = new ImageProcessor();

  it('producto: JPEG grande → WebP 1200 + miniatura 400', async () => {
    const result = await processor.process(await jpegWithExif(), 'product');
    const full = await sharp(result.full.body).metadata();
    const thumb = await sharp(result.thumb!.body).metadata();
    expect(full.format).toBe('webp');
    expect(full.width).toBe(1200);
    expect(thumb.format).toBe('webp');
    expect(thumb.width).toBe(400);
    expect(result.full.contentType).toBe('image/webp');
  });

  it('producto: también una versión JPEG 1200x630 para la vista previa del link en WhatsApp', async () => {
    const result = await processor.process(await jpegWithExif(), 'product');
    expect(await sharp(result.og!.body).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    expect(result.og!.extension).toBe('jpg');
  });

  it('elimina los metadatos EXIF (ubicación, cámara) al re-codificar', async () => {
    const input = await jpegWithExif();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const result = await processor.process(input, 'product');
    expect((await sharp(result.full.body).metadata()).exif).toBeUndefined();
    expect((await sharp(result.thumb!.body).metadata()).exif).toBeUndefined();
  });

  it('no agranda imágenes chicas', async () => {
    const result = await processor.process(await smallPng(), 'product');
    expect((await sharp(result.full.body).metadata()).width).toBe(300);
  });

  it('imagen para compartir (og): JPEG 1200x630, que WhatsApp sí muestra', async () => {
    const result = await processor.process(await jpegWithExif(), 'og');
    const meta = await sharp(result.full.body).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    expect(result.thumb).toBeUndefined();
  });

  it('favicon: PNG cuadrado de 64', async () => {
    const result = await processor.process(await smallPng(), 'favicon');
    expect(await sharp(result.full.body).metadata()).toMatchObject({
      format: 'png',
      width: 64,
      height: 64,
    });
  });

  it('rechaza HTML disfrazado de JPEG', async () => {
    await expect(processor.process(htmlDisguisedAsJpeg(), 'product')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rechaza SVG aunque sharp lo sepa leer (puede traer scripts)', async () => {
    await expect(processor.process(svgWithScript(), 'product')).rejects.toThrow(
      /Formato no permitido/,
    );
  });

  it('rechaza un buffer vacío', async () => {
    await expect(processor.process(Buffer.alloc(0), 'product')).rejects.toThrow(
      BadRequestException,
    );
  });
});
