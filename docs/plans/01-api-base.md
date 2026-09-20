# Fase 1 — API base

> Leer primero [`00-indice.md`](00-indice.md) (convenciones obligatorias). Spec: §3, §4, §8, §13.

**Entrega:** la API arranca en `127.0.0.1`, conecta a Postgres, tiene login por cookie, guard global,
settings, rate limit por IP real y hooks de git. Suite de seguridad inicial en verde.

Todas las rutas son relativas a `catalogo-generico/catalogo-generico-api/`.

---

### Task 1.1: Scaffold del repo de la API

**Files:**
- Create: repo completo vía Nest CLI
- Create: `src/app.setup.ts`, `src/common/http/client-ip.ts`, `src/common/http/client-ip.spec.ts`
- Create: `.env.example`, `.githooks/pre-commit`, `.githooks/pre-push`, `.githooks/security-tests.txt`
- Modify: `src/main.ts`, `.gitignore`

- [ ] **Step 1: Context7** — consultar NestJS (setup actual, versión de Express subyacente) y comparar con `..\..\calculadora 3d\calc3d-api` para copiar la config de eslint/prettier/tsconfig que ya funciona.

- [ ] **Step 2: Generar el proyecto**

```powershell
cd "C:\Users\evanan-it\Desktop\Todo\mio\catalogo-generico"
pnpm dlx @nestjs/cli new catalogo-generico-api --package-manager pnpm --strict
cd catalogo-generico-api
pnpm add @nestjs/config @nestjs/swagger @nestjs/throttler @nestjs/jwt cookie-parser helmet class-validator class-transformer argon2
pnpm add -D @types/cookie-parser
```

- [ ] **Step 3: `.gitignore`** — confirmar que incluye `.env`, `.env.*`, `!.env.example`, `dist`, `node_modules`, `coverage`.

- [ ] **Step 4: `.env.example`** (valores de ejemplo, nunca reales)

```dotenv
NODE_ENV=development
PORT=3000
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/catalogo_dev?schema=public"
DATABASE_URL_TEST="postgresql://postgres:postgres@localhost:5432/catalogo_test?schema=public"
JWT_SECRET="cambiar-por-un-secreto-largo-y-unico-por-cliente"
JWT_EXPIRES_IN="7d"
COOKIE_SECURE=false
# Cloudflare R2 (Fase 2)
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET=""
R2_PUBLIC_URL="https://img.ejemplo.com"
# Open Graph (Fase 6)
WEB_DIST_PATH=""
PUBLIC_BASE_URL="http://localhost:5173"
# Seed
SEED_ADMIN_EMAIL="admin@ejemplo.com"
SEED_ADMIN_PASSWORD=""
```

Avisar al usuario: "copiá `.env.example` a `.env` y completá `DATABASE_URL`, `JWT_SECRET` y `SEED_ADMIN_PASSWORD`". No crear el `.env` por él.

- [ ] **Step 5: Test que falla — IP real del cliente** (`src/common/http/client-ip.spec.ts`)

```ts
import { getClientIp } from './client-ip';

const req = (headers: Record<string, string>, ip?: string) =>
  ({ headers, ip, socket: { remoteAddress: '127.0.0.1' } }) as never;

describe('getClientIp', () => {
  it('prioriza cf-connecting-ip sobre la IP de la conexión', () => {
    expect(getClientIp(req({ 'cf-connecting-ip': '203.0.113.7' }, '127.0.0.1'))).toBe('203.0.113.7');
  });

  it('cae a req.ip (trust proxy) si no hay header de Cloudflare', () => {
    expect(getClientIp(req({}, '198.51.100.4'))).toBe('198.51.100.4');
  });

  it('ignora un cf-connecting-ip vacío', () => {
    expect(getClientIp(req({ 'cf-connecting-ip': '' }, '198.51.100.4'))).toBe('198.51.100.4');
  });
});
```

Run: `pnpm test -- client-ip` → FAIL (módulo inexistente).

- [ ] **Step 6: Implementar** (`src/common/http/client-ip.ts`)

