import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import { OPEN_SETTINGS } from '@/settings/settings';
import { builtInApplication } from '../../../test/commands';
import { Route } from './route';

test('sizes settings button by density, keeping icon in place', async () => {
  onTestFinished(() => {
    delete document.documentElement.dataset.density;
  });
  const router = createRouter({
    routeTree: createRootRoute({ component: Route.options.component }),
    history: createMemoryHistory(),
  });
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <ApplicationManagerContext value={builtInApplication()}>
        <RouterProvider router={router} />
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  const button = page.getByRole('button', { name: OPEN_SETTINGS.label });
  await expect.element(button).toBeVisible();
  const icon = button.element().querySelector('svg');
  if (icon === null) {
    throw new Error('no icon');
  }

  document.documentElement.dataset.density = 'comfortable';
  const comfortable = icon.getBoundingClientRect().toJSON();
  expect(button.element().getBoundingClientRect().toJSON()).toMatchObject({ width: 38, height: 38 });

  document.documentElement.dataset.density = 'compact';
  expect(button.element().getBoundingClientRect().toJSON()).toMatchObject({ width: 32, height: 32 });
  expect(icon.getBoundingClientRect().toJSON()).toEqual(comfortable);
});
