import type { InstalledFrontendPlugin, LoadedFileIconTheme } from '@elsewise/bridge';
import { FileIcon, FileIconProvider } from '@elsewise/components/components/file-icon';
import { FileTree, useFileTree } from '@elsewise/components/components/file-tree';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { useActiveFileIcons, userFileIconThemesQuery } from '@/appearance/file-icons';
import { ApplicationManagerContext } from '@/application-manager';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { appearanceManager } from '../../test/appearance';
import { builtInApplication } from '../../test/commands';
import { pluginStore } from '../../test/plugins';

function svg(id: string): string {
  return `data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20id%3D%22${id}%22%2F%3E`;
}

const FLAT: LoadedFileIconTheme = {
  name: 'Flat',
  extensions: { ts: { light: svg('ts-light'), dark: svg('ts-dark') } },
  file: svg('file'),
  folder: svg('folder'),
};

const PLUGIN: InstalledFrontendPlugin = {
  manifest: { id: '@acme/icons', name: 'Icons', version: '1.0.0', elsewise: '^1.0.0', frontend: { main: 'main.js' } },
  enabled: true,
  themes: [],
  keymaps: [],
  systemIconThemes: [],
  fileIconThemes: [],
  fileIcons: { icons: { names: { 'main.tf': svg('tf') }, extensions: { ts: svg('plugin-ts') } } },
  url: '',
};

// Renders a tab's icon for each of `main.ts` and `main.tf`, and a file tree with both in `src`. Returns a function
// that updates the appearance settings.
async function mount(appearance: Partial<FrontendSettings['appearance']>) {
  const client = new QueryClient();
  const set = (appearance: Partial<FrontendSettings['appearance']>) =>
    client.setQueryData(frontendSettingsQuery.queryKey, {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, ...appearance },
    });
  set(appearance);
  client.setQueryData(userFileIconThemesQuery.queryKey, [{ id: 'flat', theme: FLAT }]);

  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={await pluginStore([PLUGIN])}>
        <ApplicationManagerContext value={builtInApplication({ appearance: appearanceManager({ client }) })}>
          <Harness />
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await vi.waitFor(() => expect(tree().querySelectorAll('[data-type="item"]')).toHaveLength(3));
  return set;
}

function Harness() {
  return (
    <FileIconProvider icons={useActiveFileIcons()}>
      <span data-testid="ts">
        <FileIcon name="main.ts" />
      </span>
      <span data-testid="tf">
        <FileIcon name="main.tf" />
      </span>
      <div className="h-64 w-72">
        <Tree />
      </div>
    </FileIconProvider>
  );
}

function Tree() {
  const model = useFileTree({ initialPaths: ['src/', 'src/main.ts', 'src/main.tf'], initialExpandedPaths: ['src/'] });
  return <FileTree model={model} />;
}

function tree(): ShadowRoot {
  const root = document.querySelector('file-tree-container')?.shadowRoot;
  if (root == null) {
    throw new Error('no file tree');
  }
  return root;
}

// Returns the image that the tab's icon for `main.<extension>` draws, if it draws one.
function tab(extension: 'ts' | 'tf'): string | null | undefined {
  return document.querySelector(`[data-testid="${extension}"] img`)?.getAttribute('src');
}

// Returns the image that the file tree's row for `path` draws, if it draws one.
function row(path: string): string | null | undefined {
  const symbol = tree()
    .querySelector(`[data-item-path="${path}"] [data-item-section="icon"] use`)
    ?.getAttribute('href');
  return symbol == null ? undefined : tree().querySelector(`symbol${symbol} > image`)?.getAttribute('href');
}

function folder(): string {
  const lane = tree().querySelector('[data-item-path="src/"] [data-item-section="icon"]');
  if (lane == null) {
    throw new Error('no folder');
  }
  return getComputedStyle(lane, '::after').backgroundImage;
}

describe('useActiveFileIcons', () => {
  test('follows selected theme', async () => {
    const set = await mount({ brightness: 'light' });
    expect(tab('ts')).toBeUndefined();
    expect(row('src/main.ts')).toBeUndefined();

    set({ brightness: 'light', fileIconTheme: { source: 'user', id: 'flat' } });

    await vi.waitFor(() => expect(tab('ts')).toBe(svg('ts-light')));
    await vi.waitFor(() => expect(row('src/main.ts')).toBe(svg('ts-light')));
    expect(folder()).toBe(`url("${svg('folder')}")`);
  });

  test('follows brightness', async () => {
    const set = await mount({ brightness: 'light', fileIconTheme: { source: 'user', id: 'flat' } });
    await vi.waitFor(() => expect(row('src/main.ts')).toBe(svg('ts-light')));

    set({ brightness: 'dark', fileIconTheme: { source: 'user', id: 'flat' } });

    await vi.waitFor(() => expect(tab('ts')).toBe(svg('ts-dark')));
    await vi.waitFor(() => expect(row('src/main.ts')).toBe(svg('ts-dark')));
  });

  test('adds plugin icons under theme', async () => {
    await mount({ brightness: 'light', fileIconTheme: { source: 'user', id: 'flat' } });

    await vi.waitFor(() => expect(row('src/main.tf')).toBe(svg('tf')));
    expect(tab('tf')).toBe(svg('tf'));
    expect(tab('ts')).toBe(svg('ts-light'));
  });

  test('falls back to Elsewise for missing theme', async () => {
    await mount({ brightness: 'light', fileIconTheme: { source: 'user', id: 'missing' } });

    expect(tab('ts')).toBeUndefined();
    expect(tab('tf')).toBe(svg('tf'));
    expect(row('src/main.tf')).toBe(svg('tf'));
  });
});