```ts
import type { Request } from 'express';

/**
 * IP real del visitante detrás de Cloudflare + nginx.
 * OJO: cf-connecting-ip es falsificable si el origen acepta tráfico que no venga de
 * Cloudflare. Por eso el firewall del VPS solo debe aceptar los rangos de Cloudflare (Fase 6).
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim().length > 0) return cfIp.trim();
  return req.ip ?? req.socket.remoteAddress ?? 'desconocida';
}
```

Run: `pnpm test -- client-ip` → PASS.

- [ ] **Step 7: `src/app.setup.ts`** — la config de la app vive acá para que `main.ts` **y los e2e** usen exactamente el mismo pipe y middlewares (regla anti-exploit: testear contra el objeto real).

```ts
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

export function configureApp(app: NestExpressApplication): void {
  // nginx corre en el mismo VPS: es el único proxy directo en el que confiamos.
  app.set('trust proxy', 'loopback');
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
```

- [ ] **Step 8: `src/main.ts`**

```ts
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('Catálogo Genérico API').setVersion('1').addCookieAuth('session').build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), {
      jsonDocumentUrl: 'api/docs-json',
    });
  }

  // 127.0.0.1: el app server nunca escucha en una interfaz pública; entra solo por nginx.
  await app.listen(Number(process.env.PORT ?? 3000), '127.0.0.1');
}

void bootstrap();
```

- [ ] **Step 9: Hooks de git versionados**

`.githooks/pre-commit` (guard rápido; bloquea `.env` y exime `*.example|*.sample|*.template`):

```sh
#!/bin/sh
blocked=$(git diff --cached --name-only --diff-filter=ACM | grep -E '(^|/)\.env($|\.)' | grep -Ev '\.(example|sample|template)$')
if [ -n "$blocked" ]; then
  echo "BLOQUEADO: no se versionan archivos .env:"; echo "$blocked"; exit 1
fi
```

`.githooks/pre-push` (solo la suite de seguridad, lista explícita):

```sh
#!/bin/sh
tests=$(grep -Ev '^\s*(#|$)' .githooks/security-tests.txt | tr '\n' ' ')
[ -z "$tests" ] && exit 0
pnpm jest --config ./test/jest-e2e.json --runInBand $tests
```

`.githooks/security-tests.txt`: empieza con un comentario `# un path de spec por línea`. Se va llenando en cada tarea de seguridad.

```powershell
git config core.hooksPath .githooks
```

- [ ] **Step 10: Verificar** — `pnpm start:dev` arranca; `curl http://127.0.0.1:3000/api` responde (404 o hello está bien); `pnpm test` verde; `pnpm lint` verde.

- [ ] **Step 11: Commit** (si autorizado) — `chore: scaffold de la API con config base, IP real y hooks`

---

### Task 1.2: Prisma + schema completo

**Files:**
- Create: `prisma/schema.prisma`, `src/prisma/prisma.module.ts`, `src/prisma/prisma.service.ts`
- Create: `src/prisma/connection-retry.ts`, `src/prisma/connection-retry.spec.ts`
- Create: `test/jest-e2e.json` (ajustar), `test/utils/test-app.ts`, `test/utils/reset-db.ts`

- [ ] **Step 1: Context7** — consultar Prisma (`/prisma/prisma`): generator actual, config, `$transaction` interactiva, `Decimal`. Mirar cómo está montado en `calc3d-api` y replicar lo que funcione.

- [ ] **Step 2: Instalar** — `pnpm add @prisma/client` · `pnpm add -D prisma`

