import { buildOptionKey, buildVariantLabel, normalizeOptionValue } from './option-key.js';

export const MAX_OPTION_NAMES = 2;
export const MAX_VARIANTS = 100;

/**
 * Reglas de forma de las variantes de un producto. Lógica pura, sin BD.
 * Devuelve la lista de errores en español (vacía = válido).
 */
export function validateVariants(
  optionNames: string[],
  variants: { optionValues: string[] }[],
): string[] {
  const errors: string[] = [];

  if (optionNames.length > MAX_OPTION_NAMES) {
    errors.push('Se permiten como máximo 2 opciones por producto');
  }
  if (new Set(optionNames.map(normalizeOptionValue)).size !== optionNames.length) {
    errors.push('Los nombres de las opciones no se pueden repetir');
  }
  if (variants.length === 0) errors.push('El producto necesita al menos una variante');
  if (variants.length > MAX_VARIANTS) {
    errors.push(`Se permiten como máximo ${MAX_VARIANTS} variantes`);
  }
  if (optionNames.length === 0 && variants.length > 1) {
    errors.push('Un producto sin opciones solo puede tener una variante');
  }
  if (variants.some((variant) => variant.optionValues.length !== optionNames.length)) {
    errors.push('Cada variante debe tener un valor por cada opción');
  }
  if (variants.some((variant) => variant.optionValues.some((value) => value.trim() === ''))) {
    errors.push('Los valores de las opciones no pueden estar vacíos');
  }

  const seen = new Set<string>();
  for (const variant of variants) {
    const key = buildOptionKey(variant.optionValues);
    if (seen.has(key)) {
      errors.push(`Hay variantes repetidas: ${buildVariantLabel(variant.optionValues)}`);
    }
    seen.add(key);
  }
  return errors;
}
