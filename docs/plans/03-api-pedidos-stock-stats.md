# Fase 3 — Pedidos, stock y estadísticas

> Leer primero [`00-indice.md`](00-indice.md). Spec: §6, §9, §12. Requiere Fase 2.

**Esta es la fase de mayor riesgo:** es la única superficie pública de escritura y la que mueve
stock. Todo va con TDD de seguridad: primero el test que ejecuta el ataque, verlo rojo, después el fix.

Rutas relativas a `catalogo-generico-api/`.

---

### Task 3.1: Lógica pura del pedido

**Files:**
- Create: `src/orders/order-code.ts` + `.spec.ts`
- Create: `src/orders/whatsapp-message.ts` + `.spec.ts`
- Create: `src/common/money/format-money.ts` + `.spec.ts`

- [ ] **Step 1: Tests que fallan**

```ts
// order-code.spec.ts
import { generateOrderCode } from './order-code';
describe('generateOrderCode', () => {
  it('tiene formato XXX-XXX sin caracteres ambiguos (0, O, 1, I, L)', () => {
    for (let i = 0; i < 200; i++) expect(generateOrderCode()).toMatch(/^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/);
  });
});
```

```ts
// format-money.spec.ts
import { formatMoney } from './format-money';
describe('formatMoney', () => {
  it('2 decimales', () => expect(formatMoney('1234.5', { currencySymbol: '$', currencyDecimals: 2, locale: 'es-CO' })).toBe('$1.234,50'));
  it('0 decimales', () => expect(formatMoney('45000', { currencySymbol: '$', currencyDecimals: 0, locale: 'es-CO' })).toBe('$45.000'));
  it('respeta el locale', () => expect(formatMoney('1234.5', { currencySymbol: '$', currencyDecimals: 2, locale: 'en-US' })).toBe('$1,234.50'));
});
```

```ts
// whatsapp-message.spec.ts
import { buildWhatsappUrl } from './whatsapp-message';
const base = {
  whatsappNumber: '+573001112233',
  template: 'Pedido {codigo} de {nombre}:\n{items}\nTotal: {total}',
  code: 'A7K-2M9',
  customerName: 'Ana',
  total: '$50,00',
  items: [{ quantity: 2, productName: 'PLA', variantLabel: 'Rojo / 1 kg', lineTotal: '$50,00' }],
};
describe('buildWhatsappUrl', () => {
  it('arma wa.me con el número solo en dígitos y el texto codificado', () => {
    const url = buildWhatsappUrl(base);
    expect(url.startsWith('https://wa.me/573001112233?text=')).toBe(true);
    const text = decodeURIComponent(url.split('?text=')[1]);
    expect(text).toContain('Pedido A7K-2M9 de Ana');
    expect(text).toContain('• 2 × PLA (Rojo / 1 kg) — $50,00');
  });
  it('pedido anónimo: {nombre} queda como "cliente"', () => {
    const text = decodeURIComponent(buildWhatsappUrl({ ...base, customerName: undefined }).split('?text=')[1]);
    expect(text).toContain('de cliente');
  });
  it('un valor que contiene un placeholder no se re-expande', () => {
    const text = decodeURIComponent(buildWhatsappUrl({ ...base, customerName: '{total}' }).split('?text=')[1]);
    expect(text).toContain('de {total}');
  });
});
```

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: Implementar**

```ts
// order-code.ts
import { randomInt } from 'node:crypto';
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sin 0 O 1 I L
const block = () => Array.from({ length: 3 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const generateOrderCode = (): string => `${block()}-${block()}`;
```

```ts
// format-money.ts
export interface MoneyFormat { currencySymbol: string; currencyDecimals: number; locale: string }
// El locale sale de StoreSettings (regla de oro: nada por cliente hardcodeado).
export function formatMoney(amount: string | number, { currencySymbol, currencyDecimals, locale }: MoneyFormat): string {
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: currencyDecimals,
    maximumFractionDigits: currencyDecimals,
  }).format(Number(amount));
  return `${currencySymbol}${formatted}`;
}
```

