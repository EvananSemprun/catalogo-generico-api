# Fase 5 — Web admin

> Leer primero [`00-indice.md`](00-indice.md). Spec: §10 (Admin). Requiere Fase 3 y las Tasks 4.1–4.3.

**Entrega:** el dueño gestiona todo el negocio desde `/admin`: productos con variantes e imágenes,
categorías, banners, pedidos (confirmar/cancelar), stock, estadísticas, configuración y usuarios.

**Usuario objetivo:** dueño de un negocio chico, **no técnico**, muchas veces desde el teléfono.
Textos claros, acciones destructivas con confirmación, y el admin tiene que ser usable en 375 px
(tablas → cards en móvil).

Rutas relativas a `catalogo-generico-web/`. Todo bajo `src/features/admin/`, cargado con `React.lazy`.

**Reglas transversales del admin**
- Toasts: **solo sonner** (`<Toaster />` montado una vez en `main.tsx`). Antes de usar cualquier otro sistema de avisos, no.
- Los avisos que no se pueden perder (pedido sin stock al confirmar, error al guardar) van **en pantalla** (`Alert` persistente), no solo en toast.
- Formularios: `react-hook-form` + `zod` (`pnpm add react-hook-form zod @hookform/resolvers`; es el estándar de los forms de shadcn — avisar al usuario al instalar). Los schemas zod son espejo de los DTOs; la validación real es la de la API y sus errores `400` se pintan en el form.
- Componentes shadcn a sumar: `form dialog alert-dialog table tabs select switch textarea dropdown-menu tooltip popover calendar pagination`. Gráficos: shadcn `chart` (Recharts) — activar la skill `dataviz` antes de la Task 5.7.
- Mutaciones: invalidan las queries afectadas; botón con estado de carga y deshabilitado mientras corre (evita doble submit).
- Si se usa un `Select` dentro de un `Dialog`/`Sheet` en móvil, probarlo en viewport móvil: es un bug recurrente conocido (foco + portal). Con shadcn/Radix normalmente no ocurre, pero verificar.

---

### Task 5.1: Sesión, login y layout

**Files:** `admin/AdminApp.tsx` (rutas internas), `admin/auth/{LoginPage,RequireAuth,use-session}.tsx`, `admin/layout/{AdminLayout,Sidebar,MobileNav}.tsx`, `src/api/admin.ts`, test `RequireAuth.test.tsx`

- [ ] **Step 1: Test que falla:** `RequireAuth` con `GET /auth/me` → 401 redirige a `/admin/login` guardando la ruta de origen; con 200 renderiza los hijos; mientras carga muestra skeleton (no parpadea el login).
- [ ] **Step 2: Implementar**
  - `use-session`: `useQuery(['me'], getMe, { retry: false, staleTime: 5 min })`.
  - Interceptor global: si **cualquier** request admin devuelve `unauthorized` → limpiar la caché de `me` y mandar a login con toast "Tu sesión expiró".
  - `LoginPage`: email + password; error genérico de la API tal cual; `rate_limit` → cartel en pantalla. `autocomplete="username"` / `"current-password"`.
  - `AdminLayout`: sidebar en desktop, barra inferior o sheet en móvil. Ítems: Inicio, Pedidos (con **badge de pendientes** de `pending-count`, refetch cada 60 s), Productos, Categorías, Banners, Stock, Configuración, Usuarios. Botón "Ver mi catálogo" (abre `/` en pestaña nueva) y "Copiar link del catálogo". Logout.
- [ ] **Step 3:** PASS → verificación renderizada (móvil y desktop) → **Commit** — `feat(admin): sesión, login y layout`

---

### Task 5.2: Categorías

**Files:** `admin/categories/{CategoriesPage,CategoryFormDialog}.tsx`

Lista ordenable (botones subir/bajar accesibles; drag opcional), switch de activa, contador de productos, crear/editar en `Dialog` (nombre, descripción, imagen opcional vía `/admin/uploads?purpose=category`). Borrar: `AlertDialog`; el `409` de la API ("tiene productos") se muestra dentro del diálogo. Estado vacío con CTA "Creá tu primera categoría".

- [ ] Implementar → verificación renderizada → **Commit** — `feat(admin): gestión de categorías`

---

### Task 5.3: Productos — listado

**Files:** `admin/products/{ProductsPage,ProductsTable,ProductFilters}.tsx`

Tabla (cards en móvil): miniatura, nombre, categoría, precio (o rango), **stock total** con color según `lowStockThreshold`, nº de variantes, switch de publicado (si la API responde `400` "necesita imagen y variante", mostrarlo y revertir el switch). Filtros: categoría, estado, búsqueda, "solo stock bajo". Paginación de servidor. Estado vacío con CTA.

- [ ] Implementar → verificación → **Commit** — `feat(admin): listado de productos`

---

### Task 5.4: Productos — editor con variantes (la pantalla más compleja)

**Files:** `admin/products/editor/{ProductEditorPage,BasicsSection,OptionsSection,VariantsTable,AttributesSection,ImagesSection}.tsx`, `admin/products/editor/generate-variants.ts` + `.test.ts`

