import { EditorView } from '@codemirror/view';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import { PreviewLayout } from '@/editor/layouts/preview-layout';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { builtInApplication } from '../../../test/commands';

const CODE = ['alpha', 'beta', 'gamma'].join('\n');

// Renders a `PreviewLayout` of `CODE` in the app's contexts, and returns its view.
async function mount(editor = new EditorManager(new DiffManager())) {
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, DEFAULT_FRONTEND_SETTINGS);
  const application = builtInApplication({ editor });
  const screen = await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <LanguageServersContext value={new LanguageServers(editor)}>
            <div style={{ height: 300 }}>
              <PreviewLayout code={CODE} relativePath="main.txt" settings={DEFAULT_FRONTEND_SETTINGS.editor} />
            </div>
          </LanguageServersContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.poll(() => screen.container.querySelector('.cm-editor')).not.toBeNull();

  const element = screen.container.querySelector<HTMLElement>('.cm-editor') as HTMLElement;
  const view = EditorView.findFromDOM(element);
  if (view === null) {
    throw new Error('missing editor');
  }
  return view;
}

describe('PreviewLayout', () => {
  test('leaves out plugins', async () => {
    const editor = new EditorManager(new DiffManager());
    const called = vi.fn(() => []);
    editor.addExtensions(APPLICATION_SCOPE, [EditorView.contentAttributes.of({ 'data-plugin': '' }), called]);
    const view = await mount(editor);

    expect(view.contentDOM.dataset.plugin).toBeUndefined();
    expect(called).not.toHaveBeenCalled();
  });

  test('indents with tab', async () => {
    const view = await mount();
    view.focus();
    view.dispatch({ selection: { anchor: 0 } });

    await userEvent.keyboard('delta{Tab}');

    expect(view.state.doc.line(1).text).toBe('  deltaalpha');
  });

  test('undoes typing', async () => {
    const view = await mount();
    view.focus();
    view.dispatch({ selection: { anchor: 0 } });

    await userEvent.keyboard('delta');
    expect(view.state.doc.line(1).text).toBe('deltaalpha');
    await userEvent.keyboard('{Meta>}z{/Meta}');

    expect(view.state.doc.toString()).toBe(CODE);
  });

  test('leaves out scrollbar markers', async () => {
    const view = await mount();

    expect(view.dom.querySelector('.cm-scrollbar-markers')).toBeNull();
  });
});
