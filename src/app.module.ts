import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, minutes } from '@nestjs/throttler';
import { AddonsModule } from './addons/addons.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JwtCookieGuard } from './auth/jwt-cookie.guard.js';
import { BannersModule } from './banners/banners.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { RealIpThrottlerGuard } from './common/throttle/real-ip-throttler.guard.js';
import { validateEnv } from './config/env.validation.js';
import { HealthController } from './health/health.controller.js';
import { VersionController } from './version/version.controller.js';
import { ImagesModule } from './images/images.module.js';
import { OgModule } from './og/og.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { PublicCatalogModule } from './public-catalog/public-catalog.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StatsModule } from './stats/stats.module.js';
import { StockModule } from './stock/stock.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Límite general holgado; las rutas sensibles (login, pedidos) lo ajustan con @Throttle.
    ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 120 }]),
    PrismaModule,
    StorageModule,
    ImagesModule,
    AuthModule,
    SettingsModule,
    CategoriesModule,
    AddonsModule,
    ProductsModule,
    BannersModule,
    PublicCatalogModule,
    OrdersModule,
    StockModule,
    StatsModule,
    UsersModule,
    OgModule,
  ],
  controllers: [HealthController, VersionController],
  // El orden importa: primero el rate limit (frena fuerza bruta antes de tocar la BD),
  // después la sesión.
  providers: [
    { provide: APP_GUARD, useClass: RealIpThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtCookieGuard },
  ],
})
export class AppModule {}
