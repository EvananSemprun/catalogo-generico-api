import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  HttpStatus,
  PayloadTooLargeException,
  type ExceptionFilter,
} from '@nestjs/common';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface.js';
import type { Response } from 'express';

export const MAX_UPLOAD_MB = 8;

/** multer en memoria con tope duro: un archivo gigante se corta antes de llenar la RAM. */
export const UPLOAD_OPTIONS: MulterOptions = {
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
};

/** Lo único que se usa del archivo de multer: sus bytes (nombre y MIME del cliente se ignoran). */
export interface UploadedImage {
  buffer: Buffer;
}

export const requireFile = (file: UploadedImage | undefined): Buffer => {
  if (!file?.buffer) throw new BadRequestException('Falta el archivo de imagen (campo "file")');
  return file.buffer;
};

/** Documenta en OpenAPI el cuerpo multipart con un único campo "file". */
export const ApiImageUpload = (): MethodDecorator => (target, key, descriptor) => {
  ApiConsumes('multipart/form-data')(target, key, descriptor);
  ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })(target, key, descriptor);
};

/** Traduce el 413 de multer ("File too large") a un mensaje útil para el dueño de la tienda. */
@Catch(PayloadTooLargeException)
export class UploadTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.PAYLOAD_TOO_LARGE)
      .json({
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        message: `La imagen supera el máximo de ${MAX_UPLOAD_MB} MB`,
      });
  }
}
