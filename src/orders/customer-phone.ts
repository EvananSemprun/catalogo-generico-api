/** E.164: un número internacional tiene como máximo 15 dígitos (código de país incluido). */
const MAX_E164_DIGITS = 15;

/**
 * Teléfono del cliente en formato internacional, para que el panel le pueda escribir por wa.me
 * (que exige el código de país). La gente escribe su número como lo usa en su país:
 * - con "+" o con "00" adelante ya es internacional;
 * - si no, es local: se completa con el código de país de la tienda, quitando el 0 de larga
 *   distancia nacional si lo trae ("07911…" en el Reino Unido → "+447911…").
 *
 * Sin código de país configurado se devuelve tal cual (comportamiento de la v1.0.0).
 * Devuelve null si el resultado no puede ser un número internacional (más de 15 dígitos).
 * La entrada ya viene validada por el DTO: "+" opcional y de 7 a 15 dígitos.
 */
export function toInternationalPhone(raw: string, countryCode: string | null): string | null {
  let digits: string;
  if (raw.startsWith('+')) digits = raw.slice(1);
  else if (raw.startsWith('00')) digits = raw.slice(2);
  else if (countryCode) digits = countryCode + raw.replace(/^0(?!0)/, '');
  else return raw;

  return digits.length <= MAX_E164_DIGITS ? `+${digits}` : null;
}
