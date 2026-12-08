/** Catálogo de demostración para mostrarle la plantilla a un cliente de un rubro (sin tocar código). */
export interface Preset {
  settings: {
    storeName: string;
    description: string;
    colorPrimary: string;
    colorAccent: string;
    colorBackground: string;
    fontFamily: 'inter' | 'poppins' | 'dm-sans' | 'playfair' | 'system';
    radius: 'none' | 'sm' | 'md' | 'lg' | 'full';
    currencyCode: string;
    currencySymbol: string;
    currencyDecimals: 0 | 2;
    locale: string;
    timezone: string;
    whatsappNumber: string;
    phoneCountryCode: string;
    /** Cómo se llaman los adicionales en esta tienda (si no, el default de la BD). */
    addonsLabel?: string;
  };
  categories: string[];
  /** Adicionales con precio de la demo, en orden. Sin ellos la función queda apagada. */
  addons?: { name: string; price: string }[];
  products: PresetProduct[];
}

export interface PresetProduct {
  name: string;
  category: string;
  basePrice: string;
  description: string;
  featured?: boolean;
  optionNames: string[];
  attributes: { label: string; value: string }[];
  variants: { values: string[]; stock: number; price?: string }[];
  /** Nombres de `Preset.addons` que se ofrecen con este producto. */
  addons?: string[];
  /** Color del placeholder de la imagen de demo. */
  swatch: string;
}
