# Fase 4 — Web pública (catálogo, producto, carrito)

> Leer primero [`00-indice.md`](00-indice.md). Spec: §10, §11 (placeholder del head). Requiere Fase 3 (API + `openapi.json`).

**Entrega:** un visitante abre el link en el teléfono, navega el catálogo con la marca del cliente,
elige variante, arma el carrito y envía el pedido por WhatsApp.

**Contexto de uso que manda en el diseño:** ~90 % del tráfico llega desde un link de WhatsApp,
en un teléfono, con datos móviles. Mobile-first real, imágenes livianas (`thumbUrl` en grillas),
y el bundle público **no** incluye nada del admin.

Rutas relativas a `catalogo-generico/catalogo-generico-web/`.

**Skill obligatoria en esta fase y la siguiente:** activar `frontend-design:frontend-design` antes de
construir pantallas. El catálogo tiene que verse como una tienda cuidada, no como UI genérica.
Como la marca la pone cada cliente, el diseño base debe ser **neutral y elegante**, y lucir bien
con cualquier `colorPrimary` (probar con al menos 3: oscuro, saturado, pastel).

---

### Task 4.1: Scaffold del repo web

**Files:** repo completo · `vite.config.ts`, `index.html`, `src/main.tsx`, `src/index.css`, `components.json`, `.env.example`, `.githooks/pre-commit`

- [ ] **Step 1: Context7** — Vite (template react-ts), Tailwind (instalación vigente con Vite), shadcn/ui (init con Vite + versión actual de Tailwind), React Router, TanStack Query. Comparar con `..\..\calculadora 3d\calc3d-web`.

- [ ] **Step 2: Generar**

```powershell
cd "C:\Users\evanan-it\Desktop\Todo\mio\catalogo-generico"
pnpm create vite catalogo-generico-web --template react-ts
cd catalogo-generico-web
git init
pnpm install
pnpm add react-router-dom @tanstack/react-query zustand sonner
pnpm add -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom openapi-typescript
```

Tailwind y shadcn: seguir **exactamente** el procedimiento que devuelva Context7 (cambió entre versiones). Componentes shadcn a agregar en esta fase: `button badge card input label sheet skeleton carousel separator alert sonner`.

Justificación de dependencias: **TanStack Query** (caché, reintentos con backoff y estados de carga/error → cumple "reintentar antes de mostrar error"); **zustand** (carrito persistente en ~1 KB, con `persist`); **sonner** (único sistema de toasts del proyecto).

- [ ] **Step 3: Proxy de desarrollo** (`vite.config.ts`) — `server.proxy['/api'] = { target: 'http://127.0.0.1:3000', changeOrigin: false }`. En dev y en prod la web llama a `/api/...` **relativo** (mismo dominio): sin CORS y la cookie del admin viaja sola. `.env.example` queda solo con `VITE_API_BASE=/api`.

- [ ] **Step 4: `index.html`** — `lang="es"`, viewport, y el placeholder que usará la Fase 6:

```html
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <!--app-head-->
  <title>Catálogo</title>
</head>
```

- [ ] **Step 5: Tipos desde el contrato** — script `"api:types": "openapi-typescript ../catalogo-generico-api/openapi.json -o src/api/schema.d.ts"`. Correrlo. `schema.d.ts` se versiona. **Regla:** los tipos de request/response salen de ahí; no se redeclaran a mano.

- [ ] **Step 6:** Copiar `.githooks/pre-commit` de la API (guard de `.env`) + `git config core.hooksPath .githooks`. Configurar Vitest (`environment: 'jsdom'`, setup con `@testing-library/jest-dom`).
- [ ] **Step 7:** `pnpm dev` abre; `pnpm test` y `pnpm build` verdes.
- [ ] **Step 8: Commit** — `chore: scaffold de la web con Tailwind, shadcn y tipos del contrato`

---

### Task 4.2: Cliente HTTP + manejo de errores

**Files:** `src/api/http.ts` + `.test.ts`, `src/api/query-client.ts`, `src/api/public.ts`

