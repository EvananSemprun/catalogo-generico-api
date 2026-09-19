export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

/** Almacenamiento de archivos públicos (imágenes). Producción: Cloudflare R2. Tests: memoria. */
export interface StorageService {
  /** Guarda el archivo y devuelve su URL pública. */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
  /** Borra el archivo. No falla si no existe. */
  delete(key: string): Promise<void>;
}

/** URL pública de una key: `${R2_PUBLIC_URL}/${key}`. */
export function publicUrlFor(key: string): string {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '') ?? '';
  return `${base}/${key}`;
}
