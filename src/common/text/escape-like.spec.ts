import { escapeLike } from './escape-like.js';

describe('escapeLike', () => {
  it('escapa los comodines de LIKE para que se busquen como texto', () => {
    expect(escapeLike('50%')).toBe('50\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
  });

  it('escapa primero la barra invertida (si no, se podría "des-escapar" un comodín)', () => {
    expect(escapeLike('\\%')).toBe('\\\\\\%');
  });

  it('deja intacto el texto normal', () => {
    expect(escapeLike('Lentes Aviador')).toBe('Lentes Aviador');
  });
});