- [ ] **Step 1: Test que falla** (`http.test.ts`, con `fetch` mockeado vía `vi.stubGlobal`): (a) `200` → devuelve JSON; (b) `400` con `{ message: 'texto' }` → lanza `ApiError` con `status 400`, `message 'texto'`, `kind 'validation'`; (c) `message` como array (class-validator) → se unen con `. `; (d) `fetch` rechaza (red caída) → `ApiError` `kind 'network'`; (e) `502/503/504` → `kind 'unavailable'`; (f) `429` → `kind 'rate_limit'` con mensaje `Hiciste demasiados intentos. Esperá unos minutos.`; (g) `401` → `kind 'unauthorized'`.

- [ ] **Step 2: Implementar**

```ts
export type ApiErrorKind = 'validation' | 'unauthorized' | 'rate_limit' | 'not_found' | 'conflict' | 'unavailable' | 'network' | 'unknown';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly kind: ApiErrorKind, message: string) {
    super(message);
  }
}

const KIND_BY_STATUS: Record<number, ApiErrorKind> = {
  400: 'validation', 401: 'unauthorized', 404: 'not_found', 409: 'conflict', 429: 'rate_limit',
  502: 'unavailable', 503: 'unavailable', 504: 'unavailable',
};

const FALLBACK_MESSAGE: Partial<Record<ApiErrorKind, string>> = {
  rate_limit: 'Hiciste demasiados intentos. Esperá unos minutos.',
  unavailable: 'El servicio no está respondiendo. Estamos reintentando…',
  network: 'No hay conexión. Revisá tu internet.',
};

export async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_BASE}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: init.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'network', FALLBACK_MESSAGE.network!);
  }
  if (response.ok) return response.status === 204 ? (undefined as T) : ((await response.json()) as T);

  const kind = KIND_BY_STATUS[response.status] ?? 'unknown';
  const body: unknown = await response.json().catch(() => null);
  const raw = (body as { message?: string | string[] } | null)?.message;
  const serverMessage = Array.isArray(raw) ? raw.join('. ') : raw;
  const message = kind === 'rate_limit' || kind === 'unavailable'
    ? FALLBACK_MESSAGE[kind]!
    : serverMessage ?? 'Ocurrió un error inesperado';
  throw new ApiError(response.status, kind, message);
}
```

`query-client.ts`: `retry: (count, error) => error instanceof ApiError && ['network', 'unavailable'].includes(error.kind) && count < 3`, `retryDelay: (n) => Math.min(1000 * 2 ** n, 8000)`. Así "API caída" se **reintenta** antes de mostrar error, y un 400/404 no se reintenta.

`public.ts`: funciones tipadas con `schema.d.ts` — `getSettings`, `getBanners`, `getCategories`, `getProducts(params)`, `getProduct(slug)`, `createOrder(body)`.

- [ ] **Step 3:** PASS. **Commit** — `feat(api): cliente HTTP con errores tipados y reintentos solo ante caídas`

---

### Task 4.3: Tema por configuración

**Files:** `src/app/theme/contrast.ts` + `.test.ts`, `src/app/theme/apply-theme.ts` + `.test.ts`, `src/app/theme/ThemeProvider.tsx`, `src/app/theme/fonts.ts`

- [ ] **Step 1: Tests que fallan**

```ts
// contrast.test.ts
import { readableForeground } from './contrast';
it('fondo oscuro → texto blanco', () => expect(readableForeground('#111827')).toBe('#ffffff'));
it('fondo claro → texto casi negro', () => expect(readableForeground('#fde68a')).toBe('#0a0a0a'));
it('hex inválido → texto blanco (fallback seguro)', () => expect(readableForeground('rojo')).toBe('#ffffff'));
```

```ts
// apply-theme.test.ts — aplica sobre un elemento y verifica
it('escribe las variables de shadcn', () => {
  const el = document.createElement('div');
  applyTheme(el, { colorPrimary: '#111827', colorAccent: '#2563eb', colorBackground: '#ffffff', radius: 'md', fontFamily: 'inter' });
  expect(el.style.getPropertyValue('--primary')).toBe('#111827');
  expect(el.style.getPropertyValue('--primary-foreground')).toBe('#ffffff');
  expect(el.style.getPropertyValue('--radius')).toBe('0.5rem');
});
it('ignora colores que no son hex de 6 dígitos (defensa en profundidad)', () => { /* colorPrimary: 'red; background:url(x)' → --primary no se setea */ });
```

