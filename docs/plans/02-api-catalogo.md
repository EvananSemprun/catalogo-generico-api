# Fase 2 — API del catálogo

> Leer primero [`00-indice.md`](00-indice.md). Spec: §4, §5, §7. Requiere Fase 1 completa.

**Entrega:** el admin puede gestionar categorías, productos con variantes, ficha técnica, imágenes (R2)
y banners por API; el público puede leer el catálogo sin ver stock.

Rutas relativas a `catalogo-generico-api/`.

---

### Task 2.1: Utilidades compartidas del catálogo (lógica pura)

**Files:**
- Create: `src/common/slug/slugify.ts` + `.spec.ts`
- Create: `src/products/variants/option-key.ts` + `.spec.ts`
- Create: `src/products/variants/validate-variants.ts` + `.spec.ts`

- [ ] **Step 1: Tests que fallan**

```ts
// slugify.spec.ts
import { slugify } from './slugify';
describe('slugify', () => {
  it.each([
    ['Lentes de Sol Aviador', 'lentes-de-sol-aviador'],
    ['  Filamento PLA+ 1.75mm  ', 'filamento-pla-1-75mm'],
    ['Ñandú Óptica', 'nandu-optica'],
    ['---', 'item'],
  ])('%s → %s', (input, expected) => expect(slugify(input)).toBe(expected));
});
```

```ts
// option-key.spec.ts
import { buildOptionKey, buildVariantLabel } from './option-key';
describe('buildOptionKey', () => {
  it('normaliza mayúsculas, acentos y espacios', () => {
    expect(buildOptionKey([' Rojo ', '1 KG'])).toBe(buildOptionKey(['rojo', '1 kg']));
  });
  it('el orden importa (los ejes son posicionales)', () => {
    expect(buildOptionKey(['rojo', 'azul'])).not.toBe(buildOptionKey(['azul', 'rojo']));
  });
  it('producto simple → clave fija', () => expect(buildOptionKey([])).toBe('default'));
});
describe('buildVariantLabel', () => {
  it('une con " / "', () => expect(buildVariantLabel(['Rojo', '1 kg'])).toBe('Rojo / 1 kg'));
  it('producto simple → "Único"', () => expect(buildVariantLabel([])).toBe('Único'));
});
```

```ts
// validate-variants.spec.ts
import { validateVariants } from './validate-variants';
const v = (optionValues: string[]) => ({ optionValues });
describe('validateVariants', () => {
  it('acepta producto simple con una variante sin opciones', () =>
    expect(validateVariants([], [v([])])).toEqual([]));
  it('exige al menos una variante', () =>
    expect(validateVariants([], [])).toContain('El producto necesita al menos una variante'));
  it('rechaza más de 2 ejes', () =>
    expect(validateVariants(['A', 'B', 'C'], [v(['1', '2', '3'])])).toContain('Se permiten como máximo 2 opciones por producto'));
  it('rechaza valores que no calzan con los ejes', () =>
    expect(validateVariants(['Color'], [v(['Rojo', '1kg'])])).toContain('Cada variante debe tener un valor por cada opción'));
  it('rechaza combinaciones duplicadas', () =>
    expect(validateVariants(['Color'], [v(['Rojo']), v([' rojo '])])).toContain('Hay variantes repetidas: Rojo'));
  it('rechaza valores vacíos', () =>
    expect(validateVariants(['Color'], [v([' '])])).toContain('Los valores de las opciones no pueden estar vacíos'));
  it('producto simple no admite más de una variante', () =>
    expect(validateVariants([], [v([]), v([])])).toContain('Un producto sin opciones solo puede tener una variante'));
});
```

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: Implementar**

```ts
// slugify.ts
export function slugify(input: string): string {
  const slug = input
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'item';
}
```

```ts
// option-key.ts
const SEPARATOR = '';
const normalize = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');

export const buildOptionKey = (optionValues: string[]): string =>
  optionValues.length === 0 ? 'default' : optionValues.map(normalize).join(SEPARATOR);

export const buildVariantLabel = (optionValues: string[]): string =>
  optionValues.length === 0 ? 'Único' : optionValues.map((value) => value.trim()).join(' / ');
```