- [ ] **Step 1: Test que falla** (`generate-variants.test.ts`) — función pura que arma la grilla de variantes a partir de los ejes, **conservando** lo ya cargado:

```ts
it('producto sin opciones → una sola variante vacía', () =>
  expect(generateVariants([], [])).toEqual([{ optionValues: [] }]));

it('producto cartesiano de los ejes', () =>
  expect(generateVariants([{ name: 'Color', values: ['Rojo', 'Azul'] }, { name: 'Peso', values: ['1 kg', '250 g'] }], [])
    .map((v) => v.optionValues))
    .toEqual([['Rojo', '1 kg'], ['Rojo', '250 g'], ['Azul', '1 kg'], ['Azul', '250 g']]));

it('conserva id, sku, precio y estado de las variantes que ya existían', () => {
  const existing = [{ id: 'v1', optionValues: ['Rojo'], sku: 'R-1', priceOverride: 30, active: true }];
  const result = generateVariants([{ name: 'Color', values: ['Rojo', 'Verde'] }], existing);
  expect(result[0]).toMatchObject({ id: 'v1', sku: 'R-1', priceOverride: 30 });
  expect(result[1]).toEqual({ optionValues: ['Verde'] });
});

it('compara valores ignorando mayúsculas, acentos y espacios', () => { /* existing ['rojo '] vs eje ['Rojo'] → conserva id */ });
it('ignora valores vacíos o repetidos en un eje', () => { /* ['Rojo', ' ', 'rojo'] → un solo Rojo */ });
```

- [ ] **Step 2: Implementar** `generate-variants.ts` (la normalización de comparación debe ser idéntica a `buildOptionKey` de la API: NFD sin diacríticos, trim, minúsculas, espacios colapsados).

- [ ] **Step 3: Editor** — página completa (no modal), secciones:
  1. **Datos básicos:** nombre, categoría (`Select`), precio base, descripción (`textarea`), destacado.
  2. **Opciones:** "¿Este producto tiene variantes?" (switch). Si sí: hasta 2 ejes, cada uno con nombre (ej. "Color") y valores como *tags* (Enter para agregar). Ayuda contextual con ejemplos neutrales ("Color, Talla, Peso, Presentación…").
  3. **Variantes:** tabla generada por `generateVariants`. Por fila: etiqueta, precio propio (placeholder = precio base → "usa el precio base"), SKU, activa, y **stock**: editable como "stock inicial" solo en variantes nuevas; en existentes se muestra de solo lectura con link "Ajustar stock" (→ Task 5.6). Acciones masivas: "aplicar este precio a todas", "aplicar stock inicial a todas las nuevas".
  4. **Ficha técnica:** lista dinámica de pares etiqueta/valor (máx. 20), reordenable.
  5. **Imágenes:** deshabilitada hasta el primer guardado, con el texto "Guardá el producto para poder subir imágenes". Luego: subida múltiple (una request por archivo, con progreso y error por archivo), reordenar, texto alternativo, borrar. La primera es la portada. Compresión previa **no**: la hace el servidor. Mostrar el límite (8 MB, JPG/PNG/WebP, máx. 10).
  6. Barra fija inferior: Guardar · Guardar y publicar · (si existe) Ver en el catálogo.
  - Aviso al salir con cambios sin guardar. Errores `400` de la API (lista de `validateVariants`) en un `Alert` arriba de la sección Variantes.
  - Quitar un valor de un eje que elimina variantes **existentes** → `AlertDialog`: "Se van a desactivar N variantes. Su historial de ventas se conserva."

- [ ] **Step 4:** Verificación renderizada exhaustiva: crear producto simple; crear producto de 2 ejes (4 variantes) con precios distintos; editar y agregar un valor (conserva stocks); quitar un valor; subir 3 imágenes y reordenar; subir un `.svg` (debe verse el error de la API); publicar sin imágenes (debe verse el error). En móvil la tabla de variantes pasa a cards.
- [ ] **Step 5: Commit** — `feat(admin): editor de productos con variantes, ficha técnica e imágenes`

---

### Task 5.5: Pedidos

**Files:** `admin/orders/{OrdersPage,OrderDetailSheet,OrderStatusBadge}.tsx`

- Lista: código, fecha (relativa + absoluta en tooltip), cliente, nº ítems, total, estado. Tabs por estado con **Pendientes** por defecto. Búsqueda por código/nombre/teléfono. Refetch cada 60 s en la tab Pendientes.
- Detalle (`Sheet`): ítems con snapshot de precio; por ítem, **disponibilidad actual** (`canFulfill`) — en rojo si no alcanza. Botón "Escribirle por WhatsApp" (`wa.me/<teléfono>`), solo si hay teléfono.
- **Confirmar:** `AlertDialog` "Se va a descontar el stock de N productos". Si la API responde `409` (sin stock / ya no pendiente) → `Alert` **persistente dentro del detalle** con el mensaje exacto, y refetch del pedido. Nunca solo toast.
- **Cancelar:** `AlertDialog`; si el pedido estaba confirmado, el texto avisa "El stock se va a devolver al inventario".
- Botones deshabilitados durante la mutación (el backend ya es idempotente, esto es solo UX).