```ts
// whatsapp-message.ts
export interface WhatsappItem { quantity: number; productName: string; variantLabel: string; lineTotal: string }
export interface WhatsappMessageInput {
  whatsappNumber: string; template: string; code: string;
  customerName?: string; total: string; items: WhatsappItem[];
}

export function buildWhatsappUrl(input: WhatsappMessageInput): string {
  const itemLines = input.items
    .map((item) => `• ${item.quantity} × ${item.productName} (${item.variantLabel}) — ${item.lineTotal}`)
    .join('\n');
  const values: Record<string, string> = {
    codigo: input.code, nombre: input.customerName ?? 'cliente', items: itemLines, total: input.total,
  };
  // Una sola pasada: el valor insertado no se vuelve a interpretar como placeholder.
  const message = input.template.replace(/\{(codigo|nombre|items|total)\}/g, (_, key: string) => values[key]);
  return `https://wa.me/${input.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}
```

- [ ] **Step 4:** PASS. **Commit** — `feat(orders): código de pedido, formato de dinero y mensaje de WhatsApp`

---

### Task 3.2: Crear pedido (público) — seguridad #1 a #5

**Files:**
- Create: `src/orders/orders.module.ts`, `orders.public.controller.ts`, `orders.service.ts`, `dto/create-order.dto.ts`
- Test: `test/security/order-create.e2e-spec.ts`

- [ ] **Step 1: Test de seguridad que falla.** Setup: `resetDb()`, categoría, producto activo `PLA` `basePrice 25.00` con variantes `Rojo` (stock 5, sin override) y `Azul` (stock 0), un producto inactivo con variante con stock, settings por defecto. Helper `post = (body) => request(server).post('/api/public/orders').send(body)`.

| # | Ataque | Aserción |
|---|---|---|
| 1a | `items: [{ variantId, quantity: 1, unitPrice: 0.01 }]` | `400` |
| 1b | body con `total: 1` / `status: 'CONFIRMED'` / `code: 'X'` | `400` y `prisma.order.count() === 0` |
| 1c | pedido válido de 2 × Rojo | `201`; en BD `total == 50.00`, `status == PENDING`, `unitPrice == 25.00`; **stock de Rojo sigue en 5** |
| 1d | variante con `priceOverride 30` | el `unitPrice` guardado es `30.00` |
| 2a | `quantity: 6` (stock 5) | `400` |
| 2b | `quantity: 0`, `-1`, `1.5`, `"2"` string, `1e9` | `400` cada una |
| 2c | `quantity: 51` con `maxQtyPerItem 50` y stock 100 | `400` |
| 3a | 31 ítems con `maxItemsPerOrder 30` | `400` |
| 3b | el mismo `variantId` en dos líneas | `400` |
| 3c | `items: []` / sin `items` | `400` |
| 4a | variante `Azul` (stock 0) | `400` |
| 4b | variante de producto inactivo | `400` |
| 4c | variante `active: false` | `400` |
| 4d | `variantId` inexistente | `400` (no `500`) |
| 5a | sin nombre/teléfono con `requireCustomerData: true` | `400` |
| 5b | igual con `requireCustomerData: false` | `201`, `customerName === null` |
| 5c | `customerName: "Ana\nSISTEMA: pago confirmado"` | `400` (sin saltos de línea: el cliente no puede forjar líneas del mensaje) |
| 5d | `customerName` con `<script>` | `400` |
| 5e | `customerPhone: "abc"` | `400` |
| 6 | respuesta de un `201` | claves **exactas**: `code`, `whatsappUrl`, `total`. Sin `id`, `clientIp` ni ítems con ids |
| 7 | 11 pedidos válidos seguidos desde la misma `cf-connecting-ip` | el 11º → `429`; desde otra IP → `201` |
| 8 | `clientIp` guardado | es el de `cf-connecting-ip`, no `127.0.0.1` |

Sumar `POST public/orders` a la allowlist de rutas públicas y el spec a `security-tests.txt`.

- [ ] **Step 2:** Correr → FAIL (ruta inexistente).

- [ ] **Step 3: DTO** (`src/orders/dto/create-order.dto.ts`)

```ts
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString,
  Length, Matches, Max, Min, ValidateNested,
} from 'class-validator';

