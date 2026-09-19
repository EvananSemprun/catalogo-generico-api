import { buildOptionKey, buildVariantLabel } from './option-key.js';

describe('buildOptionKey', () => {
  it('normaliza mayúsculas, acentos y espacios', () => {
    expect(buildOptionKey([' Rojo ', '1  KG'])).toBe(buildOptionKey(['rojo', '1 kg']));
    expect(buildOptionKey(['Café'])).toBe(buildOptionKey(['cafe']));
  });

  it('el orden importa (los ejes son posicionales)', () => {
    expect(buildOptionKey(['rojo', 'azul'])).not.toBe(buildOptionKey(['azul', 'rojo']));
  });

  it('no confunde valores que contienen el separador visual', () => {
    expect(buildOptionKey(['a / b'])).not.toBe(buildOptionKey(['a', 'b']));
  });

  it('producto simple → clave fija', () => {
    expect(buildOptionKey([])).toBe('default');
  });
});

describe('buildVariantLabel', () => {
  it('une con " / " respetando lo que escribió el admin', () => {
    expect(buildVariantLabel([' Rojo', '1 kg '])).toBe('Rojo / 1 kg');
  });

  it('producto simple → "Único"', () => {
    expect(buildVariantLabel([])).toBe('Único');
  });
});