- [ ] **Step 3: `prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum OrderStatus {
  PENDING
  CONFIRMED
  CANCELLED
}

enum StockMovementReason {
  INITIAL
  ORDER_CONFIRMED
  ORDER_REVERTED
  MANUAL_ADJUST
}

model AdminUser {
  id             String          @id @default(cuid())
  email          String          @unique
  passwordHash   String
  name           String
  active         Boolean         @default(true)
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt
  stockMovements StockMovement[]
}

/// Fila única (id = 1). Todo lo que varía por cliente y no es secreto vive acá.
model StoreSettings {
  id                      Int      @id @default(1)
  storeName               String   @default("Mi Catálogo")
  description             String   @default("")
  logoUrl                 String?
  faviconUrl              String?
  ogImageUrl              String?
  colorPrimary            String   @default("#111827")
  colorAccent             String   @default("#2563eb")
  colorBackground         String   @default("#ffffff")
  fontFamily              String   @default("inter")
  radius                  String   @default("md")
  whatsappNumber          String   @default("")
  whatsappMessageTemplate String   @default("Hola! Quiero confirmar mi pedido {codigo}:\n{items}\nTotal: {total}")
  instagramUrl            String?
  address                 String?
  currencyCode            String   @default("USD")
  currencySymbol          String   @default("$")
  currencyDecimals        Int      @default(2)
  /// Locale BCP 47 para formatear números/dinero (separadores). Ej: es-CO, es-VE, es-MX
  locale                  String   @default("es-CO")
  timezone                String   @default("UTC")
  requireCustomerData     Boolean  @default(true)
  maxItemsPerOrder        Int      @default(30)
  maxQtyPerItem           Int      @default(50)
  lowStockThreshold       Int      @default(3)
  updatedAt               DateTime @updatedAt
}

model Category {
  id          String    @id @default(cuid())
  name        String
  slug        String    @unique
  description String?
  imageUrl    String?
  sortOrder   Int       @default(0)
  active      Boolean   @default(true)
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  products    Product[]
}

model Product {
  id          String           @id @default(cuid())
  name        String
  slug        String           @unique
  description String           @default("")
  basePrice   Decimal          @db.Decimal(12, 2)
  categoryId  String
  category    Category         @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  active      Boolean          @default(false)
  featured    Boolean          @default(false)
  sortOrder   Int              @default(0)
  /// 0 a 2 ejes. Ej: ["Color", "Peso"]
  optionNames String[]
  /// Ficha técnica libre: [{ "label": "Material", "value": "PLA" }] (máx. 20)
  attributes  Json             @default("[]")
  createdAt   DateTime         @default(now())
  updatedAt   DateTime         @updatedAt
  images      ProductImage[]
  variants    ProductVariant[]

  @@index([categoryId, active])
}

model ProductImage {
  id              String   @id @default(cuid())
  productId       String
  product         Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  url             String
  thumbUrl        String
  storageKey      String
  thumbStorageKey String
  alt             String?
  sortOrder       Int      @default(0)
  createdAt       DateTime @default(now())

  @@index([productId, sortOrder])
}

model ProductVariant {
  id            String          @id @default(cuid())
  productId     String
  product       Product         @relation(fields: [productId], references: [id], onDelete: Cascade)
  /// Misma longitud que product.optionNames. Producto simple: []
  optionValues  String[]
  /// Derivado de optionValues (ver buildOptionKey). Garantiza unicidad de la combinación.
  optionKey     String
  sku           String?
  priceOverride Decimal?        @db.Decimal(12, 2)
  stock         Int             @default(0)
  active        Boolean         @default(true)
  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt
  orderItems    OrderItem[]
  movements     StockMovement[]

  @@unique([productId, optionKey])
}

model Banner {
  id         String   @id @default(cuid())
  imageUrl   String
  storageKey String
  linkUrl    String?
  title      String?
  sortOrder  Int      @default(0)
  active     Boolean  @default(true)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
}

model Order {
  id            String          @id @default(cuid())
  code          String          @unique
  status        OrderStatus     @default(PENDING)
  customerName  String?
  customerPhone String?
  total         Decimal         @db.Decimal(12, 2)
  clientIp      String
  confirmedAt   DateTime?
  cancelledAt   DateTime?
  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt
  items         OrderItem[]
  movements     StockMovement[]

  @@index([status, createdAt])
  @@index([confirmedAt])
}

model OrderItem {
  id           String          @id @default(cuid())
  orderId      String
  order        Order           @relation(fields: [orderId], references: [id], onDelete: Cascade)
  variantId    String?
  variant      ProductVariant? @relation(fields: [variantId], references: [id], onDelete: SetNull)
  /// Snapshots: las estadísticas históricas no cambian al editar/archivar productos.
  productId    String
  productName  String
  categoryName String
  variantLabel String
  unitPrice    Decimal         @db.Decimal(12, 2)
  quantity     Int
  lineTotal    Decimal         @db.Decimal(12, 2)

  @@index([orderId])
}

model StockMovement {
  id          String              @id @default(cuid())
  variantId   String
  variant     ProductVariant      @relation(fields: [variantId], references: [id], onDelete: Cascade)
  delta       Int
  reason      StockMovementReason
  orderId     String?
  order       Order?              @relation(fields: [orderId], references: [id], onDelete: SetNull)
  adminUserId String?
  adminUser   AdminUser?          @relation(fields: [adminUserId], references: [id], onDelete: SetNull)
  note        String?
  createdAt   DateTime            @default(now())

  @@index([variantId, createdAt])
}
```