```ts
// validate-variants.ts
import { buildOptionKey, buildVariantLabel } from './option-key';

export const MAX_OPTION_NAMES = 2;
export const MAX_VARIANTS = 100;

/** Devuelve la lista de errores en español (vacía = válido). Lógica pura, sin BD. */
export function validateVariants(optionNames: string[], variants: { optionValues: string[] }[]): string[] {
  const errors: string[] = [];
  if (optionNames.length > MAX_OPTION_NAMES) errors.push('Se permiten como máximo 2 opciones por producto');
  if (variants.length === 0) errors.push('El producto necesita al menos una variante');
  if (variants.length > MAX_VARIANTS) errors.push(`Se permiten como máximo ${MAX_VARIANTS} variantes`);
  if (optionNames.length === 0 && variants.length > 1) errors.push('Un producto sin opciones solo puede tener una variante');
  if (variants.some((variant) => variant.optionValues.length !== optionNames.length)) {
    errors.push('Cada variante debe tener un valor por cada opción');
  }
  if (variants.some((variant) => variant.optionValues.some((value) => value.trim() === ''))) {
    errors.push('Los valores de las opciones no pueden estar vacíos');
  }
  const seen = new Set<string>();
  for (const variant of variants) {
    const key = buildOptionKey(variant.optionValues);
    if (seen.has(key)) errors.push(`Hay variantes repetidas: ${buildVariantLabel(variant.optionValues)}`);
    seen.add(key);
  }
  return errors;
}
```

- [ ] **Step 4:** PASS. **Commit** — `feat(products): utilidades puras de slug y variantes`

---

### Task 2.2: Categorías (CRUD admin)

**Files:** `src/categories/{categories.module,categories.admin.controller,categories.service}.ts`, `dto/{create,update}-category.dto.ts` · Test: `test/categories.e2e-spec.ts`

**Contrato** (todas bajo guard global; controller `@Controller('admin/categories')`):

| Método | Ruta | Comportamiento |
|---|---|---|
| GET | `/` | Todas, orden `sortOrder, name`, con `_count.products` |
| POST | `/` | Crea. `slug` = `slugify(name)`; si choca, sufijo `-2`, `-3`… |
| PATCH | `/:id` | Parcial. Cambiar `name` **no** cambia el `slug` (los links compartidos no se rompen); `slug` editable explícito con validación `^[a-z0-9-]+$` |
| PATCH | `/reorder` | `{ ids: string[] }` → asigna `sortOrder` por posición, en una transacción |
| DELETE | `/:id` | Si tiene productos → `409` `No se puede borrar una categoría con productos. Desactivala o mové los productos.` |

DTO: `name` `@Length(1,60)`, `description?` `@MaxLength(300)`, `imageUrl?` `IsStorageUrl`, `active?` `@IsBoolean`.

- [ ] **Step 1:** e2e que falla: crear → listar → slug duplicado genera sufijo → renombrar conserva slug → borrar con productos da 409 → `reorder` persiste → todo sin cookie da 401.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS.
- [ ] **Step 5: Commit** — `feat(categories): CRUD administrable con slugs estables`

---

### Task 2.3: Productos + variantes + ficha técnica (CRUD admin)

**Files:** `src/products/{products.module,products.admin.controller,products.service}.ts`, `dto/{create-product,update-product,variant-input,attribute}.dto.ts` · Test: `test/products.e2e-spec.ts`

**DTOs**

