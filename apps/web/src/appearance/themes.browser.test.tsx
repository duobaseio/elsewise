import {
  type ActiveTheme,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type ThemeId,
} from '@elsewise/frontend-plugin';
import { Providers, testApplication } from '@test/application';
import { describe, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { useAppearance } from '@/appearance/appearance-manager';

const DRACULA: ThemeId = { source: 'elsewise', id: 'dracula' };

const MISSING: ThemeId = { source: 'plugin', plugin: '@missing/plugin', id: 'dusk' };

describe('useAppearance', () => {
  test('follows interface theme for missing editor and terminal themes', async () => {
    const settings = (theme: ThemeId): FrontendSettings => ({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'dark', theme: DRACULA },
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, theme },
      terminal: { ...DEFAULT_FRONTEND_SETTINGS.terminal, theme },
    });
    const active: { current?: ActiveTheme } = {};
    await render(
      <Providers application={testApplication({ frontend: settings(MISSING) })}>
        <Probe active={active} />
      </Providers>,
    );

    const expected = testApplication({ frontend: settings(DRACULA) }).appearance.theme.get();
    expect(active.current?.editor).toEqual(expected.editor);
    expect(active.current?.terminal).toEqual(expected.terminal);
  });
});

function Probe({ active }: { active: { current?: ActiveTheme } }) {
  active.current = useAppearance(({ theme }) => theme);
  return null;
}