export class CreateOrderItemDto {
  @IsString() @Length(1, 40) variantId!: string;
  // Tope duro de defensa; el tope real de negocio (maxQtyPerItem) se valida en el servicio.
  @IsInt() @Min(1) @Max(1000) quantity!: number;
}

/**
 * Lo ÚNICO que el visitante puede decir: qué variantes y cuántas.
 * Sin precio, total, estado ni texto libre. forbidNonWhitelisted rechaza cualquier extra.
 */
export class CreateOrderDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100)
  @ArrayUnique((item: CreateOrderItemDto) => item.variantId, { message: 'Hay productos repetidos en el pedido' })
  @ValidateNested({ each: true }) @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];

  // Solo letras, espacios y . ' -  → sin saltos de línea ni símbolos: no puede imitar la voz del sistema.
  @IsOptional() @IsString() @Length(2, 60)
  @Matches(/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u, { message: 'El nombre solo puede tener letras y espacios' })
  customerName?: string;

  @IsOptional() @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'El teléfono debe tener entre 7 y 15 dígitos' })
  customerPhone?: string;
}
```

Importante: **no** usar `transform` implícito de tipos en este DTO (`"2"` string debe fallar `@IsInt`). Verificar que `enableImplicitConversion` esté apagado en el `ValidationPipe` global (lo está en `app.setup.ts`).

- [ ] **Step 4: Servicio** (`OrdersService.create`)

```ts
async create(dto: CreateOrderDto, clientIp: string): Promise<{ code: string; whatsappUrl: string; total: string }> {
  const settings = await this.settings.get();

  if (settings.requireCustomerData && (!dto.customerName || !dto.customerPhone)) {
    throw new BadRequestException('Para hacer el pedido necesitamos tu nombre y tu teléfono');
  }
  if (dto.items.length > settings.maxItemsPerOrder) {
    throw new BadRequestException(`El pedido admite como máximo ${settings.maxItemsPerOrder} productos distintos`);
  }

  const variants = await this.prisma.productVariant.findMany({
    where: { id: { in: dto.items.map((item) => item.variantId) } },
    include: { product: { include: { category: true } } },
  });
  const variantsById = new Map(variants.map((variant) => [variant.id, variant]));

  const lines = dto.items.map((item) => {
    const variant = variantsById.get(item.variantId);
    const purchasable = variant?.active && variant.product.active && variant.product.category.active;
    if (!variant || !purchasable) {
      throw new BadRequestException('Uno de los productos ya no está disponible. Actualizá el catálogo e intentá de nuevo.');
    }
    if (item.quantity > settings.maxQtyPerItem) {
      throw new BadRequestException(`Se pueden pedir como máximo ${settings.maxQtyPerItem} unidades por producto`);
    }
    if (item.quantity > variant.stock) {
      throw new BadRequestException(`No hay suficiente disponibilidad de ${variant.product.name}`);
    }
    // El precio SIEMPRE sale de la BD. Decimal, nunca float.
    const unitPrice = variant.priceOverride ?? variant.product.basePrice;
    return {
      variantId: variant.id,
      productId: variant.productId,
      productName: variant.product.name,
      categoryName: variant.product.category.name,
      variantLabel: buildVariantLabel(variant.optionValues),
      unitPrice,
      quantity: item.quantity,
      lineTotal: unitPrice.mul(item.quantity),
    };
  });

  const total = lines.reduce((sum, line) => sum.add(line.lineTotal), new Prisma.Decimal(0));

  const order = await this.createWithUniqueCode({
    status: OrderStatus.PENDING,   // fijado por el servidor
    customerName: settings.requireCustomerData ? dto.customerName : (dto.customerName ?? null),
    customerPhone: dto.customerPhone ?? null,
    total,
    clientIp,
    items: { create: lines },
  });
  // NO se toca el stock: se descuenta al confirmar (Task 3.4).

  return {
    code: order.code,
    total: total.toFixed(2),
    whatsappUrl: buildWhatsappUrl({
      whatsappNumber: settings.whatsappNumber,
      template: settings.whatsappMessageTemplate,
      code: order.code,
      customerName: dto.customerName,
      total: formatMoney(total.toFixed(2), settings),
      items: lines.map((line) => ({
        quantity: line.quantity, productName: line.productName, variantLabel: line.variantLabel,
        lineTotal: formatMoney(line.lineTotal.toFixed(2), settings),
      })),
    }),
  };
}

