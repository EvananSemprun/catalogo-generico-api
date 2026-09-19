import type { Request } from 'express';

/**
 * IP real del visitante detrás de Cloudflare + nginx.
 *
 * OJO: cf-connecting-ip es falsificable si el origen acepta tráfico que no venga de
 * Cloudflare. Por eso el firewall del VPS solo debe aceptar los rangos de Cloudflare
 * (ver deploy/DEPLOY.md, Fase 6).
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim().length > 0) return cfIp.trim();
  return req.ip ?? req.socket?.remoteAddress ?? 'desconocida';
}