- [ ] **Step 4: Migración inicial + CHECK de stock**

```powershell
pnpm prisma migrate dev --name init
pnpm prisma migrate dev --create-only --name stock_no_negativo
```

Editar el `migration.sql` recién creado de `stock_no_negativo`:

```sql
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_stock_no_negativo" CHECK ("stock" >= 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_quantity_positiva" CHECK ("quantity" > 0);
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_fila_unica" CHECK ("id" = 1);
```

Luego `pnpm prisma migrate dev`. El CHECK es la última red: si algún bug de la app intentara dejar stock negativo, la BD lo rechaza.

- [ ] **Step 5: Test que falla — retry de conexión** (`src/prisma/connection-retry.spec.ts`)

```ts
import { withConnectionRetry } from './connection-retry';

const prismaError = (code: string) => Object.assign(new Error(code), { code });

describe('withConnectionRetry', () => {
  it('reintenta errores de conexión y devuelve el resultado', async () => {
    const op = jest.fn().mockRejectedValueOnce(prismaError('P1017')).mockResolvedValueOnce('ok');
    await expect(withConnectionRetry(op, { attempts: 3, baseDelayMs: 1 })).resolves.toBe('ok');
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('NO reintenta errores de lógica/query', async () => {
    const op = jest.fn().mockRejectedValue(prismaError('P2002'));
    await expect(withConnectionRetry(op, { attempts: 3, baseDelayMs: 1 })).rejects.toMatchObject({ code: 'P2002' });
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('se rinde tras agotar los intentos', async () => {
    const op = jest.fn().mockRejectedValue(prismaError('P1001'));
    await expect(withConnectionRetry(op, { attempts: 3, baseDelayMs: 1 })).rejects.toMatchObject({ code: 'P1001' });
    expect(op).toHaveBeenCalledTimes(3);
  });
});
```

- [ ] **Step 6: Implementar** (`src/prisma/connection-retry.ts`)

```ts
const CONNECTION_ERROR_CODES = new Set(['P1001', 'P1002', 'P1017']);

interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
}

const isConnectionError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error &&
  CONNECTION_ERROR_CODES.has(String((error as { code: unknown }).code));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reintenta SOLO fallos transitorios de conexión (la BD cerró un socket inactivo, se reinició...).
 * PROHIBIDO usarlo dentro de una transacción abierta o envolviendo una escritura no idempotente:
 * riesgo de doble escritura. Usarlo en lecturas públicas y en el health check.
 */
export async function withConnectionRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, baseDelayMs = 200 } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isConnectionError(error) || attempt >= attempts) throw error;
      await wait(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}
```

- [ ] **Step 7: `PrismaService` + `PrismaModule` global** — `PrismaService extends PrismaClient implements OnModuleInit`; `onModuleInit` hace `await withConnectionRetry(() => this.$connect())`. `PrismaModule` con `@Global()` exportando `PrismaService`.

- [ ] **Step 8: Utilidades e2e**

`test/utils/test-app.ts` — crea la app real con `configureApp` (mismo pipe que producción):

```ts
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

export async function createTestApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}
```