- [ ] **Step 2: Implementar**

```ts
// contrast.ts — luminancia relativa WCAG
const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColor = (value: string): boolean => HEX.test(value);

export function readableForeground(background: string): '#ffffff' | '#0a0a0a' {
  if (!isHexColor(background)) return '#ffffff';
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(background.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? '#0a0a0a' : '#ffffff';
}
```

`apply-theme.ts`: mapas `RADIUS = { none: '0', sm: '0.25rem', md: '0.5rem', lg: '0.75rem', full: '1rem' }` y `FONTS` (whitelist idéntica a la del DTO de la API). Setea `--primary`, `--primary-foreground`, `--accent`, `--accent-foreground`, `--background`, `--foreground`, `--ring` (= primary), `--radius`, `--font-sans`. **Verificar en Context7** los nombres de variables que usa la versión instalada de shadcn y que `index.css` las consuma con `var(--primary)` directo (no envueltas en `hsl()`), para que un hex funcione.

`ThemeProvider`: `useQuery(['settings'], getSettings, { staleTime: 5 min })`; al resolver → `applyTheme(document.documentElement, settings)`, `document.title = storeName`, favicon. Mientras carga: skeleton de página completa (no un flash de la marca por defecto). Si la Fase 6 ya inyectó `window.__STORE_SETTINGS__` en el HTML, usarlo como `initialData` (sin parpadeo). Las fuentes se cargan **solo** la elegida (`<link>` dinámico a Google Fonts según `fonts.ts`; `system` no carga nada).

- [ ] **Step 3:** PASS. **Commit** — `feat(theme): marca por configuración con contraste automático`

---

### Task 4.4: Lógica pura — variantes y dinero

**Files:** `src/features/product/variant-selection.ts` + `.test.ts`, `src/lib/money.ts` + `.test.ts`

- [ ] **Step 1: Tests que fallan** (`variant-selection.test.ts`)

```ts
const variants = [
  { id: 'a', optionValues: ['Rojo', '1 kg'], price: '25.00', available: true },
  { id: 'b', optionValues: ['Rojo', '250 g'], price: '9.00', available: false },
  { id: 'c', optionValues: ['Azul', '1 kg'], price: '25.00', available: true },
];

it('lista los valores de cada eje sin duplicados y en orden de aparición', () =>
  expect(getAxisValues(variants, 0)).toEqual(['Rojo', 'Azul']));
it('resuelve la variante cuando todos los ejes están elegidos', () =>
  expect(resolveVariant(variants, ['Azul', '1 kg'])?.id).toBe('c'));
it('devuelve undefined si falta elegir un eje', () =>
  expect(resolveVariant(variants, ['Azul', undefined])).toBeUndefined());
it('una combinación inexistente se marca como no elegible', () =>
  expect(isValueSelectable(variants, ['Azul', undefined], 1, '250 g')).toBe(false));
it('una combinación agotada se marca como no elegible', () =>
  expect(isValueSelectable(variants, ['Rojo', undefined], 1, '250 g')).toBe(false));
it('una combinación disponible es elegible', () =>
  expect(isValueSelectable(variants, ['Rojo', undefined], 1, '1 kg')).toBe(true));
it('producto simple: la única variante queda resuelta sin elegir nada', () =>
  expect(resolveVariant([{ id: 'x', optionValues: [], price: '5.00', available: true }], [])?.id).toBe('x'));
```

- [ ] **Step 2: Implementar**

