import { type ActiveTheme, DEFAULT_FRONTEND_SETTINGS, Theme, type ThemeId } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import dracula from '@/appearance/bundled/dracula.json';
import { resolveActiveTheme, useActiveTheme, userThemesQuery } from '@/appearance/themes';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';

const DRACULA: ThemeId = { source: 'elsewise', id: 'dracula' };

const MISSING: ThemeId = { source: 'plugin', plugin: '@missing/plugin', id: 'dusk' };

describe('useActiveTheme', () => {
  test('follows interface theme for missing editor and terminal themes', async () => {
    const client = new QueryClient();
    client.setQueryData(userThemesQuery.queryKey, []);
    client.setQueryData(frontendSettingsQuery.queryKey, {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'dark', theme: DRACULA },
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, theme: MISSING },
      terminal: { ...DEFAULT_FRONTEND_SETTINGS.terminal, theme: MISSING },
    });
    const active: { current?: ActiveTheme } = {};
    await render(
      <QueryClientProvider client={client}>
        <PluginStoreContext value={new PluginStore()}>
          <Probe active={active} />
        </PluginStoreContext>
      </QueryClientProvider>,
    );

    const expected = resolveActiveTheme(Theme.parse(dracula), 'dark');
    expect(active.current?.editor).toEqual(expected.editor);
    expect(active.current?.terminal).toEqual(expected.terminal);
  });
});

function Probe({ active }: { active: { current?: ActiveTheme } }) {
  active.current = useActiveTheme();
  return null;
}
