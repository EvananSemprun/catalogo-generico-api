/** Configuración visible para cualquiera (proyección explícita en public-settings.mapper.ts). */
export class PublicSettings {
  storeName: string;
  description: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  colorPrimary: string;
  colorAccent: string;
  colorBackground: string;
  fontFamily: string;
  radius: string;
  whatsappNumber: string;
  /** Código de país (sin +) de los teléfonos de los clientes. Null = no se completa. */
  phoneCountryCode: string | null;
  instagramUrl: string | null;
  address: string | null;
  currencyCode: string;
  currencySymbol: string;
  currencyDecimals: number;
  /** Segunda moneda de PRESENTACIÓN. Activa solo con nombre y tasa > 0. */
  secondaryCurrencyName: string | null;
  /** Unidades de la segunda moneda por 1 de la base, como string decimal (ej: "36.5"). */
  secondaryCurrencyRate: string | null;
  secondaryCurrencyDecimals: number;
  /** Cuándo cambió la tasa por última vez (lo fija el servidor). */
  secondaryRateUpdatedAt: Date | null;
  /** Rótulo que ve el comprador sobre el selector de adicionales ("Filtros", "Extras"). */
  addonsLabel: string;
  locale: string;
  requireCustomerData: boolean;
}

/** Configuración completa para el admin (incluye límites internos y plantilla del mensaje). */
export class AdminSettings extends PublicSettings {
  id: number;
  whatsappMessageTemplate: string;
  timezone: string;
  maxItemsPerOrder: number;
  maxQtyPerItem: number;
  lowStockThreshold: number;
  updatedAt: Date;
}
