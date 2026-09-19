import { Injectable } from '@nestjs/common';
import { publicUrlFor, type StorageService } from './storage.service.js';

/** Almacenamiento en memoria para tests: permite inspeccionar qué se subió y qué se borró. */
@Injectable()
export class MemoryStorageService implements StorageService {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  put(key: string, body: Buffer, contentType: string): Promise<string> {
    this.objects.set(key, { body, contentType });
    return Promise.resolve(publicUrlFor(key));
  }

  delete(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }
}
