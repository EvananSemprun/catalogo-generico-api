import { buildOptionKey } from './option-key.js';
import { planVariantChanges, VariantPlanError } from './plan-variant-changes.js';

const existing = (id: string, values: string[]) => ({ id, optionKey: buildOptionKey(values) });

describe('planVariantChanges', () => {
  it('sin variantes previas: todo se crea, con stock inicial', () => {
    const plan = planVariantChanges([], [{ optionValues: ['Rojo'], initialStock: 4 }]);
    expect(plan.creates).toEqual([
      expect.objectContaining({ optionValues: ['Rojo'], initialStock: 4, active: true }),
    ]);
    expect(plan.updates).toEqual([]);
    expect(plan.deactivateIds).toEqual([]);
  });

  it('input con id actualiza; la variante que no viene se desactiva', () => {
    const plan = planVariantChanges(
      [existing('a', ['Rojo']), existing('b', ['Azul'])],
      [{ id: 'a', optionValues: ['Rojo'] }],
    );
    expect(plan.updates.map((u) => u.id)).toEqual(['a']);
    expect(plan.deactivateIds).toEqual(['b']);
  });

  it('input sin id con una combinación existente la reutiliza (no crea, no usa initialStock)', () => {
    const plan = planVariantChanges(
      [existing('b', ['Azul'])],
      [{ optionValues: [' azul '], initialStock: 99 }],
    );
    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([expect.objectContaining({ id: 'b', active: true })]);
    expect(plan.updates[0]).not.toHaveProperty('initialStock');
  });

  it('el mismo id dos veces es un error (si no, el segundo cambio pisaría al primero en silencio)', () => {
    expect(() =>
      planVariantChanges(
        [existing('a', ['Rojo'])],
        [
          { id: 'a', optionValues: ['Rojo'], sku: 'SKU-A' },
          { id: 'a', optionValues: ['Azul'], sku: 'SKU-B' },
        ],
      ),
    ).toThrow(/repetida/);
  });

  it('un id ajeno al producto es un error', () => {
    expect(() => planVariantChanges([], [{ id: 'x', optionValues: [] }])).toThrow(
      VariantPlanError,
    );
  });

  it('renombrar una variante y agregar otra con su valor viejo en el mismo guardado es un error', () => {
    expect(() =>
      planVariantChanges(
        [existing('a', ['Rojo'])],
        [{ id: 'a', optionValues: ['Verde'] }, { optionValues: ['Rojo'] }],
      ),
    ).toThrow(/dos pasos/);
  });

  it('renombrar a la combinación de una variante desactivada que no viene es un error claro', () => {
    expect(() =>
      planVariantChanges(
        [existing('a', ['Rojo']), existing('b', ['Azul'])],
        [{ id: 'a', optionValues: ['Azul'] }],
      ),
    ).toThrow(/reactivarla/);
  });

  it('intercambiar valores entre dos variantes con id es válido', () => {
    const plan = planVariantChanges(
      [existing('a', ['Rojo']), existing('b', ['Azul'])],
      [
        { id: 'a', optionValues: ['Azul'] },
        { id: 'b', optionValues: ['Rojo'] },
      ],
    );
    expect(plan.updates).toHaveLength(2);
    expect(plan.deactivateIds).toEqual([]);
  });

  it('sku y precio: undefined no toca, null vacía', () => {
    const plan = planVariantChanges(
      [existing('a', ['Rojo'])],
      [{ id: 'a', optionValues: ['Rojo'], priceOverride: null }],
    );
    expect(plan.updates[0].priceOverride).toBeNull();
    expect(plan.updates[0].sku).toBeUndefined();
  });
});
