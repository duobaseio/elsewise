import { HighlightProvider } from '@elsewise/components/components/settings';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Appearance } from '@/routes/settings/local/appearance';

// Renders the appearance page on a sheet in `theme`.
async function mount(theme: (typeof THEMES)[number]) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div
          className="bg-background font-sans text-foreground"
          data-brightness={theme}
          data-testid="sheet"
          style={{ width: 800 }}
        >
          <HighlightProvider id="theme">
            <Appearance />
          </HighlightProvider>
        </div>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await render(
    <Providers application={testApplication()}>
      <RouterProvider router={router} />
    </Providers>,
  );
  await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
}

test.each(THEMES)('appearance (%s)', async (theme) => {
  await mount(theme);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`appearance-${theme}`);
});
