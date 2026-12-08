# Catálogo Genérico — Spec de diseño

**Fecha:** 2026-09-18
**Estado:** aprobado en conversación, pendiente de revisión escrita
**Planificado con:** Fable 5.1 · **Se implementa con:** Opus

## 1. Qué es

Plantilla de catálogo web administrable. El dueño de un negocio carga productos, imágenes,
precios y stock desde un admin; comparte **un link** y quien lo abre ve el catálogo, arma un
carrito y envía el pedido por WhatsApp. El admin confirma pedidos (ahí se descuenta stock) y
ve estadísticas de venta.

No es un e-commerce: **no hay pagos online, ni cuentas de visitante, ni envíos**.

**Modelo de negocio:** plantilla que se clona por cliente. Cada cliente tiene su deploy, su
base de datos y su bucket de imágenes, aislados. Primeros clientes previstos: una tienda de
**lentes** y una de **filamentos de impresión 3D**.

### Regla de oro de la plantilla

> Todo lo que varía entre clientes vive en **configuración** (tabla `StoreSettings`, `.env`,
> datos), nunca en código. Un clon recién hecho debe funcionar para un rubro nuevo con
> **cero cambios de código**.

Si un cliente necesita algo a medida, se hace en su clon, pero la base no se contamina con
lógica de un rubro específico (nada de `if (rubro === 'lentes')`).

## 2. Decisiones tomadas

| Tema | Decisión | Razón |
|---|---|---|
| Origen del dato de venta | Pedido registrado en BD + apertura de WhatsApp | Estadísticas reales sin pasarela de pago |
| Multi-cliente | Plantilla clonada + todo en config | Aislamiento total por cliente; clones pueden traer mejoras de la base |
| Repos | **Separados**: `catalogo-generico-api` y `catalogo-generico-web` | Decisión del dueño; mismo patrón que `calc3d` |
| Contrato API↔Web | OpenAPI (`@nestjs/swagger`) → tipos generados en web con `openapi-typescript` | Evita un paquete `shared` duplicado/sincronizado a mano entre repos |
| Hosting | VPS + PM2 + nginx detrás de Cloudflare | Igual que los otros proyectos |
| Imágenes | Cloudflare R2 (API S3), subida a través de la API | Sobreviven a migraciones del VPS; sin egreso; validación en servidor |
| Variantes | Sí, con stock propio y precio opcional | Filamentos = color × peso; lentes = color de marco |
| Categorías | 100% administrables, sin categorías fijas | Rubros distintos por cliente |
| Ficha técnica | Pares clave-valor libres por producto | Cada rubro describe lo suyo sin tocar schema |
| Admin | Un solo rol con acceso total | Negocios chicos; sin sistema de permisos |
| Datos del visitante | Nombre + teléfono por defecto; **setting** para permitir pedido anónimo | Pedido del dueño |
| Stock público | Solo Disponible / Agotado | No exponer inventario |
| Descuento de stock | Al **confirmar** el admin, no al crear el pedido | El endpoint de pedido es público: si reservara stock, cualquiera lo vacía con pedidos falsos |
| Moneda | Una sola moneda de cobro por tienda, configurable (código, símbolo, decimales). Desde v1.1: segunda moneda **solo de presentación** (nombre + tasa manual) | Tiendas que cobran en una moneda y sus clientes piensan en otra (ej. VES/USD) |
| UI | Tailwind + shadcn/ui; Magic UI con moderación | Convención global; shadcn usa variables CSS → theming por config |

## 3. Estructura de carpetas

```
catalogo-generico/                  ← carpeta paraguas (NO es repo)
├── CLAUDE.md                       ← contexto del proyecto para Claude
├── catalogo-generico-api/          ← repo git independiente (NestJS + Prisma)
│   └── docs/                       ← acá vive esta documentación: viaja con cada clon
│       ├── specs/                  ← este documento
│       ├── plans/                  ← plan de implementación
│       └── NUEVO-CLIENTE.md        ← checklist para clonar a un cliente nuevo
└── catalogo-generico-web/          ← repo git independiente (React + Vite)
```

### API (`catalogo-generico-api`)

