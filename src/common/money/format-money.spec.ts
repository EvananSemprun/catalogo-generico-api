import { formatMoney } from './format-money.js';

describe('formatMoney', () => {
  it('2 decimales con separadores del locale', () => {
    expect(formatMoney('1234.5', { currencySymbol: '$', currencyDecimals: 2, locale: 'es-CO' })).toBe(
      '$1.234,50',
    );
  });

  it('0 decimales', () => {
    expect(formatMoney('45000', { currencySymbol: '$', currencyDecimals: 0, locale: 'es-CO' })).toBe(
      '$45.000',
    );
  });

  it('respeta el locale', () => {
    expect(formatMoney('1234.5', { currencySymbol: '$', currencyDecimals: 2, locale: 'en-US' })).toBe(
      '$1,234.50',
    );
  });

  it('no pierde precisión con montos grandes (Decimal como string)', () => {
    expect(
      formatMoney('9999999999.99', { currencySymbol: 'Bs', currencyDecimals: 2, locale: 'en-US' }),
    ).toBe('Bs9,999,999,999.99');
  });
});
