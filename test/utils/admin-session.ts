import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import { SESSION_COOKIE } from '../../src/auth/session-cookie.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * Crea un admin y devuelve su cookie de sesión firmada con el secreto real.
 * No pasa por /auth/login para no consumir su rate limit en cada test.
 */
export async function createAdminSession(
  app: NestExpressApplication,
  email = `admin-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`,
): Promise<{ adminId: string; cookie: string }> {
  const prisma = app.get(PrismaService);
  const admin = await prisma.adminUser.create({
    data: { email, name: 'Admin Test', passwordHash: await argon2.hash('Secreta123!') },
  });
  const token = await app.get(JwtService).signAsync({ sub: admin.id });
  return { adminId: admin.id, cookie: `${SESSION_COOKIE}=${token}` };
}