/** El código es aleatorio: ante colisión (P2002 sobre `code`) se regenera, hasta 5 veces. */
private async createWithUniqueCode(data: Omit<Prisma.OrderCreateInput, 'code'>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await this.prisma.order.create({ data: { ...data, code: generateOrderCode() } });
    } catch (error) {
      const isCodeCollision = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!isCodeCollision || attempt >= 5) throw error;
    }
  }
}
```

Si `settings.whatsappNumber` está vacío → `503` `La tienda todavía no configuró su WhatsApp` (y se loguea): mejor que devolver un link roto.

- [ ] **Step 5: Controller** — `@Public() @Post('public/orders') @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })`; pasa `getClientIp(req)` al servicio.

- [ ] **Step 6:** Correr → PASS los 8 grupos.

> **Riesgo aceptado (documentar en CLAUDE.md):** el mensaje "no hay suficiente disponibilidad" permite inferir el stock por tanteo cuando es menor a `maxQtyPerItem`. Mitigado por el rate limit (10 pedidos/hora/IP). Alternativa más cara si un cliente lo exige: aceptar el pedido igual y resolver el faltante al confirmar.

- [ ] **Step 7: Commit** — `feat(orders): creación pública de pedidos con precios y límites del servidor`

---

### Task 3.3: Pedidos — lectura admin

**Files:** `src/orders/orders.admin.controller.ts`, `dto/list-orders.dto.ts` · Test: `test/orders-admin.e2e-spec.ts`

- `GET /api/admin/orders` — paginado; filtros `status`, `from`, `to`, `q` (código exacto, o contains en nombre/teléfono). Orden `createdAt desc`. Incluye nº de ítems y total.
- `GET /api/admin/orders/:id` — completo. Cada ítem trae además `currentStock` de su variante (o `null` si ya no existe) y `canFulfill: boolean`, para que el admin vea **antes** de confirmar si alcanza.
- `GET /api/admin/orders/pending-count` — para el badge del menú.

- [ ] e2e que falla (incluye 401 sin cookie) → implementar → PASS → **Commit** — `feat(orders): listado y detalle para el admin`

---

### Task 3.4: Confirmar y cancelar — seguridad #7, #8, #9

**Files:** Modify `src/orders/orders.service.ts`, `orders.admin.controller.ts` · Test: `test/security/order-stock.e2e-spec.ts`

- [ ] **Step 1: Test de seguridad que falla** (contra Postgres real; usar el servicio real obtenido con `app.get(OrdersService)` para los casos concurrentes)

```ts
it('#7 confirmar dos veces en paralelo descuenta stock UNA sola vez', async () => {
  const { variantId, orderId } = await seedOrder({ stock: 10, quantity: 3 });
  const results = await Promise.allSettled([
    orders.confirm(orderId, adminId),
    orders.confirm(orderId, adminId),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock).toBe(7);
  expect(await prisma.stockMovement.count({ where: { orderId } })).toBe(1);
});

it('#8 dos pedidos que juntos exceden el stock: solo uno confirma, nunca stock negativo', async () => {
  const variantId = await seedVariant({ stock: 5 });
  const [a, b] = await Promise.all([seedOrderFor(variantId, 4), seedOrderFor(variantId, 4)]);
  const results = await Promise.allSettled([orders.confirm(a, adminId), orders.confirm(b, adminId)]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock).toBe(1);
  const statuses = (await prisma.order.findMany({ where: { id: { in: [a, b] } } })).map((o) => o.status).sort();
  expect(statuses).toEqual(['CONFIRMED', 'PENDING']); // el perdedor vuelve a PENDING por el rollback
});

it('si UN ítem no alcanza, no se descuenta NINGUNO (rollback total)', async () => { /* pedido con 2 ítems, el 2º sin stock → stock del 1º intacto, status PENDING, 0 movimientos */ });
it('#9 cancelar dos veces en paralelo un pedido confirmado devuelve stock UNA sola vez', async () => { /* stock 10, qty 3, confirmar (7), 2 cancel en paralelo → stock 10, 1 movimiento ORDER_REVERTED */ });
it('cancelar un PENDING no toca stock ni crea movimientos', async () => {});
it('confirmar un CANCELLED → 409', async () => {});
it('confirmar un pedido cuyo ítem perdió su variante (variantId null) → 409 con mensaje claro', async () => {});
it('POST /api/admin/orders/:id/confirm sin cookie → 401', async () => {});
```

Escribir los cuerpos completos de los casos abreviados siguiendo el patrón de los dos primeros. Agregar a `security-tests.txt`.

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: Implementar**

```ts
async confirm(orderId: string, adminUserId: string): Promise<Order> {
  // OJO: nada de withConnectionRetry acá. Una transacción de escritura NO se reintenta.
  return this.prisma.$transaction(async (tx) => {
    // 1) "Reclamar" el pedido con guarda de estado. El UPDATE toma el lock de la fila:
    //    una segunda confirmación concurrente espera, re-evalúa el WHERE y obtiene count = 0.
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.PENDING },
      data: { status: OrderStatus.CONFIRMED, confirmedAt: new Date() },
    });
    if (claimed.count === 0) throw new ConflictException('El pedido ya no está pendiente');

    // 2) Descontar en orden estable de variantId: dos confirmaciones con los mismos productos
    //    en distinto orden no pueden hacer deadlock.
    const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { variantId: 'asc' } });
    for (const item of items) {
      if (!item.variantId) {
        throw new ConflictException(`"${item.productName}" ya no existe en el catálogo; cancelá el pedido`);
      }
      // Descuento condicional atómico: solo resta si alcanza. Sin leer-y-después-escribir.
      const updated = await tx.productVariant.updateMany({
        where: { id: item.variantId, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (updated.count === 0) {
        throw new ConflictException(`Sin stock suficiente de ${item.productName} (${item.variantLabel})`);
      }
      await tx.stockMovement.create({
        data: { variantId: item.variantId, delta: -item.quantity, reason: 'ORDER_CONFIRMED', orderId, adminUserId },
      });
    }
    // Cualquier throw de arriba revierte TODO, incluido el cambio de estado del paso 1.
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  });
}