```
src/
├── main.ts                 ← trust proxy, cookies, ValidationPipe global (whitelist + forbidNonWhitelisted)
├── app.module.ts
├── common/                 ← guards, decoradores, filtros, IP real, retry de Prisma
├── prisma/                 ← PrismaService con reintento de errores de conexión
├── auth/                   ← login, logout, me, JwtCookieGuard
├── settings/               ← StoreSettings (GET público parcial, PUT admin)
├── categories/
├── products/               ← productos + variantes + ficha técnica
├── images/                 ← validación + sharp + StorageService (R2)
├── banners/
├── orders/                 ← creación pública, gestión admin, confirmación transaccional
├── stock/                  ← ajustes manuales + StockMovement
├── stats/
├── og/                     ← index.html con Open Graph inyectado
└── health/
prisma/
├── schema.prisma
├── seed.ts                 ← crea admin + settings; acepta preset
└── presets/                ← lentes.json, filamentos.json (datos de demo)
test/security/              ← suite anti-exploit (lista en .githooks/security-tests.txt)
```

### Web (`catalogo-generico-web`)

```
src/
├── main.tsx
├── app/                    ← router, providers, ThemeProvider (settings → CSS vars)
├── api/                    ← cliente fetch + tipos generados (schema.d.ts)
├── components/ui/          ← shadcn
├── features/
│   ├── catalog/            ← home, grilla, filtros, banner
│   ├── product/            ← detalle, selector de variantes por ejes
│   ├── cart/               ← store (localStorage), drawer, checkout → WhatsApp
│   └── admin/              ← lazy: login, productos, categorías, banners, pedidos, stock, stats, settings
└── lib/                    ← formato de dinero, utils
```

`/admin/*` se carga con `React.lazy`: el visitante del catálogo nunca descarga el código del admin.

## 4. Modelo de datos (Prisma)

Dinero: `Decimal(12,2)`. IDs: `cuid`. Todas las tablas con `createdAt`/`updatedAt`.

**AdminUser** — `email` (único), `passwordHash` (argon2), `name`, `active`.

**StoreSettings** — fila única (`id = 1`):
- Identidad: `storeName`, `description`, `logoUrl`, `faviconUrl`, `ogImageUrl`
- Tema: `colorPrimary`, `colorAccent`, `colorBackground`, `fontFamily`, `radius`
- Contacto: `whatsappNumber` (E.164), `whatsappMessageTemplate`, `instagramUrl?`, `address?`
- Moneda y región: `currencyCode`, `currencySymbol`, `currencyDecimals` (0 o 2), `locale` (BCP 47, separadores de miles/decimales), `timezone` (IANA; las estadísticas agrupan por día en esta zona)
- Pedidos: `requireCustomerData` (default `true`), `maxItemsPerOrder` (default 30), `maxQtyPerItem` (default 50), `lowStockThreshold` (default 3)
- Segunda moneda (v1.1, solo presentación): `secondaryCurrencyName?`, `secondaryCurrencyRate?` (`Decimal(18,6)`), `secondaryCurrencyDecimals` (0 o 2), `secondaryRateUpdatedAt?` (lo fija el servidor al cambiar la tasa; nunca viene del cliente). Encendida = nombre y tasa cargados.
- Adicionales (v1.1): `addonsLabel` (default `"Adicionales"`; cómo los ve el cliente: "Filtros", "Extras"...)

**Category** — `name`, `slug` (único), `description?`, `imageUrl?`, `sortOrder`, `active`.
Un solo nivel (sin subcategorías: YAGNI; `parentId` se agrega en un clon si hace falta).
No se puede borrar una categoría con productos: se desactiva o se reasignan.

**Product** — `name`, `slug` (único), `description`, `basePrice`, `categoryId`, `active`,
`featured`, `sortOrder`, `optionNames: String[]` (0 a 2 ejes, ej. `["Color","Peso"]`),
`attributes: Json` (ficha técnica: `[{ "label": "Material", "value": "PLA" }]`, máx. 20 pares).

**ProductImage** — `productId`, `url`, `thumbUrl`, `storageKey`, `thumbStorageKey`, `sortOrder`, `alt?`.

**ProductVariant** — `productId`, `optionValues: String[]` (misma longitud que `optionNames`),
`sku?`, `priceOverride?`, `cost?` (v1.1, solo admin: nunca sale por la API pública), `stock` (int ≥ 0), `active`.
- **Todo producto tiene ≥ 1 variante.** Producto simple = una variante con `optionValues: []`.
  El stock vive SIEMPRE en la variante → una sola lógica para stock, carrito y estadísticas.
