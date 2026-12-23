import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { SearchAddon } from '@xterm/addon-search';
import { Terminal } from '@xterm/xterm';
import { createRef } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import { SearchBar } from '@/terminal/search/search-bar';

test.each(THEMES)('terminal search bar (%s)', async (theme) => {
  // A terminal outside the sheet, whose buffer the bar searches.
  const host = document.createElement('div');
  document.body.append(host);
  const terminal = new Terminal({ allowProposedApi: true });
  const search = new SearchAddon();
  terminal.loadAddon(search);
  terminal.open(host);
  onTestFinished(() => {
    terminal.dispose();
    host.remove();
  });
  await new Promise<void>((resolve) => terminal.write('session one\r\nsession two\r\nsession three', resolve));
  const application = testApplication({
    frontend: {
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
    },
  });
  const { background, foreground } = application.appearance.theme.get().terminal;

  render(
    <div
      className="relative font-sans"
      data-brightness={theme}
      data-testid="sheet"
      style={{ width: 560, height: 96, background, color: foreground }}
    >
      <ApplicationManagerContext value={application}>
        <SearchBar
          decorations={{ matchOverviewRuler: '#000000', activeMatchColorOverviewRuler: '#000000' }}
          field={createRef()}
          query={{ query: 'session', caseSensitive: false, wholeWord: false, regex: false }}
          onChange={() => {}}
          onClose={() => {}}
          search={search}
        />
      </ApplicationManagerContext>
    </div>,
  );
  await expect.element(page.getByRole('status')).toHaveTextContent('1/3');

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`terminal-search-bar-${theme}`);
});
