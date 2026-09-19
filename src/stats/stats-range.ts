import { BadRequestException } from '@nestjs/common';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;

export interface DateRange {
  from: Date;
  to: Date;
}

/** Rango [from, to) validado. Sin fechas: últimos 30 días. */
export function resolveRange(from?: string, to?: string): DateRange {
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : new Date(end.getTime() - DEFAULT_DAYS * DAY_MS);
  if (end.getTime() <= start.getTime()) {
    throw new BadRequestException('La fecha "hasta" debe ser posterior a "desde"');
  }
  if (end.getTime() - start.getTime() > MAX_DAYS * DAY_MS) {
    throw new BadRequestException(`El rango no puede superar ${MAX_DAYS} días`);
  }
  return { from: start, to: end };
}

/** El período inmediatamente anterior, del mismo largo (para mostrar la variación). */
export const previousRange = ({ from, to }: DateRange): DateRange => ({
  from: new Date(from.getTime() - (to.getTime() - from.getTime())),
  to: from,
});

/** Fecha local "YYYY-MM-DD" de un instante en la zona horaria de la tienda. */
export const localDay = (instant: Date, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);

/** Todos los días locales del rango [from, to), para rellenar con 0 los días sin ventas. */
export function localDays({ from, to }: DateRange, timeZone: string): string[] {
  const first = localDay(from, timeZone);
  const last = localDay(new Date(to.getTime() - 1), timeZone);
  const days: string[] = [];
  // Se itera sobre fechas de calendario (en UTC puro), no sobre instantes: inmune al horario de verano.
  for (let cursor = new Date(`${first}T00:00:00Z`); ; cursor = new Date(cursor.getTime() + DAY_MS)) {
    const day = cursor.toISOString().slice(0, 10);
    days.push(day);
    if (day >= last) return days;
  }
}
