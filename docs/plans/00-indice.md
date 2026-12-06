# Catálogo Genérico — Plan de implementación (índice)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plantilla de catálogo web administrable (productos con variantes, imágenes, stock, pedidos por WhatsApp y estadísticas) que se clona por cliente sin cambios de código.

**Architecture:** Dos repos independientes dentro de `catalogo-generico/`: una API NestJS + Prisma + Postgres y una SPA React + Vite. La web consume la API bajo el mismo dominio (nginx enruta `/api`); los tipos de la web se generan desde el OpenAPI de la API. Todo lo que varía por cliente vive en `StoreSettings` (BD) y `.env`.

**Tech Stack:** NestJS · Prisma · PostgreSQL · argon2 · sharp · Cloudflare R2 (S3 SDK) · React · Vite · Tailwind · shadcn/ui · TanStack Query · zustand · sonner · Jest · Vitest · Playwright · PM2 · nginx · Cloudflare.

**Spec:** [`../specs/2026-09-18-catalogo-generico-design.md`](../specs/2026-09-18-catalogo-generico-design.md) — leerla completa antes de empezar. Si el plan y la spec se contradicen, **gana la spec** y se avisa al usuario.

---

## ⚠️ Ajustes descubiertos al ejecutar (leer antes de cualquier fase)

La Fase 1 reveló diferencias con lo que asume este plan. **El código de las fases 2 y 3 debe
adaptarse así** (sintaxis, no comportamiento). Detalle completo en `../../CLAUDE.md`:

| El plan dice | La realidad (Nest 12 / Prisma 7) |
|---|---|
| Jest, `jest.fn()`, `jest-e2e.json` | **Vitest**: `vi.fn()`, `vitest.config.e2e.ts`. Correr con `pnpm vitest run --config ./vitest.config.e2e.ts <spec>` |
| Imports `from './x'` | ESM: `from './x.js'` |
| `import { Prisma, PrismaClient } from '@prisma/client'` | `from '../generated/prisma/client.js'` |
| `resetDb(prisma)` | `resetDb(app)` |
| Errores de conexión `P1001/P1002/P1017` | Además `P2010` + `meta.driverAdapterError.cause.kind` (ver `connection-retry.ts`) |
| ESLint | oxlint |
| Respuestas tipadas con `interface` | Clases en `*.view.ts` + plugin de Swagger: sin eso `openapi.json` no documenta respuestas y la web no tiene tipos |
| Fase 4: tipos desde `../catalogo-generico-api/openapi.json` | Igual, pero regenerar antes con `pnpm openapi:export` en la API. Los schemas se llaman como las clases view (`components['schemas']['PublicProductDetail']`) |

## Fases

| # | Archivo | Entrega (probable por separado) | Depende de |
|---|---|---|---|
| 1 | [`01-api-base.md`](01-api-base.md) | API arranca; login; settings; guard global; hooks | — |
| 2 | [`02-api-catalogo.md`](02-api-catalogo.md) | CRUD categorías/productos/variantes/imágenes/banners + endpoints públicos | 1 |
| 3 | [`03-api-pedidos-stock-stats.md`](03-api-pedidos-stock-stats.md) | Pedido público, confirmación transaccional, stock, estadísticas | 2 |
| 4 | [`04-web-publico.md`](04-web-publico.md) | Catálogo, producto, carrito, envío por WhatsApp | 3 |
| 5 | [`05-web-admin.md`](05-web-admin.md) | Admin completo | 3 (paralelizable con 4 tras la Task 4.1–4.3) |
| 6 | [`06-og-deploy-plantilla.md`](06-og-deploy-plantilla.md) | Open Graph, deploy, smoke e2e, guía de cliente nuevo, presets demo | 4 y 5 |
| 7 | [`07-v1.1-segunda-moneda-adicionales.md`](07-v1.1-segunda-moneda-adicionales.md) | v1.1.0: segunda moneda de presentación con tasa manual y adicionales con precio por producto | 1 a 6 |

## Convenciones obligatorias (aplican a TODAS las tareas)

1. **Idioma:** mensajes de error, textos de UI y comentarios en español. Identificadores de código en inglés.
2. **Versiones:** NO instalar versiones de memoria. Antes de cada fase, consultar **Context7** para la librería que se va a configurar (NestJS, Prisma, Tailwind, shadcn/ui, TanStack Query, AWS SDK v3). Como referencia de un setup que ya funciona en esta PC: `..\..\calculadora 3d\calc3d-api` y `..\..\calculadora 3d\calc3d-web` (pnpm, Node ≥ 20). Si el código de este plan no compila contra la versión actual de una librería, **adaptar la sintaxis, no el comportamiento**.
3. **Gestor de paquetes:** pnpm. Shell: PowerShell (`$env:VAR`, no `&&`).
4. **TDD:** test primero, verlo fallar, implementar, verlo pasar. En superficie sensible (todo `orders`, `auth`, `images`, DTOs públicos) el test **ejecuta el ataque** contra el pipe/controller real — nunca un mock del `ValidationPipe`.
5. **e2e contra Postgres real.** Nada de mocks de Prisma en e2e: la concurrencia de stock solo se prueba contra la BD. BD de test: `catalogo_test` (ver Task 1.2).
6. **Commits:** cada tarea termina en un punto de commit. **Al iniciar la sesión de ejecución, preguntar UNA vez al usuario si autoriza commits por tarea.** Sin autorización: no commitear (dejar los cambios en el working tree). Nunca `--no-verify`, nunca push sin que lo pida.
7. **`.env`:** nunca se versiona ni se edita por iniciativa propia. Las variables nuevas se agregan a `.env.example` y se le avisa al usuario que las copie a su `.env`.
8. **Dependencias:** solo las listadas en la spec §7 y en cada fase. Cualquier otra: avisar y justificar antes de instalar.
9. **Regla de oro de la plantilla:** nada de lógica por rubro en código. Si hace falta un dato por cliente → `StoreSettings` o `.env`.
10. **Al terminar cada fase:** suite de seguridad en verde + actualizar `catalogo-generico/CLAUDE.md` con comandos/convenciones nuevas + `/code-review` sobre el diff de la fase.

## Mapa de cobertura spec → plan

| Spec | Tarea(s) |
|---|---|
| §3 Estructura | 1.1, 4.1 |
| §4 Modelo de datos | 1.2 |
| §5 API pública | 1.5, 2.6 · admin: 2.1–2.5, 3.4–3.6 |
| §6 Flujo del pedido | 3.1–3.4 |
| §7 Imágenes | 2.4 |
| §8 Auth | 1.3, 1.4 |
| §9 Estadísticas | 3.6 |
| §10 Frontend público / admin / theming | 4.2–4.7 / 5.1–5.8 / 4.3 |
| §11 Open Graph | 6.1 |
| §12 Suite anti-exploit #1–#5 | 3.2 · #6: 1.4 · #7–#9: 3.4 · #10: 2.4 · #11: 2.6 · #12: 1.5 · #13: 1.3 · #14: 1.4 · #15: 6.1 |
| §13 Producción | 1.1 (IP, retry, bind), 6.2 |
| §14 Cliente nuevo | 6.4 |
| §16 Testing | todas + 6.3 (Playwright) |
