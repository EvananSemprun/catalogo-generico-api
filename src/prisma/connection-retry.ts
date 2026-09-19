/**
 * Prisma 7 + @prisma/adapter-pg reporta una caída de la BD de dos formas (verificado):
 *  - query de modelo → code P1001 (y meta.driverAdapterError.cause.kind)
 *  - query raw       → code P2010 con meta.driverAdapterError.cause.kind
 * Por eso se miran ambos: el código clásico P1xxx O el tipo que informa el adaptador.
 */
const CONNECTION_ERROR_CODES = new Set(['P1001', 'P1002', 'P1017']);
const CONNECTION_ADAPTER_KINDS = new Set([
  'DatabaseNotReachable',
  'ConnectionClosed',
  'SocketTimeout',
  'TooManyConnections',
]);

interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
}

interface PrismaLikeError {
  code?: unknown;
  meta?: { driverAdapterError?: { cause?: { kind?: unknown } } };
}

export function isConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, meta } = error as PrismaLikeError;
  if (typeof code === 'string' && CONNECTION_ERROR_CODES.has(code)) return true;
  const adapterKind = meta?.driverAdapterError?.cause?.kind;
  return typeof adapterKind === 'string' && CONNECTION_ADAPTER_KINDS.has(adapterKind);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reintenta con backoff SOLO fallos transitorios de conexión (la BD cerró un socket inactivo,
 * se reinició por un update...). Los errores de lógica/query se propagan de inmediato.
 *
 * PROHIBIDO usarlo dentro de una transacción abierta o envolviendo una escritura no
 * idempotente: riesgo de doble escritura. Usarlo en lecturas y en el health check.
 */
export async function withConnectionRetry<T>(
  operation: () => Promise<T>,
  { attempts = 3, baseDelayMs = 200 }: RetryOptions = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isConnectionError(error) || attempt >= attempts) throw error;
      await wait(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}
