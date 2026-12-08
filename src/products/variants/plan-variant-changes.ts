import { buildOptionKey, buildVariantLabel } from './option-key.js';

export interface ExistingVariant {
  id: string;
  optionKey: string;
}

export interface VariantInput {
  id?: string;
  optionValues: string[];
  sku?: string | null;
  priceOverride?: number | null;
  cost?: number | null;
  initialStock?: number;
  active?: boolean;
}

export interface VariantUpdate {
  id: string;
  optionValues: string[];
  optionKey: string;
  active: boolean;
  /** undefined = no tocar; null = vaciar. */
  sku?: string | null;
  priceOverride?: number | null;
  cost?: number | null;
}

export interface VariantCreate {
  optionValues: string[];
  optionKey: string;
  active: boolean;
  sku: string | null;
  priceOverride: number | null;
  cost: number | null;
  initialStock: number;
}

export interface VariantPlan {
  updates: VariantUpdate[];
  creates: VariantCreate[];
  deactivateIds: string[];
}

export class VariantPlanError extends Error {}

/**
 * Decide qué hacer con cada variante al guardar un producto. Lógica pura, sin BD.
 *
 * - Input con `id`: actualiza esa variante (debe pertenecer al producto).
 * - Input sin `id` cuya combinación ya existe: la REUTILIZA (reactiva) conservando stock e
 *   historial. Así "quitar Dorado y volver a agregarlo" no duplica ni pierde datos.
 * - Input sin `id` nuevo: se crea (el stock inicial solo aplica acá).
 * - Variante existente que no quedó en el input: se desactiva. Nunca se borra.
 *
 * Precondición: los inputs ya pasaron validateVariants (sin combinaciones repetidas entre sí).
 */
export function planVariantChanges(
  existing: ExistingVariant[],
  inputs: VariantInput[],
): VariantPlan {
  const existingById = new Map(existing.map((variant) => [variant.id, variant]));
  const claimed = new Set<string>();
  const updates: VariantUpdate[] = [];
  const creates: VariantCreate[] = [];

  for (const input of inputs.filter((item) => item.id !== undefined)) {
    if (!existingById.has(input.id!)) {
      throw new VariantPlanError('Una de las variantes no pertenece a este producto');
    }
    // Sin esto, dos inputs con el mismo id generan dos UPDATE y el segundo pisa al primero en
    // silencio (validateVariants no lo detecta si los optionValues difieren).
    if (claimed.has(input.id!)) {
      throw new VariantPlanError('Hay una variante repetida en el guardado');
    }
    claimed.add(input.id!);
    updates.push(toUpdate(input.id!, input));
  }

  for (const input of inputs.filter((item) => item.id === undefined)) {
    const optionKey = buildOptionKey(input.optionValues);
    const match = existing.find((variant) => variant.optionKey === optionKey);
    if (match && claimed.has(match.id)) {
      throw new VariantPlanError(
        `La variante "${buildVariantLabel(input.optionValues)}" se está renombrando y agregando a la vez. Guarda en dos pasos.`,
      );
    }
    if (match) {
      claimed.add(match.id);
      updates.push(toUpdate(match.id, input));
    } else {
      creates.push({
        optionValues: trimValues(input.optionValues),
        optionKey,
        active: input.active ?? true,
        sku: input.sku ?? null,
        priceOverride: input.priceOverride ?? null,
        cost: input.cost ?? null,
        initialStock: input.initialStock ?? 0,
      });
    }
  }

  const unclaimed = existing.filter((variant) => !claimed.has(variant.id));
  const unclaimedKeys = new Set(unclaimed.map((variant) => variant.optionKey));
  const collision = updates.find((update) => unclaimedKeys.has(update.optionKey));
  if (collision) {
    throw new VariantPlanError(
      `Ya existe la variante "${buildVariantLabel(collision.optionValues)}" (desactivada). Agrégala sin id para reactivarla.`,
    );
  }

  return { updates, creates, deactivateIds: unclaimed.map((variant) => variant.id) };
}

const trimValues = (values: string[]) => values.map((value) => value.trim());

function toUpdate(id: string, input: VariantInput): VariantUpdate {
  return {
    id,
    optionValues: trimValues(input.optionValues),
    optionKey: buildOptionKey(input.optionValues),
    active: input.active ?? true,
    sku: input.sku,
    priceOverride: input.priceOverride,
    cost: input.cost,
  };
}
