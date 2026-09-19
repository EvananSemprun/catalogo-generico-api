import { escapeHtml, escapeJsonForScript, injectHead, productOgKey, type HeadMeta } from './og-html.js';

const HTML =
  '<!doctype html><html lang="es"><head><meta charset="UTF-8" /><!--app-head--><title>Catálogo</title></head><body><div id="root"></div></body></html>';

const meta: HeadMeta = {
  title: 'Óptica Sol',
  description: 'Lentes de sol y recetados',
  imageUrl: 'https://img.ejemplo.com/og/abc.jpg',
  url: 'https://opticasol.com/',
  themeCss: ':root{--background:#faf8f5}',
  settingsJson: '{"storeName":"Óptica Sol"}',
  nonce: 'abc123',
  noindex: false,
};

describe('escapeHtml', () => {
  it('escapa los 5 caracteres peligrosos', () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe(
      '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;',
    );
  });
});

describe('escapeJsonForScript', () => {
  it('neutraliza </script> y los separadores de línea de JS', () => {
    const out = escapeJsonForScript(JSON.stringify({ a: '</script><script>alert(1)</script>' + String.fromCharCode(0x2028) }));
    expect(out).not.toContain('</script>');
    expect(out).not.toContain(String.fromCharCode(0x2028));
    expect(JSON.parse(out)).toEqual({ a: '</script><script>alert(1)</script>' + String.fromCharCode(0x2028) });
  });
});

describe('injectHead', () => {
  it('reemplaza el marcador y el <title>, con las etiquetas Open Graph', () => {
    const out = injectHead(HTML, meta);
    expect(out).not.toContain('<!--app-head-->');
    expect(out).toContain('<title>Óptica Sol</title>');
    expect(out).toContain('<meta property="og:title" content="Óptica Sol" />');
    expect(out).toContain('<meta property="og:image" content="https://img.ejemplo.com/og/abc.jpg" />');
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(out).toContain('<meta name="description" content="Lentes de sol y recetados" />');
    expect(out.match(/<title>/g)).toHaveLength(1);
  });

  it('el script y el style llevan el nonce de la respuesta (CSP)', () => {
    const out = injectHead(HTML, meta);
    expect(out).toContain('<script nonce="abc123">window.__STORE_SETTINGS__=');
    expect(out).toContain('<style nonce="abc123">');
  });

  it('escapa el título aunque traiga HTML', () => {
    const out = injectHead(HTML, { ...meta, title: '"><script>alert(1)</script>' });
    expect(out).not.toContain('<script>alert(1)</script>');
    expect(out).toContain('&quot;&gt;&lt;script&gt;');
  });

  it('el JSON embebido no puede cerrar el <script>', () => {
    const out = injectHead(HTML, { ...meta, settingsJson: JSON.stringify({ storeName: '</script><script>alert(1)</script>' }) });
    expect(out).not.toContain('</script><script>alert(1)');
  });

  it('sin imagen no emite og:image; con noindex agrega robots', () => {
    const out = injectHead(HTML, { ...meta, imageUrl: null, noindex: true });
    expect(out).not.toContain('og:image');
    expect(out).toContain('<meta name="robots" content="noindex" />');
  });
});

describe('productOgKey', () => {
  it('deriva la key del JPEG para compartir desde la de la imagen', () => {
    expect(productOgKey('products/1b2c-3d.webp')).toBe('products/1b2c-3d-og.jpg');
  });
});
