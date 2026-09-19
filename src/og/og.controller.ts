import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator.js';
import { OgService } from './og.service.js';

export class OgRenderQuery {
  /** Solo letras, números, guiones y barras: sin "..", sin query, sin caracteres raros. */
  @IsString()
  @MaxLength(200)
  @Matches(/^\/(?:[a-zA-Z0-9_-]+\/?)*$/, { message: 'Ruta inválida' })
  path: string;
}

/** Origen de las imágenes (R2) para la CSP; sin R2 configurado, solo las propias. */
function imageSources(): string {
  try {
    const origin = process.env.R2_PUBLIC_URL ? new URL(process.env.R2_PUBLIC_URL).origin : '';
    return ["'self'", 'data:', origin].filter(Boolean).join(' ');
  } catch {
    return "'self' data:";
  }
}

/**
 * CSP de la página. Scripts: solo los propios y el inline con el nonce de ESTA respuesta.
 * Estilos: se permite inline (la librería de avisos inyecta los suyos); su riesgo es mucho menor
 * que el de scripts. Ojo: poner un nonce en style-src anularía 'unsafe-inline'.
 */
const contentSecurityPolicy = (nonce: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    `img-src ${imageSources()}`,
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

/** nginx envía acá toda ruta de la web que no sea /api ni un archivo estático. */
@ApiExcludeController()
@Controller('og')
export class OgController {
  constructor(private readonly og: OgService) {}

  @Public()
  @Get('render')
  async render(@Query() query: OgRenderQuery, @Res() res: Response): Promise<void> {
    const { html, nonce } = await this.og.render(query.path);
    res
      .status(200)
      .type('html')
      // private: lleva un nonce de CSP propio; un caché compartido repartiría el mismo a todos.
      .setHeader('Cache-Control', 'private, max-age=60')
      .setHeader('Content-Security-Policy', contentSecurityPolicy(nonce))
      .send(html);
  }
}
