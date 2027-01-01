import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { FileTree } from '@/routes/settings/local/file-tree';
import { builtInApplication } from '../../../../../commands';

import { THEMES } from '../../../../../sheet';

test.each(THEMES)('file tree (%s)', async (theme) => {
  const client = new QueryClient();
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={builtInApplication()}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <div
              className="bg-background font-sans text-foreground"
              data-brightness={theme}
              data-testid="sheet"
              style={{ width: 800 }}
            >
              <FileTree />
            </div>
          </WorkspaceStateStoreContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'File tree' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`file-tree-${theme}`);
});
