# Fase 6 — Open Graph, deploy y plantilla

> Leer primero [`00-indice.md`](00-indice.md). Spec: §11, §13, §14. Requiere Fases 4 y 5.

**Entrega:** el link compartido por WhatsApp muestra título e imagen; el proyecto se despliega en
un VPS con PM2 detrás de Cloudflare; hay smoke e2e del flujo completo; y existe una guía probada
para levantar un cliente nuevo en menos de una hora.

---

### Task 6.1: Render de `index.html` con Open Graph — seguridad #15

**Repo:** API. **Files:** `src/og/{og.module,og.controller,og.service}.ts`, `src/og/escape-html.ts` + `.spec.ts`, `src/og/inject-head.ts` + `.spec.ts` · Test: `test/security/og-render.e2e-spec.ts`

- [ ] **Step 1: Tests unitarios que fallan**

```ts
// escape-html.spec.ts
it('escapa los 5 caracteres peligrosos', () =>
  expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;'));
```

```ts
// inject-head.spec.ts
const html = '<html><head><!--app-head--><title>Catálogo</title></head><body></body></html>';
it('reemplaza el placeholder y el <title>', () => {
  const out = injectHead(html, { title: 'Óptica Sol', description: 'Lentes', imageUrl: 'https://img.x/a.webp', url: 'https://x.com/', themeCss: ':root{--primary:#111827}', settingsJson: '{}' });
  expect(out).toContain('<meta property="og:title" content="Óptica Sol" />');
  expect(out).toContain('<title>Óptica Sol</title>');
  expect(out).not.toContain('<!--app-head-->');
});
it('escapa el título aunque venga con HTML', () => {
  const out = injectHead(html, { ...base, title: '"><script>alert(1)</script>' });
  expect(out).not.toContain('<script>alert(1)</script>');
});
it('el JSON embebido no puede cerrar el <script>', () => {
  const out = injectHead(html, { ...base, settingsJson: JSON.stringify({ storeName: '</script><script>alert(1)</script>' }) });
  expect(out).not.toContain('</script><script>alert(1)');
});
```

- [ ] **Step 2: Implementar**

```ts
// escape-html.ts
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ENTITIES[char]);
/** Para incrustar JSON dentro de <script>: neutraliza `</script>` y separadores de línea JS. */
export const escapeJsonForScript = (json: string): string =>
  json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
```

`inject-head.ts`: arma `og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `twitter:card=summary_large_image`, `<meta name="description">`, `<style>${themeCss}</style>` y `<script>window.__STORE_SETTINGS__=${escapeJsonForScript(settingsJson)}</script>`; todo valor de atributo pasa por `escapeHtml`. `themeCss` se construye **solo** con valores que pasen `^#[0-9a-fA-F]{6}$` y los mapas whitelist de radio/fuente (nunca se interpola un string libre dentro de `<style>`).

- [ ] **Step 3: Servicio + controller**
  - `GET /api/og/render?path=/p/mi-slug` `@Public()` (sumar a la allowlist). Lee `WEB_DIST_PATH/index.html` con caché en memoria invalidada por `mtime`. Si `WEB_DIST_PATH` no está configurado o el archivo no existe → `503` (nginx cae al estático).
  - `path`: validar con `^\/[a-zA-Z0-9\-/_]*$`, máx. 200 chars; **no** se usa para leer archivos (solo para decidir qué metadatos poner) → sin path traversal posible. Test: `path=/../../etc/passwd` → 400.
  - `/p/:slug` con producto activo → título `Producto · Tienda`, descripción recortada a 160, imagen = primera imagen. Slug inexistente/inactivo → metadatos de la tienda y **status 200** (la SPA muestra su 404).
  - Respuesta `Content-Type: text/html`, `Cache-Control: public, max-age=60`.
  - CSP de `helmet`: este HTML lleva `<script>` y `<style>` inline → servirlo con una CSP propia que use **nonce** por respuesta para ese script/style, o excluir esta ruta del CSP global de helmet y definirla en nginx. Decidir con Context7 (helmet) y dejarlo testeado: la página debe cargar sin violaciones de CSP en consola.

- [ ] **Step 4: Test de seguridad e2e** (`og-render.e2e-spec.ts`): crear producto con nombre `<script>alert(1)</script>` y tienda con `storeName` `"><img src=x onerror=alert(1)>`; pedir `/api/og/render?path=/p/<slug>` y afirmar que el HTML no contiene `<script>alert(1)</script>` ni `onerror=alert` sin escapar; `path` con traversal → 400. Agregar a `security-tests.txt`.
- [ ] **Step 5:** En la web, `ThemeProvider` ya lee `window.__STORE_SETTINGS__` (Task 4.3); declarar el tipo global en `src/vite-env.d.ts`.
- [ ] **Step 6: Commit** — `feat(og): index.html con Open Graph y tema inyectados de forma segura`

