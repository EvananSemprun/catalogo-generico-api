export interface WhatsappItem {
  quantity: number;
  productName: string;
  variantLabel: string;
  /** Adicionales de la línea, ya en orden. Sin adicionales la línea es idéntica a la v1.0.0. */
  addonNames?: string[];
  lineTotal: string;
}

export interface WhatsappMessageInput {
  whatsappNumber: string;
  template: string;
  code: string;
  customerName?: string;
  total: string;
  /** Total ya formateado en la segunda moneda; undefined si la función está apagada. */
  secondaryTotal?: string;
  items: WhatsappItem[];
}

const SIMPLE_VARIANT_LABEL = 'Único';

const itemLine = (item: WhatsappItem): string => {
  const variant = item.variantLabel === SIMPLE_VARIANT_LABEL ? '' : ` (${item.variantLabel})`;
  const addons = item.addonNames?.length ? ` + ${item.addonNames.join(', ')}` : '';
  return `• ${item.quantity} × ${item.productName}${variant}${addons} — ${item.lineTotal}`;
};

/**
 * Link wa.me con el pedido armado desde la plantilla de la tienda.
 * Placeholders: {codigo} {nombre} {items} {total} {total_secundario} (vacío si la segunda moneda
 * está apagada). Reemplazo en UNA pasada: un valor insertado
 * (p. ej. un nombre "{total}") nunca se vuelve a interpretar como placeholder.
 */
export function buildWhatsappUrl(input: WhatsappMessageInput): string {
  const values: Record<string, string> = {
    codigo: input.code,
    nombre: input.customerName ?? 'cliente',
    items: input.items.map(itemLine).join('\n'),
    total: input.total,
    total_secundario: input.secondaryTotal ?? '',
  };
  const message = input.template.replace(
    /\{(codigo|nombre|items|total|total_secundario)\}/g,
    (_match, key: string) => values[key],
  );
  const phone = input.whatsappNumber.replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
