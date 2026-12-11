import { HighlightProvider } from '@elsewise/components/components/settings';
import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AppearanceManager } from '@/appearance/appearance-manager';
import { resolveActiveTheme } from '@/appearance/themes';
import { ApplicationManagerContext } from '@/application-context';
import { DaemonsManager } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { Editor } from '@/routes/settings/local/editor';
import { frontendSettingsQuery } from '@/settings/settings';
import { SettingsManager } from '@/settings/settings-manager';
import { builtInApplication } from '../../../../../commands';
import { settlePreview } from '../../../../../preview';

import { THEMES } from '../../../../../sheet';

test.each(THEMES)('editor (%s)', async (theme) => {
  // Wide enough for the preview's longest line, and tall enough for every row.
  await page.viewport(1700, 1140);
  // The preview takes the editor's colors for the brightness in the settings.
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, {
    ...DEFAULT_FRONTEND_SETTINGS,
    appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
  });
  const editor = new EditorManager(new DiffManager());
  const settings = new SettingsManager(new DaemonsManager(client));
  const application = builtInApplication({
    appearance: new AppearanceManager(theme, resolveActiveTheme(undefined, theme)),
    editor,
    settings,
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
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <LanguageServersContext value={new LanguageServers(editor)}>
            <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
              <RouterProvider router={router} />
            </WorkspaceStateStoreContext>
          </LanguageServersContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
  await settlePreview();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`editor-${theme}`);
});
