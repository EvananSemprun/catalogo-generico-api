/**
 * Prisma NO escapa los comodines en `contains`/`startsWith` (verificado: buscar "%" devolvía
 * todo el catálogo). Postgres usa "\" como carácter de escape por defecto en LIKE/ILIKE.
 * La barra se escapa primero para que "\%" del usuario no se convierta en un comodín.
 */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);
