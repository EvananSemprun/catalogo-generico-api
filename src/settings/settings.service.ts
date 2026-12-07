import { Injectable } from '@nestjs/common';
import { Prisma, type StoreSettings } from '../generated/prisma/client.js';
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
    const data = { ...dto, ...(await this.rateTimestamp(dto.secondaryCurrencyRate)) };
    const settings = await this.prisma.storeSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { ...data, id: SETTINGS_ID },
      update: data,
    });
    this.cache = settings;
    return settings;
  }

  /**
   * La fecha de la tasa la fija el SERVIDOR: `now()` solo si la tasa cambia de VALOR ("36.5" y
   * "36.500000" son la misma), null si se apaga. Si la tasa no viene en el update, no se toca.
   */
  private async rateTimestamp(
    rate: string | null | undefined,
  ): Promise<{ secondaryRateUpdatedAt?: Date | null }> {
    if (rate === undefined) return {};
    if (rate === null) return { secondaryRateUpdatedAt: null };
    const current = (await this.get()).secondaryCurrencyRate;
    const unchanged = current !== null && current.equals(new Prisma.Decimal(rate));
    return unchanged ? {} : { secondaryRateUpdatedAt: new Date() };
  }

  /** Para tests: fuerza a releer la BD (p. ej. después de un resetDb). */
  clearCache(): void {
    this.cache = undefined;
  }
}