async cancel(orderId: string, adminUserId: string): Promise<Order> {
  return this.prisma.$transaction(async (tx) => {
    const now = new Date();
    const revertedConfirmed = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.CONFIRMED },
      data: { status: OrderStatus.CANCELLED, cancelledAt: now },
    });

    if (revertedConfirmed.count === 1) {
      const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { variantId: 'asc' } });
      for (const item of items) {
        if (!item.variantId) continue; // la variante ya no existe: no hay a dónde devolver
        await tx.productVariant.update({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
        await tx.stockMovement.create({
          data: { variantId: item.variantId, delta: item.quantity, reason: 'ORDER_REVERTED', orderId, adminUserId },
        });
      }
    } else {
      const cancelledPending = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.PENDING },
        data: { status: OrderStatus.CANCELLED, cancelledAt: now },
      });
      if (cancelledPending.count === 0) throw new ConflictException('El pedido no existe o ya estaba cancelado');
    }
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  });
}
```

Endpoints: `POST /api/admin/orders/:id/confirm` y `/cancel`, con `@CurrentAdmin()`. Sin body (nada que el cliente pueda inyectar).

- [ ] **Step 4:** PASS. Correr el spec **5 veces seguidas** (`--runInBand`) para descartar flakiness en los casos concurrentes.
- [ ] **Step 5: Commit** — `feat(orders): confirmación y cancelación transaccionales sin sobreventa`

---

### Task 3.5: Ajuste manual de stock + movimientos

**Files:** `src/stock/{stock.module,stock.admin.controller,stock.service}.ts`, `dto/adjust-stock.dto.ts` · Test: `test/stock.e2e-spec.ts`

- `POST /api/admin/stock/adjust` — `{ variantId, delta: @IsInt() @NotEquals(0) @Min(-1_000_000) @Max(1_000_000), note?: @MaxLength(200) }`. Transacción: si `delta < 0`, `updateMany where stock >= |delta|` (si `count === 0` → `409` `No se puede dejar el stock en negativo`); si `delta > 0`, `increment`. Crea `StockMovement{ MANUAL_ADJUST, adminUserId, note }`.
- `GET /api/admin/stock/movements?variantId=&productId=&page=` — historial paginado con nombre del admin y código de pedido.
- `GET /api/admin/stock/low` — variantes activas de productos activos con `stock <= lowStockThreshold`.

- [ ] e2e que falla (ajuste +, ajuste − válido, ajuste − que dejaría negativo → 409 y stock intacto, `delta: 0` → 400, 401 sin cookie, el movimiento queda con el admin correcto) → implementar → PASS → **Commit** — `feat(stock): ajustes manuales auditados`

---

### Task 3.6: Estadísticas

**Files:** `src/stats/{stats.module,stats.admin.controller,stats.service}.ts`, `dto/stats-range.dto.ts` · Test: `test/stats.e2e-spec.ts`

**Reglas:** solo pedidos `CONFIRMED`, fechados por `confirmedAt`. Agrupación diaria en `settings.timezone`. **Solo `$queryRaw` con tagged template** (parametrizado); `$queryRawUnsafe` prohibido. Usar los **snapshots** de `OrderItem` (`productName`, `categoryName`, `variantLabel`), no joins a `Product`: si un producto se archiva o renombra, la historia no cambia.

`StatsRangeDto`: `from`, `to` (`@IsISO8601`), rango máximo 366 días (`400` si excede), `to > from`.

| Endpoint | Devuelve |
|---|---|
| `GET admin/stats/summary` | `revenue`, `orders`, `units`, `averageTicket`, y los mismos del período anterior equivalente (para mostrar variación %) |
| `GET admin/stats/timeseries` | `[{ day, revenue, orders }]` — días sin ventas rellenados con 0 en el servicio |
| `GET admin/stats/top-products?limit=10` | por `productId` + `productName`: `units`, `revenue` |
| `GET admin/stats/top-variants?limit=10` | por `productName` + `variantLabel` |
| `GET admin/stats/by-category` | por `categoryName` |
| `GET admin/stats/funnel` | creados / confirmados / cancelados / pendientes en el rango (por `createdAt`) y `% confirmación` |
| `GET admin/stats/customers?limit=10` | agrupado por `customerPhone` no nulo: pedidos, total, último pedido |

Query de referencia (serie temporal):

```ts
const rows = await this.prisma.$queryRaw<{ day: Date; revenue: Prisma.Decimal; orders: number }[]>`
  SELECT date_trunc('day', "confirmedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})::date AS day,
         SUM("total") AS revenue,
         COUNT(*)::int AS orders
  FROM "Order"
  WHERE "status" = 'CONFIRMED' AND "confirmedAt" >= ${from} AND "confirmedAt" < ${to}
  GROUP BY 1
  ORDER BY 1`;