- Precio efectivo = `priceOverride ?? product.basePrice`.
- `optionKey`: string derivado de `optionValues` (normalizado y unido); único por (`productId`, `optionKey`).
- Las variantes **no se borran**: se desactivan (`active = false`). Re-agregar la misma combinación la reactiva. Igual los productos con pedidos: se archivan, no se borran.
- El stock de una variante existente **solo** cambia por `/admin/stock/adjust` o por pedidos; el editor de producto solo fija stock inicial al crear la variante.
- Constraint en BD: `CHECK (stock >= 0)` (migración SQL manual).

**Banner** — `imageUrl`, `storageKey`, `linkUrl?`, `title?`, `sortOrder`, `active`.

**Order** — `code` (corto, legible, único, ej. `A7K-2M9`), `status`
(`PENDING | CONFIRMED | CANCELLED`), `customerName?`, `customerPhone?`, `total`,
`confirmedAt?`, `cancelledAt?`, `clientIp` (para rate limit/abuso; no se muestra).
Desde v1.1, copia de la segunda moneda al crearse: `secondaryCurrencyName?`, `secondaryRate?`,
`secondaryTotal?` (`Decimal(24,2)`): un pedido viejo no cambia si después cambia la tasa.

**OrderItem** — `orderId`, `variantId` (nullable on delete: set null), y **snapshots**:
`productId`, `productName`, `categoryName`, `variantLabel`, `unitPrice`, `quantity`, `lineTotal`,
y desde v1.1 `unitCost?` (copia del costo de la variante al crear el pedido; null si no tenía).
Los snapshots hacen que las estadísticas históricas no cambien al editar o borrar productos.

**Addon** (v1.1) — `name`, `price` (`Decimal(12,2)`, `CHECK price >= 0`), `active`, `sortOrder`.
Opción con precio que se suma a una variante; sin stock propio. Con pedidos no se borra: se desactiva.

**ProductAddon** — (`productId`, `addonId`) clave compuesta; borrado en cascada. Qué adicionales ofrece cada producto.

**OrderItemAddon** — `orderItemId`, `addonId?` (set null), snapshots `name` y `price`. El precio
del adicional ya está sumado en el `unitPrice` de la línea.

**StockMovement** — `variantId`, `delta`, `reason`
(`ORDER_CONFIRMED | ORDER_REVERTED | MANUAL_ADJUST | INITIAL`), `orderId?`, `adminUserId?`, `note?`.
Ledger de auditoría: todo cambio de stock pasa por acá.

## 5. API

Prefijo `/api`. `JwtCookieGuard` es **global** (`APP_GUARD`): todo endpoint nace protegido y
solo se abre con el decorador `@Public()`. Un test de seguridad compara las rutas `@Public()`
contra una lista explícita: abrir una ruta nueva obliga a tocar ese test a conciencia.

### Público (sin auth)
| Método | Ruta | Notas |
|---|---|---|
| GET | `/api/public/settings` | Solo campos públicos (nunca límites internos ni datos de admin) |
| GET | `/api/public/banners` | Activos, ordenados |
| GET | `/api/public/categories` | Activas con ≥ 1 producto activo |
| GET | `/api/public/products` | Paginado; filtros `category`, `q`, `sort`; devuelve `available: boolean`, **nunca `stock`** |
| GET | `/api/public/products/:slug` | Variantes con `available: boolean` y precio efectivo, sin `stock`; `addons` (activos y asignados, en orden: `{ id, name, price }`) |
| POST | `/api/public/orders` | Ver §6. Rate limit por IP real |
| GET | `/api/health` | Incluye ping a BD |

### Admin
`POST /api/auth/login` (rate limit), `POST /api/auth/logout`, `GET /api/auth/me`;
CRUD de `categories`, `products` (con variantes anidadas y `addonIds`), `banners`, `addons`
(`GET|POST /api/admin/addons`, `PATCH /reorder`, `PATCH|DELETE /:id`; borrar con pedidos → 409);
`POST /api/admin/images` (multipart), `DELETE /api/admin/images/:id`;
`GET /api/admin/orders` (filtros estado/fecha/búsqueda), `GET /:id`,
`POST /:id/confirm`, `POST /:id/cancel`;
`POST /api/admin/stock/adjust`, `GET /api/admin/stock/movements`;
`GET /api/admin/stats/*`; `GET|PUT /api/admin/settings`; CRUD `admin/users`.

## 6. Flujo del pedido

1. **Carrito** en el navegador (`localStorage`): `[{ variantId, addonIds, quantity }]`. Una
   **línea** es variante + conjunto de adicionales (v1.1).
