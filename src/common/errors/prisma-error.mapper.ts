import { HttpStatus } from '@nestjs/common';
import { isConnectionError } from '../../prisma/connection-retry.js';

export interface MappedError {
  status: HttpStatus;
  message: string;
}

const BY_CODE: Record<string, MappedError> = {
  P2002: { status: HttpStatus.CONFLICT, message: 'Ya existe un registro con esos datos' },
  P2003: {
    status: HttpStatus.CONFLICT,
    message: 'La operación no es posible porque hay datos relacionados',
  },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'No se encontró el registro' },
};

/**
 * Traduce errores de Prisma que escaparon de los servicios a respuestas HTTP con sentido.
 * Los mensajes son genéricos a propósito: nunca exponen tablas, columnas ni SQL.
 * Devuelve undefined si no es un error de Prisma conocido.
 */
export function mapPrismaError(error: unknown): MappedError | undefined {
  if (isConnectionError(error)) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'El servicio no está disponible en este momento. Intentá de nuevo en unos segundos.',
    };
  }
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? BY_CODE[code] : undefined;
}
