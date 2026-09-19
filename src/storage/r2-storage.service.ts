import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { publicUrlFor, type StorageService } from './storage.service.js';

const REQUIRED_ENV = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
  'R2_PUBLIC_URL',
] as const;

/** Cloudflare R2 vía su API compatible con S3. */
@Injectable()
export class R2StorageService implements StorageService {
  private readonly logger = new Logger(R2StorageService.name);
  private client?: S3Client;

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    await this.getClient().send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        // Las keys son únicas y nunca se reescriben: el navegador y Cloudflare las cachean para siempre.
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return publicUrlFor(key);
  }

  async delete(key: string): Promise<void> {
    try {
      await this.getClient().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
    } catch (error) {
      // Un objeto huérfano en R2 cuesta centavos; fallar el borrado del producto por esto no.
      this.logger.warn(`No se pudo borrar ${key} de R2: ${(error as Error).message}`);
    }
  }

  /** Cliente perezoso: la API arranca aunque R2 no esté configurado; falla recién al subir. */
  private getClient(): S3Client {
    if (this.client) return this.client;
    const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
    if (missing.length > 0) {
      this.logger.error(`Faltan variables de R2: ${missing.join(', ')}`);
      throw new ServiceUnavailableException(
        'El almacenamiento de imágenes no está configurado. Revisá las variables R2_* del servidor.',
      );
    }
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
    return this.client;
  }
}