`test/utils/reset-db.ts` — `TRUNCATE` de todas las tablas con `RESTART IDENTITY CASCADE` y re-crea la fila `StoreSettings` id=1. Debe **negarse a correr** si `DATABASE_URL` no contiene `_test` (protege la BD de desarrollo):

```ts
if (!process.env.DATABASE_URL?.includes('_test')) {
  throw new Error('reset-db solo corre contra una base *_test');
}
```

`test/jest-e2e.json`: agregar `"setupFiles": ["<rootDir>/utils/load-test-env.ts"]` que pisa `process.env.DATABASE_URL = process.env.DATABASE_URL_TEST` antes de cargar la app. Script en `package.json`: `"test:e2e:prepare": "prisma migrate deploy"` ejecutado con la URL de test.

- [ ] **Step 9: Verificar** — `pnpm test` verde; la app arranca y conecta.
- [ ] **Step 10: Commit** — `feat: schema de Prisma, retry de conexión y utilidades e2e`

---

### Task 1.3: Auth (login por cookie) — seguridad #13

**Files:**
- Create: `src/auth/auth.module.ts`, `auth.controller.ts`, `auth.service.ts`, `dto/login.dto.ts`, `session-cookie.ts`
- Create: `src/common/throttle/real-ip-throttler.guard.ts`
- Create: `prisma/seed.ts`
- Test: `test/security/auth.e2e-spec.ts`

- [ ] **Step 1: Test que falla** (`test/security/auth.e2e-spec.ts`). Casos (todos contra la app real de `createTestApp`, usando `supertest`):
  1. Login correcto → `200`, `Set-Cookie` con `session=`, `HttpOnly`, `SameSite=Lax`; el body **no** contiene `passwordHash`.
  2. Password incorrecta → `401` con mensaje exacto `Credenciales inválidas`.
  3. Email inexistente → `401` con **el mismo** mensaje (no revela si el email existe).
  4. Usuario `active: false` → `401`, mismo mensaje.
  5. Body con campo extra (`{ email, password, role: 'master' }`) → `400`.
  6. **#13:** 5 intentos fallidos y el 6º → `429`.
  7. **#14:** 5 fallos con header `cf-connecting-ip: 203.0.113.1` y luego un intento con `cf-connecting-ip: 203.0.113.2` → **no** es `429` (cada IP real tiene su cupo).
  8. `POST /api/auth/logout` limpia la cookie.

  Setup: `resetDb()` + crear un `AdminUser` con `argon2.hash('Secreta123!')`.

- [ ] **Step 2:** Correr → FAIL. Agregar el path a `.githooks/security-tests.txt`.

- [ ] **Step 3: Throttler por IP real** (`src/common/throttle/real-ip-throttler.guard.ts`)

```ts
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { getClientIp } from '../http/client-ip';

@Injectable()
export class RealIpThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Request): Promise<string> {
    return Promise.resolve(getClientIp(req));
  }
}
```

Registrar `ThrottlerModule.forRoot` en `AppModule` con un límite por defecto holgado (p. ej. 120/min) y `RealIpThrottlerGuard` como `APP_GUARD`. En login: `@Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })`. (Verificar en Context7 la firma vigente de `@Throttle` y `getTracker`.)

- [ ] **Step 4: `AuthService.login`** — buscar por email normalizado (`trim().toLowerCase()`); si no existe, **igual** ejecutar un `argon2.verify` contra un hash dummy constante (evita timing attack que revele emails); si falla cualquier cosa → `UnauthorizedException('Credenciales inválidas')`. Firmar JWT `{ sub: user.id }`.

- [ ] **Step 5: Cookie** (`src/auth/session-cookie.ts`)

```ts
import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'session';

export const sessionCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax',
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
});
```

- [ ] **Step 6: Seed** (`prisma/seed.ts`) — `upsert` de `StoreSettings` id=1 y del admin con `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`. Si `SEED_ADMIN_PASSWORD` está vacío o tiene < 10 caracteres → abortar con mensaje claro. Nunca loguear la password.

