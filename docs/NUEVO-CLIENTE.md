# Cliente nuevo: de cero a catálogo publicado

Objetivo: una tienda funcionando en menos de una hora, **sin tocar código**. Todo lo que cambia
entre clientes (nombre, colores, logo, WhatsApp, moneda, categorías, productos) se configura
desde el panel.

## 0. Antes de empezar (con el cliente)

- [ ] Nombre de la tienda y dominio (ej. `opticasolar.com`), comprado y agregado a Cloudflare.
- [ ] Número de WhatsApp donde recibe pedidos, en formato internacional (`+57...`).
- [ ] Logo (PNG con fondo transparente, idealmente) y 2 colores de marca.
- [ ] Moneda y país (define el formato de precios y la zona horaria).
- [ ] ¿Quiere pedir nombre y teléfono en cada pedido, o pedidos anónimos?
- [ ] Rubro con necesidades especiales que NO cubre la plantilla (ver "Fuera de alcance" en la
      spec: pagos online, envíos, graduación de lentes por pedido...). Si hay, se cotiza aparte.

## 1. Repos del cliente (5 min)

Cada cliente tiene **sus** repos, clonados de la plantilla. Clonar desde un **tag**, no desde
`main`, para saber exactamente qué versión tiene cada cliente.

```bash
git clone --branch v1.1.0 <repo-plantilla-api> cliente-api
cd cliente-api
git remote rename origin upstream          # la plantilla queda como "upstream"
git remote add origin <repo-privado-del-cliente-api>
git config core.hooksPath .githooks
# Antes del push: el pre-push corre la suite de seguridad, que necesita dependencias y una base de
# test. Copiar .env.example a .env con bases PROPIAS del cliente (p. ej. cliente_dev y
# cliente_test, nunca las de la plantilla) y un JWT_SECRET nuevo.
pnpm install                               # funciona aunque todavía no haya .env
pnpm prisma:deploy                         # crea y migra la base de desarrollo
git push -u origin HEAD:main
# lo mismo para la web (sin .env ni base: su pre-push no corre tests)
```

Los repos del cliente van **privados**: llevan la configuración de despliegue y la estructura de
la base. Esta documentación (`docs/`) vive dentro del repo de la API, así que viaja con el clon.

> Clonar desde un tag deja el clon en `detached HEAD`. Es normal: el `git push -u origin HEAD:main`
> de arriba crea la rama `main` del cliente a partir de esa versión exacta.

## 2. Infraestructura (15 min)

- [ ] **Base de datos** en el VPS: ver `DEPLOY.md` §3 (un usuario y una base por cliente).
- [ ] **Cloudflare R2**: crear un bucket `cliente-imagenes`, conectarle un dominio público
      (ej. `img.opticasolar.com`) y un **token con permiso SOLO sobre ese bucket**.
- [ ] **DNS**: registro `A` del dominio al VPS con proxy naranja; SSL en **Full (strict)**.

## 3. Deploy (15 min)

Seguir `deploy/DEPLOY.md` (en este repo) §4 a §7. Puntos que no se pueden saltear:

- `JWT_SECRET` **nuevo** para este cliente (`openssl rand -base64 48`). Nunca reutilizar el de
  otra tienda: con el mismo secreto, una sesión de una tienda serviría en la otra.
- `COOKIE_SECURE=true`.
- Un puerto propio en PM2 y un nombre de proceso propio (`catalogo-<cliente>-api`).

## 4. Catálogo de demostración (opcional, 2 min)

Para mostrarle la tienda al cliente antes de cargar sus productos reales:

```bash
pnpm seed:demo --preset=lentes       # o --preset=filamentos
```

Se niega a correr si la tienda ya tiene productos. Para empezar de cero después, borrar los
productos de demo desde el panel (o recrear la base antes de salir a producción).

## 5. Configuración desde el panel (15 min, idealmente con el cliente)

Entrar a `https://<dominio>/admin` con el usuario del seed:

1. **Configuración → Identidad**: nombre, descripción, logo, favicon, imagen para compartir
   (1200 × 630: es la que se ve al pegar el link en WhatsApp).
2. **Colores y estilo**: colores de marca (la vista previa avisa si el contraste es bajo),
   tipografía y bordes.
3. **Contacto**: WhatsApp (botón "Probar"), **código de país de los clientes** (ej. `57`: sin él,
   el botón "Escribirle" de cada pedido abre un número equivocado), Instagram, dirección.
