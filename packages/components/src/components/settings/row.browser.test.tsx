import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Input } from '../input';
import { TooltipProvider } from '../tooltip';
import { Row } from './row';

describe('Row', () => {
  test('undims focused input while inherited', async () => {
    await render(
      <TooltipProvider>
        <Row id="tabSize" inherited label="Tab width">
          <Input aria-label="Tab width" defaultValue="4" />
        </Row>
      </TooltipProvider>,
    );
    const input = page.getByRole('textbox', { name: 'Tab width' });
    const inherited = getComputedStyle(input.element()).color;

    await userEvent.click(input);
    await expect.poll(() => getComputedStyle(input.element()).color).not.toBe(inherited);

    await userEvent.tab();
    await expect.poll(() => getComputedStyle(input.element()).color).toBe(inherited);
  });

  test('centers reset on control, hint below', async () => {
    await render(
      <TooltipProvider>
        <Row hint="Type a column and press Enter." id="guides" label="Visual guides" onReset={() => {}}>
          <Input aria-label="Add guide" className="h-7 w-60" />
        </Row>
      </TooltipProvider>,
    );
    const reset = page.getByRole('button', { name: 'Reset Visual guides' }).element().getBoundingClientRect();
    const control = page.getByRole('textbox', { name: 'Add guide' }).element().getBoundingClientRect();
    const hint = page.getByText('Type a column and press Enter.').element().getBoundingClientRect();

    expect(reset.top + reset.height / 2).toBe(control.top + control.height / 2);
    expect(hint.top).toBeGreaterThanOrEqual(control.bottom);
    expect(hint.left).toBe(control.left);
  });
});