```ts
export interface SelectableVariant { id: string; optionValues: string[]; price: string; available: boolean }
export type Selection = (string | undefined)[];

export const getAxisValues = (variants: SelectableVariant[], axis: number): string[] =>
  [...new Set(variants.map((variant) => variant.optionValues[axis]))];

export const resolveVariant = (variants: SelectableVariant[], selection: Selection): SelectableVariant | undefined =>
  variants.find((variant) => variant.optionValues.every((value, axis) => selection[axis] === value));

/** ¿Elegir `value` en `axis`, manteniendo lo ya elegido en los otros ejes, lleva a alguna variante disponible? */
export function isValueSelectable(variants: SelectableVariant[], selection: Selection, axis: number, value: string): boolean {
  return variants.some((variant) =>
    variant.available &&
    variant.optionValues[axis] === value &&
    variant.optionValues.every((other, otherAxis) =>
      otherAxis === axis || selection[otherAxis] === undefined || selection[otherAxis] === other));
}
```

`money.ts`: mismo `formatMoney` que la API (copiar tests y código de la Task 3.1; el locale sale de `settings`, ver nota en esa tarea).

- [ ] **Step 3:** PASS. **Commit** — `feat(product): selección de variantes por ejes`

---

### Task 4.5: Carrito

**Files:** `src/features/cart/cart-store.ts` + `.test.ts`

Estado: `items: { variantId, quantity, snapshot: { productSlug, productName, variantLabel, thumbUrl, price } }[]`. El `snapshot` es **solo para pintar**; el precio real lo decide el servidor al crear el pedido.

- [ ] **Step 1: Tests que fallan:** `add` de una variante nueva la agrega; `add` de una existente **suma** cantidad (no duplica línea — la API rechaza `variantId` repetidos); `setQuantity(id, 0)` la quita; nunca queda `quantity < 1` ni no-entera; `clear()` vacía; `totalUnits` y `subtotal` derivados correctos; al rehidratar desde `localStorage` con JSON corrupto o con forma inválida → arranca vacío, sin lanzar.
- [ ] **Step 2: Implementar** con `zustand` + `persist` (key `catalogo-cart-v1`, `version: 1`, `migrate` que descarta estados con forma inesperada).
- [ ] **Step 3:** PASS. **Commit** — `feat(cart): carrito persistente`

---

### Task 4.6: Pantallas públicas

**Files:** `src/app/router.tsx`, `src/app/PublicLayout.tsx`, `src/features/catalog/{CatalogPage,BannerCarousel,CategoryChips,ProductGrid,ProductCard,SearchBox}.tsx`, `src/features/product/{ProductPage,Gallery,VariantPicker,AttributesTable}.tsx`, `src/components/{EmptyState,ErrorState,PriceTag}.tsx`

- [ ] **Step 1:** Activar la skill `frontend-design`. Definir escala tipográfica, espaciado y grilla **antes** de escribir componentes. Tokens de Tailwind/shadcn; cero valores sueltos hardcodeados.

- [ ] **Step 2: Router** — `/` (catálogo; estado de filtros en query string: `?categoria=&q=&orden=&pagina=` → un link filtrado también se puede compartir), `/p/:slug`, `/admin/*` con `React.lazy` (placeholder hasta la Fase 5), `*` → 404 amable con botón al catálogo.

- [ ] **Step 3: Catálogo**
  - Header fijo: logo/nombre, botón de carrito con contador (`aria-label="Abrir carrito, N productos"`).
  - Carrusel de banners (shadcn `carousel`); si no hay banners, no ocupa espacio. Banner con `linkUrl` navega con el router (solo rutas internas).
  - Chips de categorías con scroll horizontal en móvil; "Todos" primero.
  - Buscador con debounce 300 ms.
  - Grilla: 2 columnas en móvil, 3 en tablet, 4–5 en desktop. `ProductCard`: `thumbUrl` con `loading="lazy"`, `width/height` fijos (sin layout shift), nombre, `PriceTag` ("desde $X" si `hasPriceRange`), badge **Agotado** y card atenuada si `!available`.
  - Paginación "Cargar más" (`useInfiniteQuery`).
  - Estados: skeletons al cargar, `EmptyState` ("No encontramos productos con ese filtro"), `ErrorState` con botón Reintentar que distingue `network`/`unavailable` de otros errores.
  - Magic UI con moderación: entrada escalonada de las cards y nada más en esta pantalla.

