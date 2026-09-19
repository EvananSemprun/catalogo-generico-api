// PM2: proceso de la API en el VPS. `pm2 start ecosystem.config.cjs && pm2 save`
// .cjs porque el proyecto es ESM ("type": "module") y PM2 lee su config con require().
module.exports = {
  apps: [
    {
      // Un nombre por cliente: catalogo-<cliente>-api (varios clientes pueden compartir VPS).
      name: 'catalogo-api',
      script: 'dist/main.js',
      cwd: __dirname,
      // UNA sola instancia a propósito: el rate limiter y la caché de configuración viven en
      // memoria. Para cluster, primero mover el throttler a Redis (ver CLAUDE.md, límites conocidos).
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '400M',
      // El resto de la configuración sale del .env del servidor (nunca de este archivo).
      env: { NODE_ENV: 'production' },
      time: true,
      // Si la BD no responde al arrancar, la API arranca igual (/api/health da 503): no hace falta
      // que PM2 reintente en bucle. Estos límites evitan un bucle si algo más falla al iniciar.
      min_uptime: '10s',
      max_restarts: 10,
      restart_delay: 3000,
    },
  ],
};
