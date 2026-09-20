# Deploy en un VPS (PM2 + nginx + Cloudflare)

Una tienda = una base de datos, un proceso de PM2, un bloque de nginx y un dominio. Varias tiendas
pueden compartir el mismo VPS (cada una con su puerto: 3000, 3001, ...).

> Para dar de alta un cliente nuevo seguí primero `../docs/NUEVO-CLIENTE.md` (en este mismo repo);
> esta guía es la parte del servidor.

## 1. Requisitos del VPS (una sola vez)

Ubuntu 24.04 o similar:

```bash
sudo apt update && sudo apt install -y nginx postgresql ufw git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm install -g pnpm pm2
pm2 startup systemd   # y ejecutar el comando que imprime (PM2 arranca con el servidor)
```

## 2. Firewall — PRIMERO SSH, después lo demás

Si activás el firewall sin permitir SSH, te quedás afuera del servidor.

```bash
sudo ufw allow OpenSSH
# HTTPS solo desde Cloudflare: nadie puede saltearse el CDN pegándole a la IP del servidor
for ip in $(curl -s https://www.cloudflare.com/ips-v4) $(curl -s https://www.cloudflare.com/ips-v6); do
  sudo ufw allow from "$ip" to any port 443 proto tcp
done
sudo ufw default deny incoming
sudo ufw enable
sudo ufw status numbered
```

Verificar que Node y Postgres NO escuchen hacia afuera (deben decir `127.0.0.1`):

```bash
sudo ss -tlnp | grep -E ':(3000|5432)'
```

## 3. Base de datos

```bash
sudo -u postgres psql -c "CREATE USER tienda WITH PASSWORD 'UNA-CONTRASEÑA-LARGA';"
sudo -u postgres psql -c "CREATE DATABASE tienda OWNER tienda;"
```

Un usuario por tienda, dueño solo de su base.

## 4. Código y configuración

```bash
sudo mkdir -p /srv/tienda && sudo chown $USER /srv/tienda && cd /srv/tienda
git clone <repo-api-del-cliente> catalogo-generico-api
git clone <repo-web-del-cliente> catalogo-generico-web
cp catalogo-generico-api/.env.example catalogo-generico-api/.env
nano catalogo-generico-api/.env
```

En el `.env` del servidor:

| Variable | Valor en producción |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `3000` (otro si hay varias tiendas en el VPS) |
| `DATABASE_URL` | `postgresql://tienda:...@localhost:5432/tienda?schema=public` |
| `JWT_SECRET` | nuevo, NUNCA reutilizado entre tiendas: `openssl rand -base64 48` |
| `COOKIE_SECURE` | `true` (la API no arranca en producción sin esto) |
| `R2_*` | credenciales del bucket de ESTA tienda |
| `WEB_DIST_PATH` | `/srv/tienda/catalogo-generico-web/dist` |
| `PUBLIC_BASE_URL` | `https://tienda.com` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | el primer admin (≥ 10 caracteres) |

`DATABASE_URL_TEST` no hace falta en el servidor.

## 5. Build y arranque

```bash
cd /srv/tienda/catalogo-generico-api
pnpm install --frozen-lockfile
pnpm build
pnpm prisma:deploy          # migraciones
pnpm seed                   # configuración + primer admin (idempotente)

cd ../catalogo-generico-web
pnpm install --frozen-lockfile
pnpm build                  # genera dist/ (lo sirve nginx y lo lee la API para la vista previa)

cd ../catalogo-generico-api
pm2 start ecosystem.config.cjs && pm2 save
curl -s http://127.0.0.1:3000/api/health   # {"status":"ok"}
```

Borrar `SEED_ADMIN_PASSWORD` del `.env` después del primer seed: ya no hace falta.

## 6. nginx

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/tienda.conf
sudo nano /etc/nginx/sites-available/tienda.conf   # TIENDA.COM, RUTA_WEB_DIST, certificados
sudo ln -s /etc/nginx/sites-available/tienda.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Certificado de origen: Cloudflare → SSL/TLS → Origin Server → Create certificate; guardar en
`/etc/ssl/cloudflare/`. En Cloudflare: SSL/TLS en **Full (strict)** y el registro DNS con el
proxy **activado** (nube naranja).

## 7. Verificación

- `https://tienda.com` abre el catálogo.
- Pegar el link en un chat de WhatsApp: tiene que verse el título, la descripción y la imagen.
  (WhatsApp cachea la vista previa: para probar cambios, agregá `?v=2` al link.)
- `https://tienda.com/admin` → login.
- Un pedido real de punta a punta y confirmarlo desde el admin.

## 8. Backups

Las imágenes ya viven en R2. La base, todos los días.

El cron corre con TU usuario de Linux, no con `tienda`: sin `-h 127.0.0.1`, `pg_dump` entra por
el socket local con autenticación `peer` y Postgres lo rechaza. Y como el cron no tiene a quién
pedirle la contraseña, va en `~/.pgpass` (solo legible por vos, si no Postgres lo ignora):

```bash
mkdir -p ~/backups
echo '127.0.0.1:5432:tienda:tienda:LA-CONTRASEÑA-DE-LA-BASE' >> ~/.pgpass
chmod 600 ~/.pgpass

# Probar A MANO antes de confiar en el cron: tiene que terminar sin pedir contraseña
pg_dump -h 127.0.0.1 -Fc -U tienda tienda > ~/backups/prueba.dump && ls -lh ~/backups/prueba.dump
rm ~/backups/prueba.dump

crontab -e
# 03:30 todos los días, se guardan 14 días
30 3 * * * pg_dump -h 127.0.0.1 -Fc -U tienda tienda > ~/backups/tienda-$(date +\%F).dump && find ~/backups -name 'tienda-*.dump' -mtime +14 -delete
```

Al día siguiente, comprobar que apareció el archivo del día y que no pesa 0 bytes
(`ls -lh ~/backups`). Un backup que nunca se revisó no es un backup.

Guardar una copia fuera del VPS (otro bucket de R2, por ejemplo). Restaurar:
`pg_restore -h 127.0.0.1 -c -U tienda -d tienda archivo.dump`.

## 9. Actualizar a una versión nueva

```bash
cd /srv/tienda/catalogo-generico-api && git pull && pnpm install --frozen-lockfile && pnpm build && pnpm prisma:deploy
cd ../catalogo-generico-web && git pull && pnpm install --frozen-lockfile && pnpm build
pm2 reload catalogo-api
```

## 10. "Se cae solo y se recupera"

Antes de tocar código, mirar:

```bash
pm2 logs catalogo-api --lines 200     # errores de la app
pm2 describe catalogo-api             # reinicios, memoria
journalctl -u postgresql --since "1 hour ago"
dmesg | grep -i -E 'killed|oom'       # ¿el sistema mató el proceso por memoria?
```

La API reintenta sola los cortes transitorios de la base y responde 503 (no 500) si sigue caída;
la web reintenta antes de mostrar un error.
