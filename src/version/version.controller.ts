import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createRequire } from 'node:module';
import { VersionInfo } from './version.view.js';

/**
 * Para saber qué versión de la plantilla corre cada tienda sin entrar por SSH. Exige sesión
 * (el guard global): al público no le sirve y le ahorra pistas a quien busca fallas conocidas.
 *
 * `../../package.json` vale igual desde `src/version/` que desde `dist/version/`.
 */
const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

@ApiTags('versión')
@Controller('version')
export class VersionController {
  @Get()
  get(): VersionInfo {
    return { api: version };
  }
}
