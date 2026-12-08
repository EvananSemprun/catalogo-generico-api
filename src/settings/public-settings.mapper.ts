import type { StoreSettings } from '../generated/prisma/client.js';
import type { AdminSettings, PublicSettings } from './settings.view.js';

/** La tasa sale SIEMPRE como string decimal (nunca un objeto Decimal ni un number). */
const rateToString = (settings: StoreSettings): string | null =>
  settings.secondaryCurrencyRate?.toFixed() ?? null;

/**
 * Proyección pública CAMPO POR CAMPO, a propósito sin spread ni omit: un campo nuevo en
 * StoreSettings no llega al público hasta que alguien lo agregue acá conscientemente.
 */
export function toPublicSettings(settings: StoreSettings): PublicSettings {
  return {
    storeName: settings.storeName,
    description: settings.description,
    logoUrl: settings.logoUrl,
    faviconUrl: settings.faviconUrl,
    ogImageUrl: settings.ogImageUrl,
    colorPrimary: settings.colorPrimary,
    colorAccent: settings.colorAccent,
    colorBackground: settings.colorBackground,
    fontFamily: settings.fontFamily,
    radius: settings.radius,
    whatsappNumber: settings.whatsappNumber,
    phoneCountryCode: settings.phoneCountryCode,
    instagramUrl: settings.instagramUrl,
    address: settings.address,
    currencyCode: settings.currencyCode,
    currencySymbol: settings.currencySymbol,
    currencyDecimals: settings.currencyDecimals,
    secondaryCurrencyName: settings.secondaryCurrencyName,
    secondaryCurrencyRate: rateToString(settings),
    secondaryCurrencyDecimals: settings.secondaryCurrencyDecimals,
    secondaryRateUpdatedAt: settings.secondaryRateUpdatedAt,
    addonsLabel: settings.addonsLabel,
    locale: settings.locale,
    requireCustomerData: settings.requireCustomerData,
  };
}

/** Vista del admin: todos los campos (es su propia configuración), con la tasa como string. */
export function toAdminSettings(settings: StoreSettings): AdminSettings {
  return { ...settings, secondaryCurrencyRate: rateToString(settings) };
}
