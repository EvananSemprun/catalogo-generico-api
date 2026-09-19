export interface WhatsappItem {
  quantity: number;
  productName: string;
  variantLabel: string;
  lineTotal: string;
}

export interface WhatsappMessageInput {
  whatsappNumber: string;
  template: string;
  code: string;
  customerName?: string;
  total: string;
  items: WhatsappItem[];
}

const SIMPLE_VARIANT_LABEL = 'Único';

const itemLine = (item: WhatsappItem): string => {
  const variant = item.variantLabel === SIMPLE_VARIANT_LABEL ? '' : ` (${item.variantLabel})`;
  return `• ${item.quantity} × ${item.productName}${variant} — ${item.lineTotal}`;
};

/**
 * Link wa.me con el pedido armado desde la plantilla de la tienda.
 * Placeholders: {codigo} {nombre} {items} {total}. Reemplazo en UNA pasada: un valor insertado
 * (p. ej. un nombre "{total}") nunca se vuelve a interpretar como placeholder.
 */
export function buildWhatsappUrl(input: WhatsappMessageInput): string {
  const values: Record<string, string> = {
    codigo: input.code,
    nombre: input.customerName ?? 'cliente',
    items: input.items.map(itemLine).join('\n'),
    total: input.total,
  };
  const message = input.template.replace(
    /\{(codigo|nombre|items|total)\}/g,
    (_match, key: string) => values[key],
  );
  const phone = input.whatsappNumber.replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
