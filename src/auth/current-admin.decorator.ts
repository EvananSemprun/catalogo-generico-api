import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { SessionAdmin } from './auth.types.js';
import type { AuthenticatedRequest } from './jwt-cookie.guard.js';

/** El admin de la sesión, cargado por JwtCookieGuard. Solo en rutas NO públicas. */
export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionAdmin => {
    const admin = context.switchToHttp().getRequest<AuthenticatedRequest>().admin;
    // Si esto pasa, alguien usó @CurrentAdmin() en una ruta @Public(): es un bug, no un 500 mudo.
    if (!admin) throw new UnauthorizedException('Sesión inválida o expirada');
    return admin;
  },
);
