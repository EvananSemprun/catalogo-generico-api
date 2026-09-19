import { HttpStatus } from '@nestjs/common';
import { mapPrismaError } from './prisma-error.mapper.js';

const prismaError = (code: string, adapterKind?: string) =>
  Object.assign(new Error(code), {
    code,
    meta: adapterKind ? { driverAdapterError: { cause: { kind: adapterKind } } } : {},
  });

describe('mapPrismaError', () => {
  it('BD caída (tras agotar reintentos) → 503, no 500', () => {
    expect(mapPrismaError(prismaError('P1001', 'DatabaseNotReachable'))?.status).toBe(
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    expect(mapPrismaError(prismaError('P2010', 'ConnectionClosed'))?.status).toBe(
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  });

  it('violación de unicidad → 409', () => {
    expect(mapPrismaError(prismaError('P2002'))?.status).toBe(HttpStatus.CONFLICT);
  });

  it('registro inexistente → 404', () => {
    expect(mapPrismaError(prismaError('P2025'))?.status).toBe(HttpStatus.NOT_FOUND);
  });

  it('clave foránea violada → 409', () => {
    expect(mapPrismaError(prismaError('P2003'))?.status).toBe(HttpStatus.CONFLICT);
  });

  it('un error que no es de Prisma no se mapea (lo maneja Nest)', () => {
    expect(mapPrismaError(new Error('otra cosa'))).toBeUndefined();
    expect(mapPrismaError(prismaError('P9999'))).toBeUndefined();
  });

  it('los mensajes no filtran detalles internos (tablas, columnas, SQL)', () => {
    const mapped = mapPrismaError(prismaError('P2002'));
    expect(mapped?.message).not.toMatch(/Unique constraint|Order|Product|column/i);
  });
});