- [ ] **Step 4: Producto** — galería (swipe en móvil, miniaturas en desktop), nombre, precio de la variante resuelta (o "desde" si aún no eligió), `VariantPicker`: un grupo de chips por eje, implementado como `radiogroup` accesible (flechas para moverse, `aria-checked`, valores no elegibles con `aria-disabled` y tachados). Selector de cantidad. Botón "Agregar al carrito" deshabilitado hasta resolver variante disponible; al agregar → toast de sonner con acción "Ver carrito". Ficha técnica como tabla de 2 columnas. Descripción respetando saltos de línea (`whitespace-pre-line`; **nunca** `dangerouslySetInnerHTML`). Botón "Compartir" (`navigator.share` con fallback a copiar link). Slug inexistente → 404 amable.

- [ ] **Step 5: Verificación renderizada** (obligatoria, con Playwright MCP o Chrome DevTools MCP contra `pnpm dev` + API con seed): viewport 375×812 y 1280×800; consola sin errores ni warnings; probar catálogo vacío, con 1 producto, con 40; un producto simple y uno de 2 ejes con combinaciones agotadas; navegación completa por teclado con foco visible; probar 3 `colorPrimary` distintos (oscuro, saturado, pastel) y confirmar contraste AA en botones.
- [ ] **Step 6: Commit** — `feat(catalog): catálogo y detalle de producto`

---

### Task 4.7: Carrito + checkout por WhatsApp

**Files:** `src/features/cart/{CartSheet,CartLine,CheckoutForm,OrderSent}.tsx`, `src/features/cart/use-create-order.ts`, test `CheckoutForm.test.tsx`

- [ ] **Step 1: Test que falla** (`CheckoutForm.test.tsx`): con `requireCustomerData: true` muestra nombre y teléfono como obligatorios y no envía si faltan; con `false` no renderiza los campos y envía solo `items`; el body enviado contiene **únicamente** `items[{variantId, quantity}]`, `customerName`, `customerPhone` (nada de precios — verificar con `expect(Object.keys(item)).toEqual(['variantId','quantity'])`); un error `validation` de la API se muestra **en el formulario** (no solo toast).

- [ ] **Step 2: Implementar**
  - `CartSheet` (shadcn `sheet`, lateral en desktop / inferior en móvil): líneas con thumb, nombre, variante, stepper de cantidad, quitar; subtotal **estimado** con la leyenda "El total final se confirma al enviar el pedido".
  - `CheckoutForm`: validación en cliente espejo de la API (nombre solo letras 2–60; teléfono 7–15 dígitos) — es UX; la validación real es la del backend.
  - Al enviar: `createOrder` → en éxito `clear()` del carrito y pantalla `OrderSent` con el **código del pedido bien visible**, el total confirmado por el servidor y un botón grande "Abrir WhatsApp" (`<a href={whatsappUrl} target="_blank" rel="noopener noreferrer">`). **No** usar `window.open` automático tras el `await`: los navegadores móviles lo bloquean como popup; el toque del usuario sobre un `<a>` siempre funciona.
  - Errores: `validation`/`conflict` (p. ej. "No hay suficiente disponibilidad de X") → cartel **dentro del sheet**, persistente, invitando a ajustar el carrito; `rate_limit` y `unavailable` → cartel con su mensaje. El carrito **no** se vacía si falló.
  - Si un producto del carrito ya no existe/está agotado, el error del servidor lo dice; ofrecer "Quitar del carrito".

- [ ] **Step 3:** PASS + verificación renderizada del flujo completo en móvil (crear pedido real contra la API local, comprobar que aparece en `GET /api/admin/orders` y que el stock **no** bajó).
- [ ] **Step 4: Commit** — `feat(cart): checkout y envío del pedido por WhatsApp`

---

### Cierre de la Fase 4
- [ ] `pnpm test`, `pnpm lint`, `pnpm build` verdes. Revisar el tamaño del bundle público (`vite build` reporta chunks): el chunk de entrada no debe incluir código de `features/admin`.
- [ ] Lighthouse móvil sobre el catálogo con seed (Chrome DevTools MCP): Performance ≥ 85, Accessibility ≥ 95. Corregir lo que baje de ahí.
- [ ] Actualizar `CLAUDE.md` · `/code-review` del diff.
