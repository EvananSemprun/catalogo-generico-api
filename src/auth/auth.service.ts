import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionAdmin, SessionTokenPayload } from './auth.types.js';

const INVALID_CREDENTIALS = 'Credenciales inválidas';

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

@Injectable()
export class AuthService {
  /** Hash de relleno: se verifica contra él cuando el email no existe (ver login). */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<{ admin: SessionAdmin; token: string }> {
    const user = await withConnectionRetry(() =>
      this.prisma.adminUser.findUnique({ where: { email: normalizeEmail(email) } }),
    );

    // Siempre se ejecuta un argon2.verify, exista o no el usuario: si solo se verificara
    // cuando existe, el tiempo de respuesta revelaría qué emails están registrados.
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await argon2.verify(hash, password).catch(() => false);

    if (!user || !user.active || !passwordOk) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const payload: SessionTokenPayload = { sub: user.id };
    return {
      admin: { id: user.id, email: user.email, name: user.name },
      token: await this.jwt.signAsync(payload),
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= argon2.hash('relleno-para-igualar-tiempos-de-respuesta');
    return this.dummyHash;
  }
}