```ts
export class AttributeDto {
  @IsString() @Length(1, 40) label!: string;
  @IsString() @Length(1, 120) value!: string;
}

export class VariantInputDto {
  @IsOptional() @IsString() id?: string;                       // presente = variante existente
  @IsArray() @ArrayMaxSize(2) @IsString({ each: true }) @MaxLength(40, { each: true }) optionValues!: string[];
  @IsOptional() @IsString() @MaxLength(40) sku?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999) priceOverride?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) initialStock?: number;  // SOLO al crear la variante
  @IsOptional() @IsBoolean() active?: boolean;
}

export class CreateProductDto {
  @IsString() @Length(1, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999) basePrice!: number;
  @IsString() categoryId!: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() featured?: boolean;
  @IsArray() @ArrayMaxSize(2) @IsString({ each: true }) @Length(1, 30, { each: true }) optionNames!: string[];
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => AttributeDto) attributes!: AttributeDto[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => VariantInputDto) variants!: VariantInputDto[];
}
```

`UpdateProductDto = PartialType(CreateProductDto)` + `slug?` (`^[a-z0-9-]+$`).

**Reglas del servicio** (cada una con su caso e2e):
1. `validateVariants(optionNames, variants)`; si hay errores → `400` con la lista.
2. **Crear:** transacción → `Product` + variantes (con `optionKey`) + un `StockMovement{ reason: INITIAL, delta: initialStock, adminUserId }` por cada variante con `initialStock > 0`.
3. **Actualizar variantes** (si viene `variants`), en transacción:
   - con `id` → actualiza `optionValues/optionKey/sku/priceOverride/active`. **`initialStock` se ignora** para variantes existentes: el stock solo cambia por `/admin/stock/adjust` (Fase 3). Test: mandar `initialStock: 999` a una variante existente y comprobar que el stock no cambió.
   - sin `id` y su `optionKey` coincide con una variante inactiva → la **reactiva** (no duplica).
   - sin `id` y nueva → crea (+ movimiento `INITIAL`).
   - variantes existentes que **no vinieron** → `active = false` (nunca `delete`).
   - un `id` que pertenece a **otro** producto → `400` (no permitir mover variantes ajenas).
4. Cambiar `optionNames` exige mandar `variants` en el mismo request (si no → `400`), para que no queden valores huérfanos.
5. **Activar** (`active: true`) exige ≥ 1 imagen y ≥ 1 variante activa → si no, `400` `Para publicar el producto necesita al menos una imagen y una variante activa`. (Por eso `active` nace `false`: el flujo es crear → subir imágenes → publicar.)
6. **DELETE `/:id`:** si algún `OrderItem.productId` lo referencia → `409` `El producto tiene pedidos; desactivalo en lugar de borrarlo`. Si no, borra producto + imágenes (y sus objetos en R2 vía `StorageService`).
7. `GET /` (admin): paginado `page/pageSize` (máx. 100), filtros `categoryId`, `active`, `q` (contains insensitive en `name`), `lowStock=true`. Devuelve stock total y nº de variantes. `GET /:id`: completo, **con** stock.

- [ ] **Step 1:** e2e que falla cubriendo las 7 reglas + 401 sin cookie.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS.
- [ ] **Step 5: Commit** — `feat(products): CRUD con variantes, ficha técnica y stock inicial auditado`

---

### Task 2.4: Imágenes (sharp + R2) — seguridad #10

**Files:**
- Create: `src/images/storage/storage.service.ts` (interfaz + token), `r2-storage.service.ts`, `memory-storage.service.ts`
- Create: `src/images/image-processor.ts` + `.spec.ts`, `src/images/is-storage-url.validator.ts`
- Create: `src/images/images.module.ts`, `product-images.controller.ts`, `uploads.controller.ts`
- Create: `test/fixtures/` (`foto.jpg` real pequeña, `falso.jpg` = HTML renombrado, `vector.svg`)
- Test: `test/security/image-upload.e2e-spec.ts`

- [ ] **Step 1: Context7** — AWS SDK v3 `@aws-sdk/client-s3` (`PutObjectCommand`, `DeleteObjectCommand`) y docs de R2 (endpoint S3, `region: 'auto'`). `sharp` (`limitInputPixels`, `rotate`, `webp`).
- [ ] **Step 2:** `pnpm add sharp @aws-sdk/client-s3` · `pnpm add -D @types/multer`

