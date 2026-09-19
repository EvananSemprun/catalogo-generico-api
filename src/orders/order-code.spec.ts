import { generateOrderCode } from './order-code.js';

describe('generateOrderCode', () => {
  it('formato XXX-XXX sin caracteres ambiguos (0, O, 1, I, L)', () => {
    for (let i = 0; i < 500; i++) {
      expect(generateOrderCode()).toMatch(/^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/);
    }
  });

  it('es aleatorio (no secuencial ni repetido en una muestra chica)', () => {
    const codes = new Set(Array.from({ length: 200 }, generateOrderCode));
    expect(codes.size).toBe(200);
  });
});
