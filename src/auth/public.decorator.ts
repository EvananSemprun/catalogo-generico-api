import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Abre una ruta sin sesión. Todo lo demás exige sesión por el guard global.
 * Cada ruta @Public() tiene que figurar en la allowlist de test/security/public-routes.e2e-spec.ts.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
