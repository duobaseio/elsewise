import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PatternHelp, PatternRow } from '@/routes/settings/local/-pattern-row';

import { forcePseudoStates, THEMES } from '../../../../sheet';

async function mount(theme: (typeof THEMES)[number], patterns: readonly string[]) {
  await render(
    <div
      className="bg-background p-8 font-sans text-foreground"
      data-brightness={theme}
      data-testid="sheet"
      style={{ width: 800 }}
    >
      <PatternRow
        id="hidden"
        label="Hidden files"
        description="Hide matching files and folders in the file tree."
        duplicate={(pattern) => `“${pattern}” is already hidden.`}
        patterns={patterns}
        onChange={() => {}}
        onReset={patterns === DEFAULT_FRONTEND_SETTINGS.fileTree.hidden ? undefined : () => {}}
      />
    </div>,
  );
}

test.each(THEMES)('pattern row selected (%s)', async (theme) => {
  await mount(theme, DEFAULT_FRONTEND_SETTINGS.fileTree.hidden);

  await userEvent.click(page.getByRole('option', { name: '.hg' }));
  await userEvent.keyboard('{Escape}');
  await forcePseudoStates([
    { selector: '[role="option"][aria-label=".svn"]', pseudoClasses: ['hover'] },
    { selector: '[aria-label="Remove .svn"]', pseudoClasses: ['hover'] },
  ]);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`pattern-row-selected-${theme}`);
});

test.each(THEMES)('pattern row duplicate (%s)', async (theme) => {
  await mount(theme, ['.git', 'node_modules/', 'src/gen']);

  await userEvent.click(page.getByRole('textbox', { name: 'Add pattern' }));
  await userEvent.keyboard('src/gen{Enter}');
  await expect.element(page.getByRole('textbox', { name: 'Add pattern' })).toHaveAttribute('aria-invalid', 'true');

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`pattern-row-duplicate-${theme}`);
});

test.each(THEMES)('pattern row empty (%s)', async (theme) => {
  await mount(theme, []);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`pattern-row-empty-${theme}`);
});

test.each(THEMES)('pattern row adding (%s)', async (theme) => {
  await mount(theme, ['.git', 'node_modules/']);

  await userEvent.click(page.getByRole('textbox', { name: 'Add pattern' }));

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`pattern-row-adding-${theme}`);
});

test.each(THEMES)('pattern-help (%s)', async (theme) => {
  await render(
    <div
      className="flex w-fit flex-col gap-4 bg-background p-3 font-sans text-sm text-popover-foreground *:overflow-hidden *:rounded-md *:bg-popover *:ring-1 *:ring-foreground/10"
      data-brightness={theme}
      data-testid="sheet"
    >
      <div>
        <PatternHelp />
      </div>
    </div>,
  );

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`pattern-help-${theme}`);
});
