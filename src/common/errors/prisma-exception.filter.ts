import { ArgumentsHost, Catch, HttpStatus, Logger, type ExceptionFilter } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import { mapPrismaError } from './prisma-error.mapper.js';

/**
 * Red de seguridad global: un error de Prisma que ningún servicio manejó no termina en un
 * 500 opaco. Lo que no reconoce lo delega al manejo por defecto de Nest.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  override catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost): void {
    const mapped = mapPrismaError(exception);
    if (!mapped) {
      super.catch(exception, host);
      return;
    }
    if (mapped.status === HttpStatus.SERVICE_UNAVAILABLE) {
      this.logger.error(`BD no disponible tras reintentos: ${exception.message}`);
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(mapped.status)
      .json({ statusCode: mapped.status, message: mapped.message });
  }
}