- [ ] **Step 3: Test unitario que falla** (`image-processor.spec.ts`): (a) un JPEG real → devuelve `full` y `thumb` cuyo `sharp(x).metadata().format === 'webp'`, `full.width <= 1200`, `thumb.width <= 400`; (b) un buffer de HTML → lanza `BadRequestException`; (c) un SVG → lanza (formato no permitido); (d) el resultado **no** conserva EXIF (`metadata().exif === undefined`).

- [ ] **Step 4: Implementar** (`src/images/image-processor.ts`)

```ts
import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_INPUT_PIXELS = 50_000_000; // frena bombas de descompresión

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
}

@Injectable()
export class ImageProcessor {
  async process(input: Buffer): Promise<ProcessedImage> {
    const format = await this.detectFormat(input);
    if (!format || !ALLOWED_FORMATS.has(format)) {
      throw new BadRequestException('Formato no permitido. Subí una imagen JPG, PNG o WebP.');
    }
    try {
      // .rotate() aplica la orientación EXIF; re-encodear a WebP descarta el resto de los metadatos.
      const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
      const [full, thumb] = await Promise.all([
        base.clone().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
        base.clone().resize({ width: 400, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
      ]);
      return { full, thumb };
    } catch {
      throw new BadRequestException('No se pudo procesar la imagen. Probá con otro archivo.');
    }
  }

  /** El formato sale del CONTENIDO (lo decodifica sharp), nunca del Content-Type ni de la extensión. */
  private async detectFormat(input: Buffer): Promise<string | undefined> {
    try {
      return (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
    } catch {
      return undefined;
    }
  }
}
```

- [ ] **Step 5: Storage**

```ts
// storage.service.ts
export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');
export interface StorageService {
  put(key: string, body: Buffer, contentType: string): Promise<string>; // devuelve URL pública
  delete(key: string): Promise<void>;
}
```

`R2StorageService`: `S3Client({ region: 'auto', endpoint: \`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com\`, credentials })`; `put` hace `PutObjectCommand` con `CacheControl: 'public, max-age=31536000, immutable'` y devuelve `${R2_PUBLIC_URL}/${key}`. `delete` no lanza si el objeto no existe (loguea warning). `MemoryStorageService` (Map) para tests. `ImagesModule` provee `STORAGE_SERVICE` con `useClass` según `NODE_ENV === 'test'`.

Keys generadas en servidor: `` `${folder}/${createId()}.webp` `` y `` `${folder}/${createId()}-thumb.webp` `` — **nunca** se usa el nombre de archivo del usuario.

- [ ] **Step 6: Endpoints**
  - `POST /api/admin/products/:productId/images` — `FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } })`. Máx. 10 imágenes por producto (`400` si excede). Crea `ProductImage` con `sortOrder` al final.
  - `PATCH /api/admin/products/:productId/images/reorder` `{ ids }` · `PATCH .../images/:id` `{ alt }` · `DELETE .../images/:id` (borra ambos objetos de R2; si era la última imagen de un producto activo → lo desactiva y lo informa en la respuesta).
  - `POST /api/admin/uploads?purpose=banner|logo|category|og` — mismo pipeline (banner: ancho 1600); devuelve `{ url, storageKey }` para guardarlo luego en la entidad.
  - `IsStorageUrl`: validador de class-validator; la URL debe empezar con `${R2_PUBLIC_URL}/`. Impide que el admin (o quien robe su sesión) plante URLs externas arbitrarias en el catálogo.
  - Filtro de excepción: el error de multer por tamaño (`LIMIT_FILE_SIZE`) se traduce a `400` `La imagen supera el máximo de 8 MB`.

- [ ] **Step 7: Test de seguridad que falla → pasa** (`test/security/image-upload.e2e-spec.ts`): sin cookie → 401; `falso.jpg` (HTML) con `Content-Type: image/jpeg` → 400; `vector.svg` → 400; buffer de 9 MB → 400; `foto.jpg` → 201 y la key guardada termina en `.webp` y **no** contiene el nombre original. Agregar a `security-tests.txt`.

- [ ] **Step 8: Commit** — `feat(images): subida validada por contenido, re-encode a WebP y storage en R2`

