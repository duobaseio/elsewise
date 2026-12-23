import { HighlightProvider } from '@elsewise/components/components/settings';
import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Providers, testApplication } from '@test/application';
import { settlePreview } from '@test/preview';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Editor } from '@/routes/settings/local/editor';

test.each(THEMES)('editor (%s)', async (theme) => {
  // Wide enough for the preview's longest line, and tall enough for every row.
  await page.viewport(1700, 1140);
  // The preview takes the editor's colors for the brightness in the settings.
  const application = testApplication({
    frontend: {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
    },
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div
          className="bg-background font-sans text-foreground"
          data-brightness={theme}
          data-testid="sheet"
          style={{ width: 1700, height: 1140 }}
        >
          <HighlightProvider id="theme">
            <Editor />
          </HighlightProvider>
        </div>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await render(
    <Providers application={application}>
      <RouterProvider router={router} />
    </Providers>,
  );
  await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
  await settlePreview();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`editor-${theme}`);
});
