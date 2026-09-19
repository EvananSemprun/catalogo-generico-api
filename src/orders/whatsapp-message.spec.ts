import { buildWhatsappUrl } from './whatsapp-message.js';

const base = {
  whatsappNumber: '+573001112233',
  template: 'Pedido {codigo} de {nombre}:\n{items}\nTotal: {total}',
  code: 'A7K-2M9',
  customerName: 'Ana',
  total: '$50,00',
  items: [{ quantity: 2, productName: 'PLA', variantLabel: 'Rojo / 1 kg', lineTotal: '$50,00' }],
};

const textOf = (url: string) => decodeURIComponent(url.split('?text=')[1]);

describe('buildWhatsappUrl', () => {
  it('arma wa.me con el número solo en dígitos y el texto codificado', () => {
    const url = buildWhatsappUrl(base);
    expect(url.startsWith('https://wa.me/573001112233?text=')).toBe(true);
    const text = textOf(url);
    expect(text).toContain('Pedido A7K-2M9 de Ana');
    expect(text).toContain('• 2 × PLA (Rojo / 1 kg) — $50,00');
    expect(text).toContain('Total: $50,00');
  });

  it('producto simple: no agrega "(Único)"', () => {
    const text = textOf(
      buildWhatsappUrl({ ...base, items: [{ ...base.items[0], variantLabel: 'Único' }] }),
    );
    expect(text).toContain('• 2 × PLA — $50,00');
  });

  it('pedido anónimo: {nombre} queda como "cliente"', () => {
    expect(textOf(buildWhatsappUrl({ ...base, customerName: undefined }))).toContain('de cliente');
  });

  it('un valor que contiene un placeholder no se re-expande', () => {
    expect(textOf(buildWhatsappUrl({ ...base, customerName: '{total}' }))).toContain('de {total}');
  });

  it('placeholders repetidos o desconocidos en la plantilla', () => {
    const text = textOf(buildWhatsappUrl({ ...base, template: '{codigo} {codigo} {otro}' }));
    expect(text).toBe('A7K-2M9 A7K-2M9 {otro}');
  });

  it('caracteres especiales (&, #, ?) no rompen la URL', () => {
    const url = buildWhatsappUrl({ ...base, items: [{ ...base.items[0], productName: 'A&B #1?' }] });
    expect(textOf(url)).toContain('A&B #1?');
    expect(url.split('?text=')[1]).not.toMatch(/[&#?]/);
  });
});
