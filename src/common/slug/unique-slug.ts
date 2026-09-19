import { slugify } from './slugify.js';

const MAX_ATTEMPTS = 1000;

/**
 * Slug libre a partir de un texto: "pla", "pla-2", "pla-3"...
 * Hay una carrera posible entre dos altas simultáneas con el mismo nombre; la resuelve el
 * índice único de la BD (P2002 → 409 por el filtro global). Para un admin de una tienda es
 * un caso rarísimo y el reintento manual basta.
 */
export async function uniqueSlug(
  text: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(text);
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error(`No se encontró un slug libre para "${base}"`);
}
