import type { StoreSettings } from '../generated/prisma/client.js';
import type { PublicSettings } from './settings.view.js';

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
    locale: settings.locale,
    requireCustomerData: settings.requireCustomerData,
  };
}
