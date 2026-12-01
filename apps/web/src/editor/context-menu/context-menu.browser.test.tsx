import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_COMMAND_GROUPS, type EditorCommand } from '@elsewise/frontend-plugin';
import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { ApplicationManager } from '@/application-manager';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import { builtInApplication } from '../../../test/commands';
import { group, item, labels, menuitem, mount, open, submenu } from '../../../test/context-menu';

// Returns an editor command with `id` whose label is `id`, with `run` and the `rest` of its fields.
function command(id: string, run: EditorCommand['run'] = () => true): EditorCommand {
  return { scope: 'editor', group: DEFAULT_COMMAND_GROUPS.editor.id, id, label: id, run };
}

// Returns an editor whose commands are `commands`, and the application.
function setUp(commands: readonly EditorCommand[]): [EditorManager, ApplicationManager] {
  const editor = new EditorManager(new DiffManager());
  const application = builtInApplication({ editor });
  application.commands.add(APPLICATION_SCOPE, commands);
  return [editor, application];
}

describe('EditorContextMenu', () => {
  test('runs command with view on click', async () => {
    const run = vi.fn();
    const [editor, application] = setUp([command('Item', run)]);
    editor.addContextMenu(APPLICATION_SCOPE, [group('a', [item('Item')])]);
    const view = await mount(editor, application);

    await open(view, 0);
    await userEvent.click(menuitem('Item'));
    await vi.waitFor(() => expect(run).toHaveBeenCalledWith(application, view));
  });

  test('focuses editor before running item', async () => {
    let focused: boolean | undefined;
    const [editor, application] = setUp([command('Item', (_, view) => (focused = view.hasFocus))]);
    editor.addContextMenu(APPLICATION_SCOPE, [group('a', [item('Item')])]);
    const view = await mount(editor, application);

    await open(view, 0);
    await userEvent.click(menuitem('Item'));
    await vi.waitFor(() => expect(focused).toBe(true));
  });

  test('fills submenu from several additions, until item disposed', async () => {
    const [editor, application] = setUp([command('A'), command('B'), command('Item')]);
    editor.addContextMenu(APPLICATION_SCOPE, [group('base', [item('Item')], 0)]);
    const scope = APPLICATION_SCOPE.child();
    editor.addContextMenu(scope, [group('plugin', [submenu('more', 'More')]), group('inner', [item('A')], 0, 'more')]);
    editor.addContextMenu(APPLICATION_SCOPE, [group('plugin', []), group('inner', [item('B')], 0, 'more')]);
    const view = await mount(editor, application);

    await open(view, 0);
    await userEvent.click(menuitem('More'));
    await expect.element(menuitem('A')).toBeVisible();
    await expect.element(menuitem('B')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');

    await scope.dispose();
    await open(view, 0);
    expect(labels()).toEqual(['Item', '-', 'Show context actions', '-', 'Paste', '-', 'Compare with']);
    expect(menuitem('More').query()).toBeNull();
  });
});

describe('RIGHT_CLICK_CONTEXT_MENU', () => {
  test('moves caret to right-click outside selection, and keeps it inside', async () => {
    const [editor, application] = setUp([command('Item')]);
    editor.addContextMenu(APPLICATION_SCOPE, [group('a', [item('Item')])]);
    const view = await mount(editor, application);
    const second = view.state.doc.line(2);

    await open(view, second.from + 8);
    expect(view.state.selection.main.head).toBe(second.from + 8);
    await userEvent.keyboard('{Escape}');

    view.dispatch({ selection: { anchor: second.from, head: second.to } });
    await open(view, second.from + 8);
    expect(view.state.selection.main.from).toBe(second.from);
    expect(view.state.selection.main.to).toBe(second.to);
  });
});
