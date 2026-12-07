import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * La plantilla le habla al usuario de "tú", nunca de "vos": se clona para tiendas de distintos
 * países y el voseo suena ajeno fuera del Río de la Plata. Los mensajes de error de la API, los
 * presets de demo y las guías para el dueño llegan a personas: este test recorre sus textos (sin
 * comentarios de código) y falla si reaparece una forma de voseo ("Confirmá", "podés", "vos").
 * La web tiene su gemelo en `src/test/no-voseo.test.ts`.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const SCANNED = ['src', 'prisma', 'scripts', 'test', 'deploy', 'docs/NUEVO-CLIENTE.md'];
const SKIP = /node_modules|[\\/]generated[\\/]|[\\/]migrations[\\/]|no-voseo\.spec\.ts$/;

/** Palabras agudas que NO son voseo. Sumar acá solo palabras del español general. */
const ALLOWED = new Set([
  'acá', 'además', 'ahí', 'allá', 'allí', 'aquí', 'así', 'atrás', 'bebé', 'café', 'caché',
  'degradé', 'demás', 'después', 'detrás', 'esté', 'está', 'francés', 'inglés', 'interés', 'jamás',
  'japonés', 'josé', 'más', 'menú', 'país', 'portugués', 'quizás', 'qué', 'también', 'través',
]);
const PRONOUNS = new Set(['vos', 'sos']);
/**
 * Futuros irregulares ("podrá", "habrá"): nunca son voseo. Los regulares ("será", "cancelará") se
 * escriben igual que un imperativo voseante ("Esperá"): esos van uno por uno en ALLOWED.
 */
const FUTURE = /(dr|br)á$/u;

function voseoWords(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  return (code.match(/\p{L}+/gu) ?? []).filter((word) => {
    const w = word.toLowerCase();
    if (PRONOUNS.has(w)) return true;
    if (w.length < 3 || ALLOWED.has(w) || w.endsWith('ías')) return false;
    const imperative = /[áéí]$/u.test(w) && !FUTURE.test(w);
    const present = /(ás|és|ís)$/u.test(w);
    return imperative || present;
  });
}

function filesUnder(entry: string): string[] {
  const full = path.join(ROOT, entry);
  if (SKIP.test(full)) return [];
  if (statSync(full).isDirectory()) return readdirSync(full).flatMap((f) => filesUnder(path.join(entry, f)));
  return /\.(ts|md)$/.test(full) ? [full] : [];
}

describe('textos sin voseo', () => {
  it('detecta las formas de voseo y respeta las palabras comunes', () => {
    expect(voseoWords('Confirmá el pedido. Elegí un color. Si querés, podés guardarlo vos.')).toEqual([
      'Confirmá', 'Elegí', 'querés', 'podés', 'vos',
    ]);
    expect(voseoWords('Esperá unos minutos. Usá solo letras.')).toEqual(['Esperá', 'Usá']);
    expect(voseoWords('Está en la caché, después podrá verse. También en inglés. Días.')).toEqual([]);
    expect(voseoWords('// Confirmá en un comentario\nconst url = "https://wa.me"')).toEqual([]);
  });

  it('ningún texto de la API, los presets ni las guías usa voseo', () => {
    const offenders = SCANNED.flatMap(filesUnder).flatMap((file) =>
      voseoWords(readFileSync(file, 'utf8')).map((w) => `${path.relative(ROOT, file)}: ${w}`),
    );
    expect(offenders).toEqual([]);
  });
});
