'use client';

import { useState } from 'react';

/**
 * Returns the value an input shows while `saved` is edited, and a function that sets it.
 */
export function useDraft<S>(saved: S, parse?: (draft: string) => S | undefined): [string, (draft: string) => void];
export function useDraft<S, D>(
  saved: S,
  parse: ((draft: D) => S | undefined) | undefined,
  initial: (saved: S) => D,
): [D, (draft: D) => void];
export function useDraft<S, D>(
  saved: S,
  parse?: (draft: D | string) => S | undefined,
  initial: (saved: S) => D | string = String,
): [D | string, (draft: D | string) => void] {
  const [draft, setDraft] = useState(() => initial(saved));
  const [previous, setPrevious] = useState(saved);
  if (previous !== saved) {
    setPrevious(saved);
    if (parse === undefined || parse(draft) !== saved) {
      setDraft(initial(saved));
    }
  }
  return [draft, setDraft];
}