2. **Checkout:** `POST /api/public/orders` con `{ items, customerName?, customerPhone? }`; cada
   ítem `{ variantId, quantity, addonIds? }` (máx. 10 adicionales, sin repetidos; solo ids).
   El DTO **no tiene** `price`, `total`, `status` ni texto libre. `forbidNonWhitelisted` rechaza extras.
3. **Backend:**
   - Si `requireCustomerData`, exige nombre y teléfono válidos (validación en servidor).
   - `maxItemsPerOrder` cuenta líneas. Rechaza dos líneas con la misma variante y el mismo
     conjunto de adicionales. `maxQtyPerItem` y el stock se validan con la **suma por variante**
     (si no, se saltaría el tope partiendo la cantidad en varias líneas).
   - Carga variantes; rechaza inactivas, de productos inactivos, o con suma `> stock`.
   - Adicional inexistente, inactivo o no asignado al producto → el mismo 400 (no revela cuál existe).
   - Calcula precios y total del lado del servidor (precio unitario = variante + adicionales);
     guarda snapshots, también de cada adicional. Si la segunda moneda está encendida, guarda la
     tasa y el total convertido (`Prisma.Decimal`, half-up, **un solo redondeo** sobre el total).
   - Crea `Order` en `PENDING`. **No toca stock.**
   - Arma el mensaje de WhatsApp desde `whatsappMessageTemplate` (código, ítems, total) y
     devuelve `{ code, total, whatsappUrl }` (`https://wa.me/<numero>?text=...`) y, con la segunda
     moneda encendida, `secondaryTotal` ya formateado (el mismo texto del mensaje).
4. **Front** vacía el carrito, muestra el código y abre `whatsappUrl`.
5. **Admin confirma:** una transacción que por cada ítem ejecuta
   `UPDATE ProductVariant SET stock = stock - :qty WHERE id = :id AND stock >= :qty`.
   Si alguna fila no se actualiza → rollback y error claro ("sin stock suficiente de X").
   Cambio de estado con guarda: `UPDATE Order SET status='CONFIRMED' WHERE id=:id AND status='PENDING'`
   → confirmar dos veces **no** descuenta dos veces. Registra `StockMovement`. Las líneas se
   agrupan por variante: un descuento y un movimiento por variante.
6. **Cancelar:** `PENDING → CANCELLED` sin tocar stock; `CONFIRMED → CANCELLED` devuelve
   stock (`ORDER_REVERTED`), también con guarda de estado.

## 7. Imágenes

`POST /api/admin/images` (multipart, un archivo):
1. Límite de tamaño (8 MB) y verificación de **magic bytes** (no confiar en `Content-Type` ni en la extensión). Solo JPEG/PNG/WebP.
2. `sharp`: rotar según EXIF, **re-encodear** a WebP en 2 tamaños (1200 px y 400 px). Re-encodear elimina EXIF y neutraliza payloads embebidos.
3. Subir a R2 con `@aws-sdk/client-s3`; key generada en servidor (`products/<cuid>.webp`), nunca el nombre del archivo del usuario.
4. URL pública vía dominio propio de R2 (`R2_PUBLIC_URL`).

`StorageService` es una interfaz (`put`, `delete`); `R2StorageService` la implementa. En tests
se usa una implementación en memoria.

**Dependencias nuevas justificadas:** `@aws-sdk/client-s3` (R2), `sharp` (procesado),
`argon2` (hash), `@nestjs/throttler` (rate limit), `@nestjs/swagger` (contrato),
`openapi-typescript` (web, dev).

## 8. Auth

- Login con email + password; `argon2id`. JWT en cookie `httpOnly`, `secure`, `sameSite=lax`, 7 días.
- Web y API bajo el **mismo dominio** (nginx enruta `/api` a Nest) → sin CORS abierto y `sameSite` alcanza como defensa CSRF básica.
- Rate limit en login: 5 intentos / 15 min por IP real. Mensaje de error genérico (no revela si el email existe).
- **No existe registro público.** El primer admin lo crea el seed; los siguientes, otro admin.
- Un admin no puede desactivarse a sí mismo ni borrar al último admin activo.

## 9. Estadísticas

Queries SQL sobre pedidos `CONFIRMED` (por `confirmedAt`), sin tablas de agregados:
- KPIs del período (hoy / 7 d / 30 d / rango): ingresos, nº pedidos, ticket promedio, unidades.
- Serie temporal de ingresos y pedidos por día.
- Top productos y top variantes (unidades e ingresos) — usando snapshots de `OrderItem`.
- Ventas por categoría.
- Embudo: creados vs confirmados vs cancelados (% de confirmación).
- Stock bajo: variantes activas con `stock <= lowStockThreshold`.
- Clientes recurrentes por teléfono (solo si hay datos de cliente).
- (v1.1) Ganancia del período (`/admin/stats/profit`): ingresos − `unitCost × quantity` de las
  líneas confirmadas CON costo; las unidades sin costo se informan aparte. El precio de los
  adicionales entra en los ingresos y no tiene costo.
