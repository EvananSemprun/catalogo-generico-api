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

  it('línea con adicionales: los nombra después de la variante', () => {
    const item = { quantity: 1, productName: 'CH 1', variantLabel: 'Negro', addonNames: ['Antirreflejo', 'Filtro azul'], lineTotal: '$43,00' };
    expect(textOf(buildWhatsappUrl({ ...base, items: [item] }))).toContain(
      '• 1 × CH 1 (Negro) + Antirreflejo, Filtro azul — $43,00',
    );
  });

  it('sin adicionales ([] u omitido) la URL es idéntica a la de la v1.0.0', () => {
    const v1 = buildWhatsappUrl(base);
    expect(buildWhatsappUrl({ ...base, items: [{ ...base.items[0], addonNames: [] }] })).toBe(v1);
    expect(textOf(v1)).toBe('Pedido A7K-2M9 de Ana:\n• 2 × PLA (Rojo / 1 kg) — $50,00\nTotal: $50,00');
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

  describe('{total_secundario}', () => {
    const template = 'Total: {total} ({total_secundario})';

    it('se expande con el total en la segunda moneda', () => {
      const text = textOf(buildWhatsappUrl({ ...base, template, secondaryTotal: 'Bs 1.825,00' }));
      expect(text).toBe('Total: $50,00 (Bs 1.825,00)');
    });

    it('con la función apagada queda vacío', () => {
      expect(textOf(buildWhatsappUrl({ ...base, template }))).toBe('Total: $50,00 ()');
    });

    it('un valor con placeholders no se re-expande', () => {
      const text = textOf(
        buildWhatsappUrl({
          ...base,
          template: '{nombre} {total_secundario}',
          customerName: '{total_secundario}',
          secondaryTotal: 'Bs 1,00',
        }),
      );
      expect(text).toBe('{total_secundario} Bs 1,00');
    });
  });

  it('caracteres especiales (&, #, ?) no rompen la URL', () => {
    const url = buildWhatsappUrl({ ...base, items: [{ ...base.items[0], productName: 'A&B #1?' }] });
    expect(textOf(url)).toContain('A&B #1?');
    expect(url.split('?text=')[1]).not.toMatch(/[&#?]/);
  });
});
