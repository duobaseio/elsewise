import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { useWatch } from '@elsewise/frontend-plugin';
import type { ReactNode } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext, useApplicationManager } from '@/application-manager';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { ThemeSelect } from '@/routes/settings/local/-theme';
import { appearanceManager } from '../../../../appearance';
import { builtInApplication } from '../../../../commands';
import { pluginStore } from '../../../../plugins';
import { THEMES } from '../../../../sheet';

const NIGHT = { name: 'Night', dark: { interface: { background: '#000000' }, editor: {}, terminal: {} } };

const PLUGIN: InstalledFrontendPlugin = {
  manifest: {
    id: '@example/plugin',
    name: 'Example',
    version: '1.0.0',
    elsewise: '^1.0.0',
    frontend: { main: 'main.js' },
  },
  enabled: true,
  themes: [{ id: 'night', theme: NIGHT }],
  keymaps: [],
  systemIconThemes: [],
  fileIconThemes: [],
  fileIcons: { icons: {} },
  url: '',
};

const ELSEWISE = { source: 'elsewise', id: 'elsewise' } as const;

// Opens `select` on a sheet in `theme`, with `PLUGIN` installed and a user theme.
async function open(theme: (typeof THEMES)[number], select: ReactNode) {
  // The popup is portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const store = await pluginStore([PLUGIN]);
  const application = builtInApplication({
    appearance: appearanceManager({
      plugins: store.plugins,
      themes: [{ id: 'midnight', theme: { ...NIGHT, name: 'Midnight' } }],
    }),
  });
  await render(
    <PluginStoreContext value={store}>
      <ApplicationManagerContext value={application}>
        <div
          className="bg-background p-2 font-sans text-foreground"
          data-brightness={theme}
          data-testid="sheet"
          style={{ width: 320, height: 560 }}
        >
          {select}
        </div>
      </ApplicationManagerContext>
    </PluginStoreContext>,
  );

  await userEvent.click(page.getByRole('combobox', { name: 'Theme' }));
  await expect.element(page.getByRole('option', { name: 'Elsewise' })).toBeVisible();
}

function Fixed() {
  return (
    <ThemeSelect
      label="Theme"
      themes={useWatch(useApplicationManager().appearance.themes)}
      theme={ELSEWISE}
      onChange={() => {}}
    />
  );
}

function Inheritable() {
  return (
    <ThemeSelect
      inheritable
      label="Theme"
      themes={useWatch(useApplicationManager().appearance.themes)}
      theme={null}
      onChange={() => {}}
    />
  );
}

test.each(THEMES)('theme select (%s)', async (theme) => {
  await open(theme, <Fixed />);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`theme-select-${theme}`);
});

test.each(THEMES)('theme select inheritable (%s)', async (theme) => {
  await open(theme, <Inheritable />);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`theme-select-inheritable-${theme}`);
});

test.each(THEMES)('theme select search (%s)', async (theme) => {
  await open(theme, <Fixed />);
  // Matches a theme in every group, including those below the popup's scroll height.
  await userEvent.fill(page.getByPlaceholder('Search themes'), 'night');
  await expect.element(page.getByRole('option', { name: 'Midnight' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`theme-select-search-${theme}`);
});