---

### Task 6.2: Artefactos de deploy

**Repo API — Files:** `ecosystem.config.js`, `deploy/nginx.conf.example`, `deploy/DEPLOY.md`

- [ ] **Step 1: `ecosystem.config.js`**

```js
module.exports = {
  apps: [{
    name: 'catalogo-api',            // por cliente: catalogo-<cliente>-api
    script: 'dist/main.js',
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '400M',
    env: { NODE_ENV: 'production' },  // el resto sale del .env del servidor, nunca de acá
    time: true,
  }],
};
```

`instances: 1` a propósito: el rate limiter y la caché de settings son en memoria. Si algún cliente necesita cluster → mover el throttler a Redis primero (documentarlo como límite conocido).

- [ ] **Step 2: `deploy/nginx.conf.example`** — con estos comportamientos (escribir el archivo completo y comentado):
  - `listen 443 ssl` con certificado de origen de Cloudflare; `server_name` placeholder.
  - `real_ip_header CF-Connecting-IP` + `set_real_ip_from` para cada rango de Cloudflare (referenciar `https://www.cloudflare.com/ips/`; dejar comentado cómo regenerarlos).
  - `location /api/` → `proxy_pass http://127.0.0.1:3000`; pasar `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, `CF-Connecting-IP`; `client_max_body_size 10m` (subida de imágenes de 8 MB).
  - `location /assets/` → estáticos de `dist/assets` con `expires 1y; add_header Cache-Control "public, immutable"`.
  - `location /` → `proxy_pass http://127.0.0.1:3000/api/og/render?path=$uri` con `proxy_intercept_errors on; error_page 502 503 504 = @spa;` y `location @spa { root <dist>; try_files /index.html =404; }` → **si la API está caída el catálogo igual abre** (sin vista previa, y la SPA muestra su estado "reintentando").
  - Archivos con extensión que no sean assets (`favicon`, `robots.txt`) → `try_files` directo.
  - `robots.txt`: `Disallow: /admin`.

- [ ] **Step 3: `deploy/DEPLOY.md`** — pasos exactos para el VPS: requisitos (Node ≥ 20, pnpm, PM2, Postgres, nginx); crear BD y usuario con permisos mínimos; clonar ambos repos; `.env` en el servidor (con `COOKIE_SECURE=true`, `NODE_ENV=production`, `WEB_DIST_PATH` absoluto, `PUBLIC_BASE_URL`); `pnpm install --frozen-lockfile && pnpm build && pnpm prisma migrate deploy && pnpm seed`; build de la web; `pm2 start ecosystem.config.js && pm2 save`; nginx + reload. **Endurecimiento del origen:** `ufw allow OpenSSH` **primero**, luego permitir 443 solo desde los rangos de Cloudflare, `ss -tlnp` para verificar que Node y Postgres escuchan solo en `127.0.0.1`. Backups: `pg_dump` diario por cron (R2 ya guarda las imágenes). Rutina de actualización: `git pull && pnpm install --frozen-lockfile && pnpm build && pnpm prisma migrate deploy && pm2 reload catalogo-api`. Diagnóstico "se cae y se recupera": `pm2 logs`, `pm2 describe` (reinicios, memoria), `journalctl -u postgresql`.
- [ ] **Step 4: Commit** — `chore(deploy): PM2, nginx y guía de despliegue`

---

### Task 6.3: Smoke e2e del flujo completo (Playwright)

**Repo web — Files:** `playwright.config.ts`, `e2e/flujo-pedido.spec.ts`, `e2e/global-setup.ts`

- [ ] **Step 1:** `pnpm add -D @playwright/test` + `pnpm exec playwright install chromium`. `global-setup` resetea la BD de test de la API y corre el seed con preset. Proyectos: `mobile` (Pixel 7) y `desktop`.
- [ ] **Step 2: El test** — un solo flujo, el que paga las cuentas:
  1. Abrir `/` → se ven productos del seed.
  2. Entrar a un producto de 2 ejes → elegir Color y Peso → Agregar al carrito.
  3. Abrir carrito → completar nombre y teléfono → Enviar pedido → aparece el **código** y el link "Abrir WhatsApp" con `href` que empieza con `https://wa.me/` y contiene el código.
  4. Login en `/admin` → Pedidos → el pedido está en Pendientes → Confirmar.
  5. Productos → el stock de esa variante bajó exactamente en la cantidad pedida.
  6. Cancelar el pedido → el stock volvió.
  - En cada paso: `page.on('console')` sin errores.
