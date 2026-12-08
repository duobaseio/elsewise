import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EDITOR_TERMS } from '@/routes/settings/local/editor';
import { LanguageRows } from '@/routes/settings/local/editor/-language-rows';
import { THEMES } from '../../../../../sheet';

test.each(THEMES)('language rows overridden (%s)', async (theme) => {
  await render(
    <div
      className="flex flex-col gap-8 bg-background p-8 font-sans text-foreground"
      data-brightness={theme}
      data-testid="sheet"
      style={{ width: 800 }}
    >
      <LanguageRows
        values={{ ...DEFAULT_FRONTEND_SETTINGS.editor, tabSize: 2 }}
        overrides={{ tabSize: 2 }}
        terms={EDITOR_TERMS}
        onChange={() => {}}
        onReset={() => {}}
      />
    </div>,
  );
  await expect.element(page.getByRole('textbox', { name: 'Tab width' })).toHaveValue('2');

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`language-rows-overridden-${theme}`);
});