- (v1.1) Inventario a costo (`/admin/stats/inventory`, sin rango): `stock × cost` de las variantes
  activas (publicadas o no); las unidades sin costo se informan aparte. El panel solo aparece si la
  tienda cargó algún costo.

Fuera de alcance: analítica de visitas/vistas de producto.

## 10. Frontend

**Público**
- Home: header con logo, carrusel de banners, chips de categorías, buscador, grilla de productos (imagen, nombre, "desde $X" si las variantes difieren de precio, badge Agotado).
- Producto (`/p/:slug`): galería, selector de variantes **por ejes** (chips de Color, chips de Peso; combinaciones agotadas/inexistentes deshabilitadas), adicionales (checkboxes nativos con estilo de chip bajo el rótulo `addonsLabel`; el precio mostrado los suma), ficha técnica, agregar al carrito.
- Segunda moneda: debajo de cada precio, más chica; en el carrito y el comprobante se convierte una vez sobre el total. Apagada, el DOM es el de la v1.0.
- Carrito: drawer; checkout con nombre/teléfono (u oculto si `requireCustomerData = false`); botón "Enviar pedido por WhatsApp".
- Mobile-first: el 90 % del tráfico llega desde un link de WhatsApp en el teléfono.

**Admin**
- Dashboard (stats; aviso si la tasa de la segunda moneda tiene más de 3 días), Productos (tabla + editor con variantes, imágenes con drag para ordenar, ficha técnica, adicionales asignados), Categorías, Adicionales, Banners, Pedidos (lista + detalle + confirmar/cancelar), Stock (ajuste + movimientos), Configuración (identidad, tema con preview, WhatsApp, moneda, pedidos), Usuarios.
- Toasts: **sonner** únicamente (`<Toaster />` montado una vez en el root).
- Errores de confirmación de pedido (sin stock) se muestran **en pantalla**, no solo en toast.

**Theming:** `ThemeProvider` pide `/api/public/settings` y escribe las variables CSS de shadcn
(`--primary`, `--radius`, etc.) en `:root`. Para evitar parpadeo, el `index.html` servido por
la API (§11) ya trae las variables inline.

**Accesibilidad:** foco visible, `aria-label` en botones de ícono, contraste AA, navegación por teclado en selector de variantes y drawer.

## 11. Open Graph (vista previa del link)

El producto central es "reenviar un link por WhatsApp": sin OG, el link llega sin título ni imagen.
Una SPA de Vite no puede resolverlo sola.

- nginx envía `/`, `/p/*` (y cualquier ruta no-asset, no-`/api`) a `GET /api/og/render` en Nest.
- Nest lee el `index.html` compilado de la web (`WEB_DIST_PATH`, cacheado en memoria; se invalida por mtime), e inyecta `<title>`, `og:title`, `og:description`, `og:image` y las variables CSS del tema, desde `StoreSettings` o desde el producto del slug.
- Todo valor inyectado se **escapa como HTML** (nombre de tienda/producto son input del admin, pero se escapa igual).
- Si Nest está caído, nginx cae al `index.html` estático (`error_page` / `try_files`): el catálogo no se rompe, solo pierde la vista previa.

## 12. Seguridad — suite anti-exploit (Nivel 1, desde el día 1)

Cada test **ejecuta el ataque** contra el controller/pipe real. Lista en `.githooks/security-tests.txt`.

