import { by, type Comparator, chain, text } from '@elsewise/core';

/**
 * Sorts by `order`, with a missing one last, then by `id`.
 */
export const byOrderThenId: Comparator<{ readonly order?: number; readonly id: string }> = chain(
  by(({ order }) => order ?? Number.POSITIVE_INFINITY),
  by(({ id }) => id, text),
);

/**
 * Sorts by `order`, then by `label`.
 */
export const byOrderThenLabel: Comparator<{ readonly order: number; readonly label: string }> = chain(
  by(({ order }) => order),
  by(({ label }) => label, text),
);
