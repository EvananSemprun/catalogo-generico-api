import { slugify } from './slugify.js';

describe('slugify', () => {
  it.each([
    ['Lentes de Sol Aviador', 'lentes-de-sol-aviador'],
    ['  Filamento PLA+ 1.75mm  ', 'filamento-pla-1-75mm'],
    ['Ñandú Óptica', 'nandu-optica'],
    ['PETG — Transparente', 'petg-transparente'],
    ['---', 'item'],
    ['', 'item'],
  ])('%s → %s', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('recorta a 80 caracteres sin dejar un guion final', () => {
    const slug = slugify(`${'a'.repeat(79)} b`);
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });
});
