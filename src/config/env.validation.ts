const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Valida el entorno al arrancar: mejor que la API no levante a que levante
 * con un secreto débil o sin base de datos y falle en el primer request.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  if (typeof config.DATABASE_URL !== 'string' || config.DATABASE_URL.length === 0) {
    errors.push('Falta DATABASE_URL');
  }
  const jwtSecret = config.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(`JWT_SECRET debe tener al menos ${MIN_JWT_SECRET_LENGTH} caracteres`);
  }
  if (config.NODE_ENV === 'production' && config.COOKIE_SECURE !== 'true') {
    errors.push('En producción COOKIE_SECURE debe ser true');
  }

  if (errors.length > 0) {
    throw new Error(`Configuración inválida del entorno:\n- ${errors.join('\n- ')}`);
  }
  return config;
}