- [ ] **Step 3:** Verde en ambos proyectos. Script `"e2e": "playwright test"`. **Commit** — `test(e2e): smoke del flujo de pedido completo`

---

### Task 6.4: Presets de demo y guía de cliente nuevo

**Files:** API `prisma/presets/{lentes,filamentos}.json`, `prisma/seed.ts` (modificar) · Paraguas `docs/NUEVO-CLIENTE.md`, `CLAUDE.md`

- [ ] **Step 1: Presets** — `pnpm seed -- --preset=lentes|filamentos` (sin flag: solo admin + settings). Cada preset: `settings` (nombre, colores, moneda), 3–4 categorías, 8–10 productos con variantes y ficha técnica. Imágenes: placeholders generados localmente con `sharp` (rectángulo de color + texto) y subidos por el `StorageService` — **no** descargar fotos de internet (derechos + dependencia externa).
  - **lentes:** categorías *De sol, Oftálmicos, Deportivos, Accesorios*; eje `Color` (p. ej. Negro/Carey/Dorado); ficha: Material del marco, Forma, Protección UV, Género, Ancho del puente.
  - **filamentos:** categorías *PLA, PETG, ABS/ASA, Flexibles, Resinas*; ejes `Color` × `Peso` (1 kg / 250 g, con precio propio por peso); ficha: Diámetro, Temp. de extrusor, Temp. de cama, Tolerancia, Marca.
  - El seed con preset **se niega a correr** si ya hay productos en la BD (protege a un cliente real de que le pisen datos).
  - Esto prueba la regla de oro: dos rubros distintos, **cero** cambios de código.

- [ ] **Step 2: `docs/NUEVO-CLIENTE.md`** — checklist ejecutable (spec §14), con comandos PowerShell/bash reales:
  1. Crear 2 repos privados del cliente; clonar la plantilla ahí; `git remote add upstream <plantilla>`.
  2. Postgres: BD + usuario. R2: bucket + dominio público + token con permiso **solo** sobre ese bucket.
  3. DNS en Cloudflare (proxy naranja), SSL "Full (strict)".
  4. `.env` desde `.env.example` — **`JWT_SECRET` nuevo por cliente** (`openssl rand -base64 48`); nunca reutilizar entre clientes.
  5. Deploy según `deploy/DEPLOY.md`.
  6. Primer login → Configuración: logo, colores, WhatsApp, moneda, zona horaria → categorías → productos → **probar un pedido real de punta a punta** y ver la vista previa pegando el link en un chat de WhatsApp.
  7. Traer mejoras de la base: `git fetch upstream; git merge upstream/main`. **Regla para que esto no duela:** las personalizaciones de código de un cliente van en archivos nuevos o puntos de extensión, no editando archivos de la base.
  8. Sección "Qué NO tocar por cliente" y "Dónde sí personalizar".
  9. Tabla de costos recurrentes por cliente (VPS compartido o dedicado, dominio, R2 en capa gratuita) — para que el dueño cotice con números.

- [ ] **Step 3: `CLAUDE.md` final** de la carpeta paraguas: qué es, estructura, comandos de ambos repos, regla de oro, lista de rutas públicas y dónde está su test, riesgos aceptados, límites conocidos (1 instancia PM2, 1 nivel de categorías, 2 ejes de variante), y el orden de trabajo en features nuevas (test de seguridad primero si toca `orders`/`auth`/`images`/DTOs públicos).
- [ ] **Step 4: Commit** — `docs: presets de demo y guía de cliente nuevo`

---

### Task 6.5: Ensayo general

- [ ] **Step 1:** Simular un cliente nuevo de cero en local siguiendo **solo** `NUEVO-CLIENTE.md` (BD nueva, preset `filamentos`). Cada paso que falte o confunda → corregir la guía. Repetir con `lentes`.
- [ ] **Step 2:** Checklist de producción (spec §13) punto por punto contra el código: retry solo de conexión y nunca en transacciones · IP real en throttler y en `clientIp` · bind a `127.0.0.1` · `/health` · la web reintenta ante `unavailable` y no muestra "mantenimiento" falso · logs sin secretos ni teléfonos completos.
- [ ] **Step 3:** Suite de seguridad completa (15 casos de la spec §12) en verde · `/security-review` final sobre ambos repos · `/code-review` final.
- [ ] **Step 4:** Deploy real de la primera tienda (lo dispara el usuario; requiere sus credenciales de VPS/Cloudflare — Claude no las ingresa). Validar la vista previa del link en WhatsApp real.
- [ ] **Step 5:** Marcar la plantilla con tag `v1.0.0` (si el usuario lo autoriza). A partir de acá, cada cliente se clona desde un tag, no desde `main` a ciegas.
