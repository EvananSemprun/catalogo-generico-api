import type { Preset, PresetProduct } from './types.js';

const COLORS = ['Negro', 'Blanco', 'Rojo', 'Azul'];

/** Color × Peso: la bobina chica (250 g) tiene precio propio. */
const colorAndWeight = (stock: (color: string) => number, smallPrice: string) =>
  COLORS.flatMap((color) => [
    { values: [color, '1 kg'], stock: stock(color) },
    { values: [color, '250 g'], stock: stock(color) + 4, price: smallPrice },
  ]);

const colorOnly = (stock: (color: string) => number) => COLORS.map((color) => ({ values: [color], stock: stock(color) }));

const specs = (extruder: string, bed: string) => [
  { label: 'Diámetro', value: '1,75 mm' },
  { label: 'Tolerancia', value: '± 0,02 mm' },
  { label: 'Temp. extrusor', value: extruder },
  { label: 'Temp. cama', value: bed },
];

const products: PresetProduct[] = [
  {
    name: 'PLA Premium',
    category: 'PLA',
    basePrice: '85000',
    featured: true,
    description: 'El filamento de todos los días: fácil de imprimir, buen acabado y colores firmes.',
    optionNames: ['Color', 'Peso'],
    attributes: specs('190–220 °C', '50–60 °C'),
    variants: colorAndWeight((c) => (c === 'Azul' ? 0 : 12), '28000'),
    swatch: '#0f766e',
  },
  {
    name: 'PLA Silk Metalizado',
    category: 'PLA',
    basePrice: '110000',
    featured: true,
    description: 'Brillo sedoso tipo metal. Ideal para figuras y piezas decorativas.',
    optionNames: ['Color'],
    attributes: specs('200–230 °C', '55–60 °C'),
    variants: colorOnly(() => 6),
    swatch: '#b45309',
  },
  {
    name: 'PLA Mate',
    category: 'PLA',
    basePrice: '90000',
    description: 'Acabado mate que disimula las capas. Perfecto para prototipos que se muestran.',
    optionNames: ['Color'],
    attributes: specs('190–220 °C', '50–60 °C'),
    variants: colorOnly((c) => (c === 'Rojo' ? 2 : 8)),
    swatch: '#57534e',
  },
  {
    name: 'PETG Transparente',
    category: 'PETG',
    basePrice: '95000',
    description: 'Resistente al impacto y a la humedad. Para piezas funcionales y recipientes.',
    optionNames: ['Color'],
    attributes: specs('230–250 °C', '70–80 °C'),
    variants: colorOnly(() => 7),
    swatch: '#0369a1',
  },
  {
    name: 'PETG Industrial',
    category: 'PETG',
    basePrice: '120000',
    description: 'Mayor rigidez térmica. Para soportes, carcasas y piezas mecánicas.',
    optionNames: ['Color'],
    attributes: specs('235–255 °C', '75–85 °C'),
    variants: colorOnly(() => 0),
    swatch: '#1e3a8a',
  },
  {
    name: 'TPU 95A Flexible',
    category: 'Flexibles',
    basePrice: '140000',
    description: 'Elástico y resistente a la abrasión: fundas, juntas y ruedas.',
    optionNames: ['Color'],
    attributes: specs('210–230 °C', '40–60 °C'),
    variants: colorOnly(() => 4),
    swatch: '#7c3aed',
  },
  {
    name: 'Kit de muestras PLA (10 colores)',
    category: 'PLA',
    basePrice: '45000',
    description: 'Diez tramos de 5 metros para probar colores antes de comprar el rollo completo.',
    optionNames: [],
    attributes: [{ label: 'Contenido', value: '10 × 5 m' }],
    variants: [{ values: [], stock: 15 }],
    swatch: '#db2777',
  },
];

export const filamentos: Preset = {
  settings: {
    storeName: 'Filamentos del Norte',
    description: 'Filamento para impresión 3D con envío en el día. Elige material, color y peso.',
    colorPrimary: '#0f766e',
    colorAccent: '#f59e0b',
    colorBackground: '#faf8f5',
    fontFamily: 'dm-sans',
    radius: 'md',
    currencyCode: 'COP',
    currencySymbol: '$',
    currencyDecimals: 0,
    locale: 'es-CO',
    timezone: 'America/Bogota',
    whatsappNumber: '+573001234567',
    phoneCountryCode: '57',
  },
  categories: ['PLA', 'PETG', 'Flexibles'],
  products,
};
