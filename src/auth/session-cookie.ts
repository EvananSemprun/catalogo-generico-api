import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'session';

/** Una sola fuente de verdad para la duración: la usan el JWT y la cookie. */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export const sessionCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax',
  path: '/',
  maxAge: SESSION_TTL_SECONDS * 1000,
});
