import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { FileTree } from '@/routes/settings/local/file-tree';

test.each(THEMES)('file tree (%s)', async (theme) => {
  await render(
    <Providers application={testApplication()}>
      <div
        className="bg-background font-sans text-foreground"
        data-brightness={theme}
        data-testid="sheet"
        style={{ width: 800 }}
      >
        <FileTree />
      </div>
    </Providers>,
  );
  await expect.element(page.getByRole('heading', { name: 'File tree' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`file-tree-${theme}`);
});
