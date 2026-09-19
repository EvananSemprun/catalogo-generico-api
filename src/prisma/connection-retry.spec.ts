import { isConnectionError, withConnectionRetry } from './connection-retry.js';

/** Forma real de los errores de Prisma 7 + @prisma/adapter-pg (verificada contra un puerto cerrado). */
const prismaError = (code: string, adapterKind?: string) =>
  Object.assign(new Error(code), {
    code,
    meta: adapterKind ? { driverAdapterError: { cause: { kind: adapterKind } } } : {},
  });

const FAST = { attempts: 3, baseDelayMs: 1 };

describe('isConnectionError', () => {
  it('reconoce P1001 de una query de modelo', () => {
    expect(isConnectionError(prismaError('P1001', 'DatabaseNotReachable'))).toBe(true);
  });

  it('reconoce P2010 de una query raw cuando el adaptador dice que la BD no responde', () => {
    expect(isConnectionError(prismaError('P2010', 'DatabaseNotReachable'))).toBe(true);
  });

  it('reconoce una conexión cerrada por el servidor', () => {
    expect(isConnectionError(prismaError('P2010', 'ConnectionClosed'))).toBe(true);
  });

  it('NO confunde un P2010 de SQL inválido con una caída', () => {
    expect(isConnectionError(prismaError('P2010', 'postgres'))).toBe(false);
  });

  it('NO reintenta violaciones de unicidad ni otros errores de lógica', () => {
    expect(isConnectionError(prismaError('P2002', 'UniqueConstraintViolation'))).toBe(false);
  });

  it('tolera valores que no son errores', () => {
    expect(isConnectionError(undefined)).toBe(false);
    expect(isConnectionError('boom')).toBe(false);
  });
});

describe('withConnectionRetry', () => {
  it('reintenta errores de conexión y devuelve el resultado', async () => {
    const op = vi
      .fn()
      .mockRejectedValueOnce(prismaError('P1017'))
      .mockResolvedValueOnce('ok');
    await expect(withConnectionRetry(op, FAST)).resolves.toBe('ok');
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('NO reintenta errores de lógica/query', async () => {
    const op = vi.fn().mockRejectedValue(prismaError('P2002'));
    await expect(withConnectionRetry(op, FAST)).rejects.toMatchObject({ code: 'P2002' });
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('se rinde tras agotar los intentos y propaga el último error', async () => {
    const op = vi.fn().mockRejectedValue(prismaError('P1001', 'DatabaseNotReachable'));
    await expect(withConnectionRetry(op, FAST)).rejects.toMatchObject({ code: 'P1001' });
    expect(op).toHaveBeenCalledTimes(3);
  });
});