---

### Task 2.5: Banners (CRUD admin)

**Files:** `src/banners/*` · Test: `test/banners.e2e-spec.ts`

Contrato: `GET/POST/PATCH/:id/DELETE/:id` + `PATCH /reorder` bajo `admin/banners`. DTO: `imageUrl` + `storageKey` (de `/admin/uploads?purpose=banner`, `IsStorageUrl`), `title?` `@MaxLength(80)`, `linkUrl?` — **solo** rutas internas (`@Matches(/^\/[^/]/)`, p. ej. `/p/lentes-aviador` o `/?categoria=pla`) para que un banner no pueda sacar al visitante a un sitio externo. Máx. 8 banners. `DELETE` borra el objeto en R2.

- [ ] e2e que falla → implementar → PASS → **Commit** — `feat(banners): carrusel administrable`

---

### Task 2.6: Endpoints públicos del catálogo — seguridad #11

**Files:** `src/public-catalog/{public-catalog.module,public-catalog.controller,public-catalog.service,public-product.mapper}.ts` · Test: `test/security/public-catalog.e2e-spec.ts`

- [ ] **Step 1: Test de seguridad que falla**
  1. `GET /api/public/products` y `GET /api/public/products/:slug`: serializar la respuesta a string y afirmar que **no** contiene las claves `"stock"`, `"sku"`, `"storageKey"`, `"thumbStorageKey"`.
  2. Producto `active: false` → no aparece en el listado y su slug da `404`.
  3. Producto de categoría inactiva → tampoco aparece.
  4. Variante inactiva → no aparece en el detalle.
  5. Variante con `stock: 0` → aparece con `available: false`.
  6. `pageSize=9999` → se recorta a 48.
  7. `q` con `%` y `_` no rompe ni actúa como comodín fuera de lo esperado.
  Sumar a la allowlist: `GET public/banners`, `GET public/categories`, `GET public/products`, `GET public/products/:slug`. Agregar a `security-tests.txt`.

- [ ] **Step 2: Mapper explícito** (`public-product.mapper.ts`)

```ts
export interface PublicVariant {
  id: string;
  optionValues: string[];
  price: string;          // precio efectivo como string decimal
  available: boolean;     // NUNCA la cantidad
}

export interface PublicProductDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: { name: string; slug: string };
  optionNames: string[];
  attributes: { label: string; value: string }[];
  images: { url: string; thumbUrl: string; alt: string | null }[];
  variants: PublicVariant[];
  priceFrom: string;
  hasPriceRange: boolean;
  available: boolean;
}
```

`toPublicVariant(variant, basePrice)`: `price = (variant.priceOverride ?? basePrice).toFixed(2)`, `available = variant.active && variant.stock > 0`. Enumerar campo por campo, sin spread. El listado devuelve una versión resumida: `id, slug, name, thumbUrl, priceFrom, hasPriceRange, available, categorySlug, featured`.

- [ ] **Step 3: Servicio** — lecturas envueltas en `withConnectionRetry`. Listado: `where: { active: true, category: { active: true } }`, filtros `category` (slug), `q`, `sort` ∈ `featured|price_asc|price_desc|newest` (`@IsIn`), `page`, `pageSize` (`@Max(48)`). `GET public/categories`: activas con ≥ 1 producto activo. `GET public/banners`: activos ordenados. Header `Cache-Control: public, max-age=30` en las lecturas públicas (Cloudflare absorbe los picos cuando se viraliza un link).

- [ ] **Step 4:** PASS. Suite de seguridad completa en verde.
- [ ] **Step 5: Commit** — `feat(public): lectura pública del catálogo sin exponer inventario`

---

### Cierre de la Fase 2
- [ ] Suite de seguridad en verde · `pnpm lint` · actualizar `CLAUDE.md` (variables R2, fixtures) · `/code-review` del diff.
- [ ] Prueba manual con R2 real: subir una imagen desde Swagger (`/api/docs`) y abrir la URL pública. (Necesita que el usuario complete las variables `R2_*` en su `.env`.)
