import { Input } from '@elsewise/components/components/input';
import { useState } from 'react';

/**
 * A field for a whole number between `min` and `max`. A draft outside them is marked invalid and not saved.
 */
export function IntInput({
  label,
  min,
  max = Number.MAX_SAFE_INTEGER,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max?: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [previous, setPrevious] = useState(value);

  const parse = (text: string) => {
    const number = Number(text);
    return /^\d+$/.test(text) && number >= min && number <= max ? number : undefined;
  };

  if (previous !== value) {
    setPrevious(value);
    if (parse(draft) !== value) {
      setDraft(String(value));
    }
  }

  const valid = parse(draft) !== undefined;

  return (
    <Input
      aria-invalid={!valid}
      aria-label={label}
      className="h-7 w-24 rounded-[min(var(--radius-md),12px)] text-sm"
      inputMode="numeric"
      onBlur={() => {
        if (!valid) {
          setDraft(String(value));
        }
      }}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        const number = parse(next);
        if (number !== undefined && number !== value) {
          onChange(number);
        }
      }}
      value={draft}
    />
  );
}
