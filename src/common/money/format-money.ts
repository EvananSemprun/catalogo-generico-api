export interface MoneyFormat {
  currencySymbol: string;
  currencyDecimals: number;
  /** Viene de StoreSettings: nada por cliente hardcodeado. */
  locale: string;
}

/**
 * "1234.5" → "$1.234,50" (es-CO). Recibe el monto como string decimal (Prisma Decimal.toFixed)
 * y lo formatea sin pasar por float: Intl acepta strings numéricos exactos.
 */
export function formatMoney(amount: string, format: MoneyFormat): string {
  const formatted = new Intl.NumberFormat(format.locale, {
    minimumFractionDigits: format.currencyDecimals,
    maximumFractionDigits: format.currencyDecimals,
  }).format(amount as Intl.StringNumericLiteral);
  return `${format.currencySymbol}${formatted}`;
}
