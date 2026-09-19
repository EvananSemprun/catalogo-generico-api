import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { getClientIp } from '../http/client-ip.js';

/**
 * Rate limit por IP REAL del visitante. Sin esto, detrás de Cloudflare + nginx todos los
 * visitantes comparten la IP del proxy y el límite los bloquea a todos a la vez.
 */
@Injectable()
export class RealIpThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    return Promise.resolve(getClientIp(req as unknown as Request));
  }
}
