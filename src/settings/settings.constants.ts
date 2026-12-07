/**
 * Listas cerradas del tema. La web tiene la misma lista: estos valores se traducen a CSS, así que
 * nunca se acepta texto libre (evita inyectar CSS en el index.html que se sirve con Open Graph).
 */
export const FONT_FAMILIES = ['inter', 'poppins', 'dm-sans', 'playfair', 'system'] as const;
export const RADII = ['none', 'sm', 'md', 'lg', 'full'] as const;

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
/** E.164: + código de país + número, sin espacios. */
export const E164_PHONE = /^\+[1-9][0-9]{7,14}$/;
/** Código de país sin "+": de 1 a 3 dígitos y nunca empieza en 0 (ej: 1, 57, 593). */
export const COUNTRY_CALLING_CODE = /^[1-9][0-9]{0,2}$/;
export const INSTAGRAM_URL = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/;
