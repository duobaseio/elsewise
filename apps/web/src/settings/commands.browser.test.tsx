import { createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, test } from 'vitest';
import { OPEN_SETTINGS } from '@/settings/commands';
import { builtInApplication } from '../../test/commands';

describe('OPEN_SETTINGS', () => {
  async function open(pathname: string): Promise<string> {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: [pathname] }),
    });
    const application = builtInApplication();

    OPEN_SETTINGS.run({ ...application, router });

    await new Promise((resolve) => setTimeout(resolve));
    return router.history.location.pathname;
  }

  test('opens settings', async () => {
    await expect(open('/Elsewise/Singapore')).resolves.toBe('/settings');
  });

  test('keeps open settings page', async () => {
    await expect(open('/settings/local/terminal')).resolves.toBe('/settings/local/terminal');
  });
});
