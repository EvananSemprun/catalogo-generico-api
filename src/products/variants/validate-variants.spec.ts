import { validateVariants } from './validate-variants.js';

const v = (optionValues: string[]) => ({ optionValues });

describe('validateVariants', () => {
  it('acepta un producto simple con una variante sin opciones', () => {
    expect(validateVariants([], [v([])])).toEqual([]);
  });

  it('acepta un producto de 2 ejes bien formado', () => {
    expect(validateVariants(['Color', 'Peso'], [v(['Rojo', '1 kg']), v(['Rojo', '250 g'])])).toEqual(
      [],
    );
  });

  it('exige al menos una variante', () => {
    expect(validateVariants([], [])).toContain('El producto necesita al menos una variante');
  });

  it('rechaza más de 2 ejes', () => {
    expect(validateVariants(['A', 'B', 'C'], [v(['1', '2', '3'])])).toContain(
      'Se permiten como máximo 2 opciones por producto',
    );
  });

  it('rechaza nombres de opción repetidos', () => {
    expect(validateVariants(['Color', ' color '], [v(['a', 'b'])])).toContain(
      'Los nombres de las opciones no se pueden repetir',
    );
  });

  it('rechaza valores que no calzan con los ejes', () => {
    expect(validateVariants(['Color'], [v(['Rojo', '1kg'])])).toContain(
      'Cada variante debe tener un valor por cada opción',
    );
  });

  it('rechaza combinaciones duplicadas (ignorando mayúsculas y espacios)', () => {
    expect(validateVariants(['Color'], [v(['Rojo']), v([' rojo '])])).toContain(
      'Hay variantes repetidas: rojo',
    );
  });

  it('rechaza valores vacíos', () => {
    expect(validateVariants(['Color'], [v([' '])])).toContain(
      'Los valores de las opciones no pueden estar vacíos',
    );
  });

  it('un producto sin opciones no admite más de una variante', () => {
    expect(validateVariants([], [v([]), v([])])).toContain(
      'Un producto sin opciones solo puede tener una variante',
    );
  });

  it('rechaza más de 100 variantes', () => {
    const many = Array.from({ length: 101 }, (_, i) => v([`c${i}`]));
    expect(validateVariants(['Color'], many)).toContain('Se permiten como máximo 100 variantes');
  });
});
