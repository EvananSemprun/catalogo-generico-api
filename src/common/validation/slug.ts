/** Slug editable a mano: minúsculas, números y guiones simples, sin guion al inicio/fin. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MESSAGE = 'El slug solo puede tener minúsculas, números y guiones (ej: lentes-de-sol)';
