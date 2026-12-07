import { Prisma } from '../../generated/prisma/client.js';

/** Los campos de StoreSettings que deciden si la segunda moneda está activa. */
export interface SecondaryCurrencySettings {
  secondaryCurrencyName: string | null;
  secondaryCurrencyRate: Prisma.Decimal | null;
}

export interface SecondaryMoneyFormat {
  name: string;
  decimals: number;
  /** El de la tienda (StoreSettings.locale): mismos separadores que la moneda base. */
  locale: string;
}

/** La segunda moneda (solo de PRESENTACIÓN) está activa con nombre y tasa > 0. */
export function isSecondaryEnabled(
  settings: SecondaryCurrencySettings,
): settings is { secondaryCurrencyName: string; secondaryCurrencyRate: Prisma.Decimal } {
  return Boolean(settings.secondaryCurrencyName) && Boolean(settings.secondaryCurrencyRate?.gt(0));
}

/**
 * Monto en la segunda moneda: `amount × rate`, redondeado half-up a `decimals`. Siempre Decimal,
 * nunca number. Un total se convierte UNA vez (no sumando líneas ya redondeadas): así la web y la
 * API dan el mismo número.
 */
export function toSecondary(
  amount: Prisma.Decimal,
  rate: Prisma.Decimal,
  decimals: number,
): Prisma.Decimal {
  return amount.mul(rate).toDecimalPlaces(decimals, Prisma.Decimal.ROUND_HALF_UP);
}

/** "Bs 1.095,00": nombre + monto con el locale de la tienda. Sin pasar por float. */
export function formatSecondaryMoney(amount: Prisma.Decimal, format: SecondaryMoneyFormat): string {
  const formatted = new Intl.NumberFormat(format.locale, {
    minimumFractionDigits: format.decimals,
    maximumFractionDigits: format.decimals,
  }).format(amount.toFixed(format.decimals) as Intl.StringNumericLiteral);
  return `${format.name} ${formatted}`;
}
