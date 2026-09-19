import { Injectable } from '@nestjs/common';
import type { StoreSettings } from '../generated/prisma/client.js';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateSettingsDto } from './dto/update-settings.dto.js';

const SETTINGS_ID = 1;

/**
 * Configuración de la tienda con caché en memoria: la leen casi todos los requests (tema,
 * pedidos, estadísticas) y cambia muy rara vez.
 *
 * Límite conocido: la caché es por proceso. Con una sola instancia de PM2 es correcto; si se
 * pasa a cluster hay que invalidarla entre procesos (ver CLAUDE.md, "Límites conocidos").
 */
@Injectable()
export class SettingsService {
  private cache?: StoreSettings;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<StoreSettings> {
    if (this.cache) return this.cache;
    // upsert y no findUnique: una BD recién migrada sin seed igual funciona con los defaults.
    const settings = await withConnectionRetry(() =>
      this.prisma.storeSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID },
        update: {},
      }),
    );
    this.cache = settings;
    return settings;
  }

  async update(dto: UpdateSettingsDto): Promise<StoreSettings> {
    const settings = await this.prisma.storeSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { ...dto, id: SETTINGS_ID },
      update: dto,
    });
    this.cache = settings;
    return settings;
  }

  /** Para tests: fuerza a releer la BD (p. ej. después de un resetDb). */
  clearCache(): void {
    this.cache = undefined;
  }
}
