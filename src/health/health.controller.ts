import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator.js';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthStatus } from './health.view.js';

/** Para el monitoreo del VPS. No expone versión ni detalles internos. */
@ApiTags('salud')
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @SkipThrottle()
  @Get()
  async check(): Promise<HealthStatus> {
    try {
      await withConnectionRetry(() => this.prisma.$queryRaw`SELECT 1`);
      return { status: 'ok' };
    } catch (error) {
      this.logger.error(`Health: la BD no responde: ${(error as Error).message}`);
      throw new ServiceUnavailableException({ status: 'db_down' });
    }
  }
}
