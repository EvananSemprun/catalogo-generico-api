import { Global, Module } from '@nestjs/common';
import { MemoryStorageService } from './memory-storage.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { STORAGE_SERVICE } from './storage.service.js';

@Global()
@Module({
  providers: [
    {
      provide: STORAGE_SERVICE,
      useClass: process.env.NODE_ENV === 'test' ? MemoryStorageService : R2StorageService,
    },
  ],
  exports: [STORAGE_SERVICE],
})
export class StorageModule {}