```

(Verificar contra la BD real el manejo de `AT TIME ZONE` según el tipo de columna que genere Prisma para `DateTime` — `timestamp(3)` sin zona, guardado en UTC.)

- [ ] **Step 1:** e2e que falla. Fixture: 3 pedidos confirmados en fechas conocidas + 1 pendiente + 1 cancelado. Aserciones: el pendiente y el cancelado **no** suman a `revenue`; el ticket promedio es correcto; un pedido confirmado a las 23:30 hora local cae en **ese** día local con `timezone: 'America/Bogota'`; renombrar el producto después **no** cambia `top-products`; rango > 366 días → 400; 401 sin cookie.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** — `feat(stats): estadísticas de ventas sobre pedidos confirmados`

---

### Cierre de la Fase 3
- [ ] Suite de seguridad completa en verde (specs: auth, public-routes, public-settings, image-upload, public-catalog, order-create, order-stock).
- [ ] Exportar el contrato para la web: script `"openapi:export"` que levanta la app y escribe `openapi.json` en la raíz del repo (se versiona; la web genera tipos desde ahí).
- [ ] **Nivel 2 (auditoría adversarial):** esta fase abre superficie de dinero/stock y endpoint público → correr `/security-review` sobre el diff de la fase y resolver hallazgos (cada hallazgo real: primero su test).
- [ ] Actualizar `CLAUDE.md` (riesgo aceptado de inferencia de stock, regla "transacciones de escritura no se reintentan") · `/code-review`.