- [ ] Implementar → verificación: confirmar un pedido y ver bajar el stock en Productos; forzar el `409` (bajar el stock a mano y confirmar) y ver el cartel; cancelar un confirmado y ver volver el stock → **Commit** — `feat(admin): gestión de pedidos`

---

### Task 5.6: Stock

**Files:** `admin/stock/{StockPage,AdjustStockDialog,MovementsTable}.tsx`

Tabs: **Stock bajo** (de `/stock/low`), **Movimientos** (historial filtrable por producto). `AdjustStockDialog`: elegir "Sumar" / "Restar" + cantidad (no pedirle al usuario un número negativo) + nota opcional; muestra "Stock actual: X → quedará: Y". El `409` (quedaría negativo) se muestra en el diálogo. Accesible también desde el editor de producto.

- [ ] Implementar → verificación → **Commit** — `feat(admin): ajustes de stock e historial`

---

### Task 5.7: Dashboard de estadísticas

**Files:** `admin/dashboard/{DashboardPage,KpiCard,RevenueChart,TopList,FunnelCard,DateRangePicker}.tsx`

- [ ] **Step 1:** Activar la skill `dataviz` antes de escribir gráficos.
- [ ] **Step 2:** Selector de rango (Hoy · 7 días · 30 días · personalizado, máx. 366 días). KPIs con variación vs período anterior (ingresos, pedidos, ticket promedio, unidades) — Magic UI `NumberTicker` acá sí aporta. Gráfico de ingresos por día. Top productos y top variantes. Ventas por categoría. Embudo (creados → confirmados, % de confirmación). Clientes recurrentes (oculto si no hay datos de clientes). Card de stock bajo con link a Stock. Card de pedidos pendientes con link.
- [ ] **Step 3:** Estado vacío cuidado: una tienda recién creada no tiene datos → explicar "Las estadísticas aparecen cuando confirmes tu primer pedido", no gráficos rotos ni `NaN`. Dinero siempre con `formatMoney` y los settings.
- [ ] **Step 4:** Verificación renderizada con datos del seed y con BD vacía; colores de los gráficos derivados del tema (probar con 2 `colorPrimary`). → **Commit** — `feat(admin): dashboard de estadísticas`

---

### Task 5.8: Configuración, banners y usuarios

**Files:** `admin/settings/{SettingsPage,IdentityTab,ThemeTab,ContactTab,OrdersTab}.tsx`, `admin/banners/BannersPage.tsx`, `admin/users/{UsersPage,UserFormDialog}.tsx`

- **Identidad:** nombre, descripción, logo, favicon, imagen para compartir (OG) con ayuda: "Es la imagen que se ve cuando pegás el link en WhatsApp. Recomendado 1200×630."
- **Tema:** 3 selectores de color (input `color` + hex), fuente (whitelist), radio de bordes; **vista previa en vivo** aplicando `applyTheme` sobre un contenedor de preview (no sobre toda la página hasta guardar). Aviso si el contraste primario/fondo es bajo.
- **Contacto:** WhatsApp en formato internacional con ejemplo y validación E.164, botón "Probar" (abre `wa.me`), Instagram, dirección.
- **Pedidos:** switch "Pedir nombre y teléfono" (`requireCustomerData`) con explicación del trade-off ("Si lo apagás, los pedidos llegan sin datos y vas a identificarlos solo por el código"); plantilla del mensaje con los placeholders disponibles `{codigo} {nombre} {items} {total}` y **vista previa** del mensaje; moneda (código, símbolo, decimales), zona horaria (`Select` con las zonas de `Intl.supportedValuesOf('timeZone')`), límites por pedido, umbral de stock bajo.
- **Banners:** subir (purpose `banner`), título, link interno opcional (selector de producto/categoría que arma la ruta — el usuario no escribe URLs), reordenar, activar, borrar. Máx. 8.
- **Usuarios** *(requiere sumar a la API `admin/users`: listar, crear, activar/desactivar, cambiar password; con tests: no puede desactivarse a sí mismo, no se puede desactivar al último admin activo, password ≥ 10 caracteres, 401 sin cookie. Hacerlo con TDD al inicio de esta tarea, en el repo de la API.)*

- [ ] Implementar → verificación renderizada: cambiar el color y ver el catálogo público con la marca nueva; apagar `requireCustomerData` y comprobar que el checkout público ya no pide datos **y** que la API acepta el pedido anónimo → **Commit** — `feat(admin): configuración de tienda, banners y usuarios`

---

### Cierre de la Fase 5
- [ ] `pnpm test`, `pnpm lint`, `pnpm build` verdes. Consola limpia en todas las pantallas.
- [ ] Pasada de accesibilidad con la skill `chrome-devtools-mcp:a11y-debugging` sobre login, editor de producto y detalle de pedido.
- [ ] Recorrida completa en 375 px: ninguna pantalla con scroll horizontal.
- [ ] Suite de seguridad de la API en verde (se tocó `admin/users`). Actualizar `CLAUDE.md` · `/code-review`.