- [ ] **Step 7:** Correr e2e → PASS.
- [ ] **Step 8: Commit** — `feat(auth): login por cookie httpOnly con rate limit por IP real`

---

### Task 1.4: Guard global + `@Public()` — seguridad #6

**Files:**
- Create: `src/auth/jwt-cookie.guard.ts`, `src/auth/public.decorator.ts`, `src/auth/current-admin.decorator.ts`
- Modify: `src/app.module.ts`, `src/auth/auth.controller.ts`
- Test: `test/security/public-routes.e2e-spec.ts`

- [ ] **Step 1: Test que falla** (`test/security/public-routes.e2e-spec.ts`)

```ts
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import request from 'supertest';
import { IS_PUBLIC_KEY } from '../../src/auth/public.decorator';
import { createTestApp } from '../utils/test-app';

/**
 * LISTA CERRADA de rutas sin autenticación. Si este test falla porque agregaste una ruta
 * @Public(), preguntate si de verdad debe ser pública ANTES de sumarla acá.
 */
const ALLOWED_PUBLIC_ROUTES = [
  'POST auth/login',
  'POST auth/logout',
  'GET health',
].sort();

describe('Rutas públicas (lista cerrada)', () => {
  it('solo las rutas de la allowlist están marcadas @Public()', async () => {
    const app = await createTestApp();
    const discovery = app.get(DiscoveryService);
    const scanner = new MetadataScanner();
    const reflector = app.get(Reflector);
    const found: string[] = [];

    for (const wrapper of discovery.getControllers()) {
      const { instance, metatype } = wrapper;
      if (!instance || !metatype) continue;
      const base = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
      for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
        const handler = instance[name];
        const method = Reflect.getMetadata(METHOD_METADATA, handler);
        if (method === undefined) continue;
        const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
        if (!isPublic) continue;
        const path = [base, String(Reflect.getMetadata(PATH_METADATA, handler) ?? '')]
          .filter((part) => part && part !== '/').join('/');
        found.push(`${RequestMethod[method]} ${path}`);
      }
    }

    expect(found.sort()).toEqual(ALLOWED_PUBLIC_ROUTES);
    await app.close();
  });

  it('una ruta no pública sin cookie responde 401', async () => {
    const app = await createTestApp();
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await app.close();
  });

  it('un JWT firmado con otro secreto responde 401', async () => {
    // firmar con 'otro-secreto' usando jsonwebtoken/JwtService y mandar como cookie session
  });
});
```

Completar el tercer caso con un `JwtService` instanciado con secreto distinto. Agregar el path a `security-tests.txt`. La allowlist **crece en las fases 2, 3 y 6** (cada tarea que abre una ruta pública lo indica).

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: Implementar**

```ts
// src/auth/public.decorator.ts
import { SetMetadata } from '@nestjs/common';
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
```

`JwtCookieGuard` (`CanActivate`): si `reflector.getAllAndOverride(IS_PUBLIC_KEY, [handler, class])` → `true`. Si no: leer `req.cookies[SESSION_COOKIE]`, `jwtService.verifyAsync`, cargar `AdminUser` por `sub`, exigir `active === true`, colgar `req.admin = { id, email, name }`. Cualquier fallo → `UnauthorizedException('Sesión inválida o expirada')`. Registrar como `APP_GUARD` **después** del throttler.

`@CurrentAdmin()` param decorator que devuelve `req.admin`. `GET /api/auth/me` lo usa.

- [ ] **Step 4:** PASS. Correr toda la suite de seguridad.
- [ ] **Step 5: Commit** — `feat(auth): guard global con opt-out @Public y allowlist testeada`

---

### Task 1.5: Settings + health — seguridad #12

**Files:**
- Create: `src/settings/settings.module.ts`, `settings.service.ts`, `settings.admin.controller.ts`, `settings.public.controller.ts`, `dto/update-settings.dto.ts`, `public-settings.mapper.ts`
- Create: `src/health/health.controller.ts`
- Test: `test/security/public-settings.e2e-spec.ts`, `test/settings.e2e-spec.ts`

