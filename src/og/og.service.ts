import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { withConnectionRetry } from '../prisma/connection-retry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicSettings } from '../settings/public-settings.mapper.js';
import { HEX_COLOR } from '../settings/settings.constants.js';
import { SettingsService } from '../settings/settings.service.js';
import { publicUrlFor } from '../storage/storage.service.js';
import { injectHead, productOgKey } from './og-html.js';

const DESCRIPTION_MAX = 160;
const PRODUCT_PATH = /^\/p\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/;

export interface RenderedPage {
  html: string;
  nonce: string;
}

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/**
 * Sirve el index.html de la web con la vista previa del link (Open Graph) según la ruta:
 * datos de la tienda, o del producto si es /p/:slug y está publicado. El path SOLO decide qué
 * metadatos poner: nunca se usa para leer archivos.
 */
@Injectable()
export class OgService {
  private readonly logger = new Logger(OgService.name);
  private template?: { path: string; mtimeMs: number; html: string };

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Cualquier falla (bug, BD caída tras reintentos) sale como 503: nginx la atrapa y sirve el
   * index.html estático. Un 500 dejaría al visitante mirando un JSON de error en vez del catálogo.
   */
  async render(path: string): Promise<RenderedPage> {
    try {
      return await this.buildPage(path);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw this.unavailable(error instanceof Error ? (error.stack ?? error.message) : String(error));
    }
  }

  private async buildPage(path: string): Promise<RenderedPage> {
    const template = await this.loadTemplate();
    const settings = await this.settings.get();
    const publicSettings = toPublicSettings(settings);

    let title = settings.storeName;
    let description = settings.description || `Catálogo de ${settings.storeName}`;
    let imageUrl = settings.ogImageUrl;

    const slug = PRODUCT_PATH.exec(path)?.[1];
    if (slug) {
      const product = await withConnectionRetry(() =>
        this.prisma.product.findFirst({
          where: { slug, active: true, category: { active: true } },
          include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 } },
        }),
      );
      if (product) {
        title = `${product.name} · ${settings.storeName}`;
        description = product.description.trim() || description;
        const cover = product.images[0];
        imageUrl = cover ? publicUrlFor(productOgKey(cover.storageKey)) : imageUrl;
      }
    }

    const nonce = randomBytes(16).toString('base64');
    const base = (process.env.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
    const html = injectHead(template, {
      title,
      description: truncate(description.replace(/\s+/g, ' '), DESCRIPTION_MAX),
      imageUrl,
      url: `${base}${path}`,
      themeCss: this.themeCss(settings.colorBackground, settings.colorPrimary),
      settingsJson: JSON.stringify(publicSettings),
      nonce,
      noindex: path === '/admin' || path.startsWith('/admin/'),
    });
    return { html, nonce };
  }

  /** Solo colores hex validados: el fondo correcto desde el primer pixel, antes de que cargue el JS. */
  private themeCss(background: string, primary: string): string {
    const vars = [
      HEX_COLOR.test(background) ? `--background:${background}` : '',
      HEX_COLOR.test(primary) ? `--primary:${primary}` : '',
    ].filter(Boolean);
    return vars.length ? `:root{${vars.join(';')}}` : '';
  }

  /** index.html del build de la web, cacheado en memoria y releído si cambia (nuevo deploy). */
  private async loadTemplate(): Promise<string> {
    const dist = process.env.WEB_DIST_PATH;
    if (!dist) throw this.unavailable('WEB_DIST_PATH no está configurado');
    const path = join(dist, 'index.html');
    try {
      const { mtimeMs } = await stat(path);
      if (this.template?.path !== path || this.template.mtimeMs !== mtimeMs) {
        this.template = { path, mtimeMs, html: await readFile(path, 'utf8') };
      }
      return this.template.html;
    } catch {
      throw this.unavailable(`No se encontró ${path}`);
    }
  }

  private unavailable(reason: string): ServiceUnavailableException {
    this.logger.error(`Open Graph no disponible: ${reason}`);
    return new ServiceUnavailableException('La página no está disponible');
  }
}