4. **Pedidos y moneda**: pedir o no datos del cliente, mensaje de WhatsApp, moneda, formato de
   números, zona horaria, límites por pedido, umbral de stock bajo.
   - **Segunda moneda** (opcional): si los clientes piensan en otra moneda (ej. USD en una tienda
     que cobra en Bs), cargar nombre y tasa. Es solo de presentación: se cobra en la principal. La
     tasa la actualiza el dueño a mano; el Inicio del panel avisa si tiene más de 3 días.
   - **Rótulo de los adicionales** ("Filtros", "Extras"...), si la tienda los va a usar.
5. **Usuarios**: crear el usuario del cliente y **cambiar/desactivar** el del seed.
6. **Categorías** → **Adicionales** (opcional: opciones con precio que se suman al producto) →
   **Productos** (con variantes, imágenes y sus adicionales) → **Banners** (opcional).
   Si el dueño quiere ver ganancia y valor del inventario, carga el **costo** de cada variante en
   el editor (opcional; el cliente final nunca lo ve). Sin costos, el Inicio no muestra ese panel.

## 6. Prueba de fuego (5 min)

- [ ] Desde un teléfono: abrir el catálogo, agregar un producto, enviar el pedido → se abre
      WhatsApp con el mensaje armado y llega al número de la tienda.
- [ ] En el panel: el pedido aparece en Pendientes; confirmarlo → baja el stock; las
      estadísticas lo muestran. El botón "Escribirle" del pedido abre el chat de ese teléfono.
- [ ] Pegar el link del catálogo y el de un producto en un chat: se ve título, descripción e
      imagen.
- [ ] Entregarle al cliente: link del catálogo, link del panel y su usuario.

## 7. Traer mejoras de la plantilla

Cuando la plantilla saca una versión nueva (bug corregido, función nueva):

```bash
git fetch upstream --tags
git merge v1.1.0            # el tag nuevo
pnpm install && pnpm build && pnpm prisma:deploy
```

y actualizar el servidor (`DEPLOY.md` §9).

### Para que esto no duela: dónde SÍ y dónde NO personalizar

| Sí (sin conflictos al actualizar) | No (conflictos garantizados) |
|---|---|
| Todo lo que se configura en el panel | Editar archivos de la plantilla "un poquito" |
| Archivos **nuevos** del cliente (un módulo, una página) | Cambiar reglas de negocio de la base |
| Variables del `.env` | Hardcodear el nombre, colores o datos del cliente |

Si un cliente necesita algo que la plantilla no tiene y le serviría a otros, se hace **en la
plantilla** (con sus tests) y se trae con un merge. Si es exclusivo de ese cliente, va en
archivos nuevos de su repo.

## 8. Si el cliente pide quedarse con el código

Puede pasar: el cliente quiere el código de SU tienda. Lo que se entrega es su instancia, no tu
plantilla. Antes de darle acceso al repo o un paquete:

```bash
git remote remove upstream     # si no, se lleva el camino a tu plantilla y a las mejoras de otros clientes
git remote -v                  # comprobar que solo queda origin (o ninguno)
```

- Revisar que no viaje ningún `.env` ni credencial (los repos ya los ignoran; si le pasas una
  carpeta comprimida en vez del repo, el `.env` SÍ está en el disco: sacarlo a mano).
- Rotar lo que él ya no debería compartir contigo ni con otras tiendas: `JWT_SECRET`, el token de
  R2 y la contraseña de la base son de esa tienda y de nadie más.
- Dejar por escrito qué se lleva: su código y sus datos. La plantilla y las mejoras futuras siguen
  siendo tuyas, y él ya no las recibe salvo que lo acuerden aparte.

## 9. Costos recurrentes por cliente (para cotizar)

| Concepto | Costo aproximado |
|---|---|
| VPS compartido entre varias tiendas (2 GB RAM) | USD 6–12 / mes, dividido entre las tiendas |
| VPS dedicado a un cliente | USD 6–12 / mes |
| Dominio | USD 10–15 / año |
| Cloudflare (plan Free) | USD 0 |
| Cloudflare R2 | USD 0 hasta 10 GB y 1 M de subidas/mes (un catálogo típico usa < 1 GB) |
| WhatsApp | USD 0 (links wa.me; no usa la API paga de WhatsApp Business) |

Más tus horas de alta (esta guía) y de soporte.