- [ ] **Step 1: Test de seguridad que falla** — `GET /api/public/settings` devuelve **exactamente** estas claves (usar `expect(Object.keys(body).sort()).toEqual([...])`): `address, colorAccent, colorBackground, colorPrimary, currencyCode, currencyDecimals, currencySymbol, description, faviconUrl, fontFamily, instagramUrl, locale, logoUrl, ogImageUrl, radius, requireCustomerData, storeName, whatsappNumber`. **No** debe traer `maxItemsPerOrder`, `maxQtyPerItem`, `lowStockThreshold`, `whatsappMessageTemplate`, `timezone`, `id`, `updatedAt`. Sumar `GET public/settings` a la allowlist de la Task 1.4.

- [ ] **Step 2: Mapper explícito** (`public-settings.mapper.ts`) — una función `toPublicSettings(settings): PublicSettingsDto` que **enumera campo por campo** (nunca `...spread` ni `omit`): un campo nuevo en el modelo no se filtra al público por accidente.

- [ ] **Step 3: `UpdateSettingsDto`** — validaciones que además protegen la inyección de la Fase 6:
  - `colorPrimary|colorAccent|colorBackground`: `@Matches(/^#[0-9a-fA-F]{6}$/)`
  - `fontFamily`: `@IsIn(['inter', 'poppins', 'dm-sans', 'playfair', 'system'])`
  - `radius`: `@IsIn(['none', 'sm', 'md', 'lg', 'full'])`
  - `whatsappNumber`: `@Matches(/^\+[1-9][0-9]{7,14}$/)` (E.164)
  - `currencyDecimals`: `@IsIn([0, 2])` · `currencyCode`: `@Length(3, 3)` · `currencySymbol`: `@Length(1, 4)`
  - `locale`: validador custom que prueba `Intl.NumberFormat.supportedLocalesOf(value).length === 1`
  - `timezone`: validador custom que prueba `new Intl.DateTimeFormat('es', { timeZone: value })` en try/catch
  - `maxItemsPerOrder`: `@IsInt() @Min(1) @Max(100)` · `maxQtyPerItem`: `@IsInt() @Min(1) @Max(1000)` · `lowStockThreshold`: `@IsInt() @Min(0) @Max(1000)`
  - `logoUrl|faviconUrl|ogImageUrl`: deben empezar con `R2_PUBLIC_URL` (validador custom `IsStorageUrl`, reutilizado en Fase 2)
  - `whatsappMessageTemplate`: `@MaxLength(1000)`; `storeName`: `@Length(1, 80)`; `description`: `@MaxLength(300)`
  - Todos `@IsOptional()` (PUT parcial).

- [ ] **Step 4: `SettingsService`** — `get()` con caché en memoria (invalida en `update()`); lo consumen `orders`, `stats` y `og`. `get()` envuelto en `withConnectionRetry`.

- [ ] **Step 5: Health** — `GET /api/health` `@Public()`: `withConnectionRetry(() => prisma.$queryRaw\`SELECT 1\`)`; responde `{ status: 'ok' }` o `503` `{ status: 'db_down' }`. No expone versión ni detalles.

- [ ] **Step 6: e2e funcional** — `PUT /api/admin/settings` sin cookie → 401; con cookie y color inválido (`red`) → 400; válido → 200 y `GET public/settings` refleja el cambio.

- [ ] **Step 7:** Toda la suite verde. `pnpm lint` verde.
- [ ] **Step 8: Commit** — `feat(settings): configuración de tienda con proyección pública explícita`

---

### Cierre de la Fase 1

- [ ] Suite de seguridad completa en verde (`sh .githooks/pre-push` o el comando jest equivalente).
- [ ] Crear `catalogo-generico/CLAUDE.md` con: qué es el proyecto, estructura de carpetas, comandos (`dev`, `test`, `test:e2e`, `prisma migrate`, `seed`), la regla de oro de la plantilla, y "rutas públicas: lista cerrada en `test/security/public-routes.e2e-spec.ts`".
- [ ] `/code-review` sobre el diff de la fase.
