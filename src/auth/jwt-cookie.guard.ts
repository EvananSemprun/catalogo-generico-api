import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionAdmin, SessionTokenPayload } from './auth.types.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { SESSION_COOKIE } from './session-cookie.js';

export interface AuthenticatedRequest extends Request {
  admin?: SessionAdmin;
}

const INVALID_SESSION = 'Sesión inválida o expirada';

/**
 * Guard GLOBAL: toda ruta exige sesión salvo las marcadas @Public().
 * Así un endpoint nuevo nace protegido; olvidarse de protegerlo es imposible.
 *
 * La sesión solo se acepta por cookie httpOnly (nunca por header), y en cada request se
 * vuelve a comprobar que el admin exista y esté activo: desactivarlo corta su sesión al instante.
 */
@Injectable()
export class JwtCookieGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length === 0) {
      throw new UnauthorizedException(INVALID_SESSION);
    }

    const payload = await this.jwt
      .verifyAsync<SessionTokenPayload>(token)
      .catch(() => undefined);
    if (!payload?.sub) throw new UnauthorizedException(INVALID_SESSION);

    // Lectura fuera de transacción: se reintenta si la BD cortó una conexión inactiva.
    // El guard corre en TODAS las rutas de admin: sin esto, un corte transitorio es un 500.
    const user = await withConnectionRetry(() =>
      this.prisma.adminUser.findUnique({ where: { id: payload.sub } }),
    );
    if (!user?.active) throw new UnauthorizedException(INVALID_SESSION);

    req.admin = { id: user.id, email: user.email, name: user.name };
    return true;
  }
}
