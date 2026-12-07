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
