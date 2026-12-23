import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Language } from '@/routes/settings/local/editor/$language';

// Mounts the page of `language`, `width` wide, with `languages` listed, and waits for its heading `label`.
async function mount(
  theme: 'light' | 'dark',
  language: string,
  label: string,
  languages: FrontendSettings['editor']['languages'],
  width: number,
) {
  await page.viewport(width, 640);
  // The preview takes the editor's colors for the brightness in the settings.
  const application = testApplication({
    frontend: {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, languages },
    },
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div
          className="bg-background font-sans text-foreground"
          data-brightness={theme}
          data-testid="sheet"
          style={{ width, height: 640 }}
        >
          <Language language={language} />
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
  await expect.element(page.getByRole('heading', { name: label })).toBeVisible();
}

test.each(THEMES)('language missing preview (%s)', async (theme) => {
  await mount(theme, 'Elm', 'Elm', { Elm: {} }, 1200);
  await expect.element(page.getByText('No preview for this language.')).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`language-none-${theme}`);
});
