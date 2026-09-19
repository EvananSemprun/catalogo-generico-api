import { randomInt } from 'node:crypto';

/** Sin 0/O, 1/I/L: el código se dicta y se lee por WhatsApp, no puede prestarse a confusión. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const block = () => Array.from({ length: 3 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Código legible del pedido, ej. "A7K-2M9". ~887 millones de combinaciones. */
export const generateOrderCode = (): string => `${block()}-${block()}`;
