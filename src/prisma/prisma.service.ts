import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { withConnectionRetry } from './connection-retry.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }

  /**
   * El pool conecta de forma diferida: acá solo se comprueba que la BD responda.
   * Si no responde, se loguea y la app arranca igual (/api/health dará 503): una BD que
   * se está reiniciando no debe tumbar el proceso ni dejar a PM2 en un bucle de reinicios.
   */
  async onModuleInit(): Promise<void> {
    try {
      await withConnectionRetry(() => this.$queryRaw`SELECT 1`);
    } catch (error) {
      this.logger.error(`La base de datos no responde al arrancar: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
