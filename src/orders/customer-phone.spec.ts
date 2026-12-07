import { toInternationalPhone } from './customer-phone.js';

describe('toInternationalPhone', () => {
  it('un número local se completa con el código de país de la tienda', () => {
    expect(toInternationalPhone('3009876543', '57')).toBe('+573009876543');
  });

  it('el 0 de larga distancia nacional se quita antes de poner el código', () => {
    expect(toInternationalPhone('07911123456', '44')).toBe('+447911123456');
  });

  it('con + ya es internacional: no se toca', () => {
    expect(toInternationalPhone('+12025550123', '57')).toBe('+12025550123');
  });

  it('el prefijo internacional 00 equivale a +', () => {
    expect(toInternationalPhone('00447911123456', '57')).toBe('+447911123456');
  });

  it('sin código de país configurado se guarda como lo escribió (comportamiento anterior)', () => {
    expect(toInternationalPhone('3009876543', null)).toBe('3009876543');
  });

  it('si con el código supera los 15 dígitos de un número internacional, no es válido', () => {
    expect(toInternationalPhone('12345678901234', '57')).toBeNull();
    expect(toInternationalPhone('001234567890123456', null)).toBeNull();
  });
});
