import { describe, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxValue } from './combobox';

const ITEMS = ['80', '100', '120'] as const;

describe('ComboboxChips', () => {
  test.each([
    { name: 'empty', value: [] },
    { name: 'holding chip', value: ['80'] },
  ])('is 28px tall at sm while $name', async ({ value }) => {
    const screen = await render(
      <div className="w-48">
        <Combobox defaultValue={value} items={ITEMS} multiple>
          <ComboboxChips data-testid="chips" size="sm">
            <ComboboxValue>
              {(columns: string[]) => columns.map((column) => <ComboboxChip key={column}>{column}</ComboboxChip>)}
            </ComboboxValue>
            <ComboboxChipsInput placeholder="Add column" />
          </ComboboxChips>
        </Combobox>
      </div>,
    );

    expect(screen.getByTestId('chips').element().getBoundingClientRect().height).toBe(28);
  });
});
