// Separador invisible: un valor escrito por el admin no puede contenerlo, así que
// ["a / b"] y ["a", "b"] nunca producen la misma clave.
const SEPARATOR = '';

/** Normalización de comparación. La web (generate-variants) debe usar exactamente la misma. */
export const normalizeOptionValue = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** Clave única de una combinación dentro de un producto (columna ProductVariant.optionKey). */
export const buildOptionKey = (optionValues: string[]): string =>
  optionValues.length === 0 ? 'default' : optionValues.map(normalizeOptionValue).join(SEPARATOR);

/** Texto legible de la variante, tal como lo escribió el admin: "Rojo / 1 kg". */
export const buildVariantLabel = (optionValues: string[]): string =>
  optionValues.length === 0 ? 'Único' : optionValues.map((value) => value.trim()).join(' / ');