| # | Ataque | Esperado |
|---|---|---|
| 1 | `POST /public/orders` con `unitPrice`/`total`/`status` en el body | 400 por `forbidNonWhitelisted`; y si se relajara el pipe, el total guardado sigue siendo el del servidor |
| 2 | Cantidad > stock, cantidad 0/negativa/decimal, > `maxQtyPerItem` | 400 |
| 3 | Más ítems que `maxItemsPerOrder`; `variantId` duplicado para saltar el tope | 400 |
| 4 | Variante inactiva o de producto inactivo | 400 |
| 5 | Pedido anónimo con `requireCustomerData = true` | 400 |
| 6 | Todos los endpoints `/api/admin/*` y `/api/auth/me` sin cookie | 401 (test que recorre las rutas registradas, para cazar endpoints nuevos sin guard) |
| 7 | Confirmar dos veces el mismo pedido (secuencial y concurrente) | Stock descontado una sola vez |
| 8 | Dos pedidos concurrentes que juntos exceden el stock | Solo uno confirma; stock nunca negativo |
| 9 | Cancelar dos veces un pedido confirmado | Stock devuelto una sola vez |
| 10 | Subir `.html`/`.svg`/ejecutable renombrado a `.jpg`; archivo > 8 MB | 400 |
| 11 | `GET /public/products*` | La respuesta no contiene `stock`, `sku` ni el costo (`cost`/`unitCost`, v1.1) |
| 12 | `GET /public/settings` | No contiene límites internos ni nada de `AdminUser` |
| 13 | Login: 6º intento fallido | 429 |
| 14 | Rate limit de pedidos usa `cf-connecting-ip`, no la IP del socket | Dos IPs reales distintas detrás del mismo proxy no comparten cupo |
| 15 | Nombre de producto con `<script>` en `/api/og/render` | Sale escapado |
| 16 | Pedido con un adicional inexistente o inactivo | 400 (mismo mensaje que #17) |
| 17 | Adicional activo pero no asignado a ese producto | 400 |
| 18 | El mismo adicional repetido en una línea | 400 |
| 19 | Misma variante + mismo conjunto de adicionales en dos líneas | 400 |
| 20 | Partir la cantidad de una variante en líneas con distintos adicionales | Topes y stock por la suma: 400 |
| 21 | Precio del adicional en el body | 400; el precio guardado es el del servidor |
| 22 | `addonIds` con forma inválida (no array, > 10, no string) | 400 |
| 23 | `cost`/`unitCost` en un ítem de `POST /public/orders` | 400; el costo guardado es copia del de la variante y no sale en la respuesta |

Hooks versionados (`.githooks/`): pre-commit = guard de `.env`/secretos; pre-push = suite de seguridad.
`.env` nunca versionado; `.env.example` sí.

## 13. Producción (checklist de resiliencia)

- `PrismaService` reintenta con backoff **solo** errores de conexión (P1001/P1002/P1017), nunca dentro de una transacción.
- `app.set('trust proxy', ...)` + helper `getClientIp()` que prioriza `cf-connecting-ip`.
- Nest escucha en `127.0.0.1`; Postgres no expuesto; origen acepta solo rangos de Cloudflare.
- `ecosystem.config.js` de PM2 versionado; `/api/health` para monitoreo.
- La web distingue "API caída" (reintenta con backoff y muestra aviso) de un error de validación.
- Logs estructurados con causa; nunca secretos ni teléfonos completos en logs.

## 14. Flujo de cliente nuevo (`docs/NUEVO-CLIENTE.md`)

1. Clonar ambos repos en repos nuevos del cliente; agregar `upstream` apuntando a la plantilla.
2. Crear BD Postgres, bucket R2 + dominio público, registro DNS en Cloudflare.
3. Copiar `.env.example` → `.env` y completar (BD, JWT secret nuevo, R2, dominio, `WEB_DIST_PATH`).
4. `prisma migrate deploy` + `seed` (crea admin y settings; preset opcional de demo).
5. Build de web, PM2 start, bloque nginx desde la plantilla `deploy/nginx.conf.example`.
6. Entrar al admin: logo, colores, WhatsApp, moneda, categorías, productos.
7. Traer mejoras de la base: `git fetch upstream && git merge upstream/main`.

## 15. Fuera de alcance (explícito)

Pagos online · cuentas/login de visitante · envíos y direcciones · cupones/descuentos ·
cobro en varias monedas (la segunda moneda de v1.1 es solo de presentación; el pedido se cobra en la principal) · multi-idioma · subcategorías · roles/permisos · analítica de visitas ·
multi-tenant · notificaciones por email · importación masiva CSV (candidata a v2).

## 16. Testing

- **API:** Jest. Unit para lógica pura (precio efectivo, armado de mensaje, validación de variantes). e2e con Postgres real de test (no mocks de Prisma: la concurrencia de stock solo se prueba contra la BD real).
- **Web:** Vitest + Testing Library para carrito y selector de variantes. Playwright: smoke del flujo completo (ver catálogo → elegir variante → carrito → pedido → admin confirma → stock baja) en viewport móvil y desktop.
- Verificación visual de cada pantalla renderizada (consola limpia, responsive, estados vacío/cargando/error).
