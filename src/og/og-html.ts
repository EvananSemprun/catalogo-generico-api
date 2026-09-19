/**
 * Armado del <head> del index.html con Open Graph (la vista previa del link en WhatsApp).
 * TODO valor que viene de la BD (nombre de tienda/producto, descripción) se escapa: aunque lo
 * cargue el admin, una sesión robada no debe poder inyectar HTML en la página pública.
 */

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);

/** JSON dentro de <script>: sin "</script>", "<!--" ni separadores de línea que rompan el JS. */
// Por código de carácter y no literal: U+2028/U+2029 son fin de línea y rompen un regex literal.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
export const escapeJsonForScript = (json: string): string =>
  json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replaceAll(LINE_SEPARATOR, '\\u2028')
    .replaceAll(PARAGRAPH_SEPARATOR, '\\u2029');

export interface HeadMeta {
  title: string;
  description: string;
  /** Absoluta. JPEG: WhatsApp no siempre muestra WebP en la vista previa. */
  imageUrl: string | null;
  url: string;
  /** CSS ya validado (solo hex y listas cerradas). */
  themeCss: string;
  settingsJson: string;
  /** Nonce de CSP de esta respuesta: habilita SOLO este script y este style inline. */
  nonce: string;
  noindex: boolean;
}

export function injectHead(html: string, meta: HeadMeta): string {
  const attr = escapeHtml;
  const tags = [
    `<meta name="description" content="${attr(meta.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${attr(meta.title)}" />`,
    `<meta property="og:description" content="${attr(meta.description)}" />`,
    `<meta property="og:url" content="${attr(meta.url)}" />`,
    meta.imageUrl ? `<meta property="og:image" content="${attr(meta.imageUrl)}" />` : '',
    meta.imageUrl ? `<meta name="twitter:card" content="summary_large_image" />` : '',
    meta.noindex ? `<meta name="robots" content="noindex" />` : '',
    `<style nonce="${attr(meta.nonce)}">${meta.themeCss}</style>`,
    `<script nonce="${attr(meta.nonce)}">window.__STORE_SETTINGS__=${escapeJsonForScript(meta.settingsJson)}</script>`,
  ].filter(Boolean);

  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`)
    .replace('<!--app-head-->', tags.join('\n    '));
}

/** Key del JPEG para compartir de una imagen de producto: products/x.webp → products/x-og.jpg */
export const productOgKey = (storageKey: string): string => storageKey.replace(/\.webp$/, '-og.jpg');
