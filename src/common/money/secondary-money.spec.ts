import { Prisma } from '../../generated/prisma/client.js';
import { formatSecondaryMoney, isSecondaryEnabled, toSecondary } from './secondary-money.js';

const D = (value: string) => new Prisma.Decimal(value);

describe('isSecondaryEnabled', () => {
  it('activa solo con nombre y tasa > 0', () => {
    expect(isSecondaryEnabled({ secondaryCurrencyName: 'Bs', secondaryCurrencyRate: D('36.5') })).toBe(
      true,
    );
  });

  it.each([
    ['sin nombre', null, D('36.5')],
    ['nombre vacío', '', D('36.5')],
    ['sin tasa', 'Bs', null],
    ['tasa 0', 'Bs', D('0')],
    ['tasa negativa', 'Bs', D('-1')],
  ])('apagada: %s', (_caso, name, rate) => {
    expect(isSecondaryEnabled({ secondaryCurrencyName: name, secondaryCurrencyRate: rate })).toBe(
      false,
    );
  });
});

describe('toSecondary', () => {
  it('convierte con Decimal: 30 × 36.5 = 1095.00', () => {
    expect(toSecondary(D('30'), D('36.5'), 2).toFixed(2)).toBe('1095.00');
  });

  it('redondea half-up a 2 decimales', () => {
    // 1.005 en float es 1.00499999…: con number daría 1.00
    expect(toSecondary(D('1'), D('1.005'), 2).toFixed(2)).toBe('1.01');
    expect(toSecondary(D('1'), D('1.004999'), 2).toFixed(2)).toBe('1.00');
  });

  it('redondea half-up a 0 decimales', () => {
    expect(toSecondary(D('10.125'), D('4'), 0).toFixed(0)).toBe('41'); // 40.5 → 41
    expect(toSecondary(D('10.12'), D('4'), 0).toFixed(0)).toBe('40');
  });

  it('montos grandes sin perder precisión', () => {
    // 9.999.999.999,99 × 123456,123456 excede por mucho la precisión de un number (2^53)
    expect(toSecondary(D('9999999999.99'), D('123456.123456'), 2).toFixed(2)).toBe(
      '1234561234558765.44',
    );
  });

  it('el total se convierte UNA vez, no sumando líneas redondeadas', () => {
    // dos líneas de 0.01 a tasa 0.5: por línea darían 0.01 + 0.01 = 0.02; el total da 0.01
    const total = D('0.01').add(D('0.01'));
    expect(toSecondary(total, D('0.5'), 2).toFixed(2)).toBe('0.01');
  });
});

describe('formatSecondaryMoney', () => {
  it('nombre + monto con el locale de la tienda', () => {
    expect(formatSecondaryMoney(D('1095'), { name: 'Bs', decimals: 2, locale: 'es-CO' })).toBe(
      'Bs 1.095,00',
    );
  });

  it('respeta 0 decimales', () => {
    expect(formatSecondaryMoney(D('41'), { name: 'COP', decimals: 0, locale: 'es-CO' })).toBe(
      'COP 41',
    );
  });
});
