import { validateEnv } from './env.validation.js';

const valid = {
  DATABASE_URL: 'postgresql://x',
  JWT_SECRET: 'a'.repeat(32),
  NODE_ENV: 'development',
};

describe('validateEnv', () => {
  it('acepta una configuración válida', () => {
    expect(validateEnv(valid)).toEqual(valid);
  });

  it('rechaza un JWT_SECRET corto', () => {
    expect(() => validateEnv({ ...valid, JWT_SECRET: 'corto' })).toThrow(/JWT_SECRET/);
  });

  it('rechaza la ausencia de DATABASE_URL', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('exige cookies seguras en producción', () => {
    expect(() => validateEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/COOKIE_SECURE/);
    expect(() =>
      validateEnv({ ...valid, NODE_ENV: 'production', COOKIE_SECURE: 'true' }),
    ).not.toThrow();
  });
});
