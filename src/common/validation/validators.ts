import { ValidateBy, ValidateIf, type ValidationOptions } from 'class-validator';

/**
 * Como @IsOptional() pero SIN aceptar null: el campo puede faltar (PATCH/PUT parcial) pero si
 * viene, se valida. @IsOptional() deja pasar null y en una columna NOT NULL eso termina en 500.
 */
export const IsOptionalNotNull = (): PropertyDecorator =>
  ValidateIf((_object, value) => value !== undefined);

/**
 * La URL debe apuntar a NUESTRO storage (R2_PUBLIC_URL) y, si se indica, a una carpeta concreta
 * (p. ej. "banner"). Impide que el admin (o quien robe su sesión) plante recursos de dominios
 * externos en el catálogo, o reutilice un archivo de otra entidad.
 */
export function IsStorageUrl(folder?: string, options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isStorageUrl',
      validator: {
        validate: (value: unknown) => {
          const key = storageKeyFromUrl(value);
          if (!key) return false;
          return folder ? key.startsWith(`${folder}/`) : true;
        },
        defaultMessage: () => 'La URL debe ser una imagen subida al almacenamiento de la tienda',
      },
    },
    options,
  );
}

/**
 * Key del storage a partir de su URL pública ("https://img.x.com/banner/a.webp" → "banner/a.webp").
 * Devuelve undefined si la URL no es de nuestro storage o la key tiene segmentos raros.
 */
export function storageKeyFromUrl(value: unknown): string | undefined {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  if (!base || typeof value !== 'string' || value.length > 500) return undefined;
  if (!value.startsWith(`${base}/`)) return undefined;
  try {
    new URL(value);
  } catch {
    return undefined;
  }
  const key = value.slice(base.length + 1);
  return /^[a-z]+\/[A-Za-z0-9-]+\.(webp|jpg|png)$/.test(key) ? key : undefined;
}

/**
 * Link interno del catálogo: empieza con "/" pero NO con "//" ni "/\" (los navegadores tratan
 * ambos como un link a otro dominio). Sin espacios ni barras invertidas.
 */
export const INTERNAL_PATH = /^\/(?![/\\])[^\s\\]*$/;

export function IsTimeZone(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isTimeZone',
      validator: {
        validate: (value: unknown) => {
          if (typeof value !== 'string' || value.length === 0) return false;
          try {
            new Intl.DateTimeFormat('es', { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage: () => 'La zona horaria no es válida (ej: America/Bogota)',
      },
    },
    options,
  );
}

export function IsLocale(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isLocale',
      validator: {
        validate: (value: unknown) => {
          if (typeof value !== 'string' || !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(value)) return false;
          return Intl.NumberFormat.supportedLocalesOf(value).length === 1;
        },
        defaultMessage: () => 'El locale no es válido (ej: es-CO)',
      },
    },
    options,
  );
}
