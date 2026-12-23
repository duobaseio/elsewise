import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  DEFAULT_COMMAND_GROUPS,
  type EditorCommand,
  type TerminalCommand,
  type TerminalView,
} from '@elsewise/frontend-plugin';
import { testApplication } from '@test/application';
import { Terminal as XTerm } from '@xterm/xterm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { editorKeymap, terminalKeymap } from '@/command/keymap/keymap';

const views: EditorView[] = [];
const terminals: XTerm[] = [];

afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
  }
  for (const terminal of terminals.splice(0)) {
    terminal.dispose();
  }
});

// Opens an editor with the keys of `added`, which are added in order, above a keymap that binds Ctrl-k to `fallback`.
function open(fallback: () => boolean, ...added: EditorCommand[]): EditorView {
  const commands = testApplication().commands;
  for (const command of added) {
    commands.add(APPLICATION_SCOPE, [command]);
  }
  const view = new EditorView({
    state: EditorState.create({
      extensions: [
        keymap.of([{ key: 'Ctrl-k', run: fallback }]),
        editorKeymap(commands, commands.keymap.get().keys.editor),
      ],
    }),
    parent: document.body,
  });
  views.push(view);
  return view;
}

// Presses Ctrl-k in `view`, or K with `init`'s modifiers.
function press(view: EditorView, init: KeyboardEventInit = { key: 'k', ctrlKey: true }) {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'KeyK', keyCode: 75, bubbles: true, cancelable: true, ...init }),
  );
}

describe('editorKeymap', () => {
  test('runs command against view', () => {
    const run = vi.fn<EditorCommand['run']>(() => true);
    const fallback = vi.fn(() => true);
    const view = open(fallback, {
      id: 'a',
      label: 'A',
      scope: 'editor',
      group: DEFAULT_COMMAND_GROUPS.editor.id,
      defaultKeys: ['Ctrl-k'],
      run,
    });
    press(view);

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.lastCall?.[1]).toBe(view);
    expect(fallback).not.toHaveBeenCalled();
  });

  test('runs later-added command first', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const view = open(
      () => true,
      {
        id: 'first',
        label: 'First',
        scope: 'editor',
        group: DEFAULT_COMMAND_GROUPS.editor.id,
        defaultKeys: ['Ctrl-k'],
        run: first,
      },
      {
        id: 'second',
        label: 'Second',
        scope: 'editor',
        group: DEFAULT_COMMAND_GROUPS.editor.id,
        defaultKeys: ['Ctrl-k'],
        run: second,
      },
    );
    press(view);

    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });

  test('runs uppercase letter held with Shift alone', () => {
    const run = vi.fn(() => true);
    const view = open(() => true, {
      id: 'a',
      label: 'A',
      scope: 'editor',
      group: DEFAULT_COMMAND_GROUPS.editor.id,
      defaultKeys: ['Shift-K'],
      run,
    });
    press(view, { key: 'K', shiftKey: true });

    expect(run).toHaveBeenCalledOnce();
  });

  test('falls through disabled command', () => {
    const run = vi.fn(() => true);
    const fallback = vi.fn(() => true);
    const view = open(fallback, {
      id: 'a',
      label: 'A',
      scope: 'editor',
      group: DEFAULT_COMMAND_GROUPS.editor.id,
      defaultKeys: ['Ctrl-k'],
      enabled: () => false,
      run,
    });
    press(view);

    expect(run).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledOnce();
  });

  test('falls through command returning false', () => {
    const first = vi.fn(() => false);
    const second = vi.fn(() => false);
    const fallback = vi.fn(() => true);
    const view = open(
      fallback,
      {
        id: 'first',
        label: 'First',
        scope: 'editor',
        group: DEFAULT_COMMAND_GROUPS.editor.id,
        defaultKeys: ['Ctrl-k'],
        run: first,
      },
      {
        id: 'second',
        label: 'Second',
        scope: 'editor',
        group: DEFAULT_COMMAND_GROUPS.editor.id,
        defaultKeys: ['Ctrl-k'],
        run: second,
      },
    );
    press(view);

    expect(second).toHaveBeenCalledBefore(first);
    expect(first).toHaveBeenCalledBefore(fallback);
  });
});

// Opens a terminal with the keys of `added`, which are added in order. Returns it and what it sends to the shell.
function openTerminal(...added: TerminalCommand[]) {
  const commands = testApplication().commands;
  for (const command of added) {
    commands.add(APPLICATION_SCOPE, [command]);
  }
  const terminal = new XTerm();
  terminal.loadAddon(
    terminalKeymap(commands, (xterm) => ({ session: {}, terminal: xterm }) as unknown as TerminalView),
  );
  terminal.open(document.body);
  terminals.push(terminal);
  const sent = vi.fn<(data: string) => void>();
  terminal.onData(sent);
  return { terminal, sent };
}

// Presses Ctrl-k in `terminal`.
function pressTerminal(terminal: XTerm) {
  terminal.textarea?.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'k',
      code: 'KeyK',
      keyCode: 75,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
}

describe('terminalKeymap', () => {
  test('runs command against terminal, keeping key from shell', () => {
    const run = vi.fn<TerminalCommand['run']>(() => true);
    const { terminal, sent } = openTerminal({
      id: 'a',
      label: 'A',
      scope: 'terminal',
      group: DEFAULT_COMMAND_GROUPS.terminal.id,
      defaultKeys: ['Ctrl-k'],
      run,
    });
    pressTerminal(terminal);

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.lastCall?.[1]?.terminal).toBe(terminal);
    expect(sent).not.toHaveBeenCalled();
  });

  test('leaves key that closes panel to dock, keeping it from shell', () => {
    const commands = testApplication({}, 'linux').commands;
    const terminal = new XTerm();
    terminal.loadAddon(
      terminalKeymap(commands, (xterm) => ({ session: {}, terminal: xterm }) as unknown as TerminalView),
    );
    terminal.open(document.body);
    terminals.push(terminal);
    const sent = vi.fn<(data: string) => void>();
    terminal.onData(sent);
    const reached = vi.fn<(event: KeyboardEvent) => void>();
    document.body.addEventListener('keydown', reached, { once: true });

    terminal.textarea?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'F4',
        code: 'F4',
        keyCode: 115,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(sent).not.toHaveBeenCalled();
    expect(reached).toHaveBeenCalledOnce();
    expect(reached.mock.lastCall?.[0].defaultPrevented).toBe(false);
  });

  test('sends key of other panel command to shell', () => {
    const commands = testApplication().commands;
    commands.add(APPLICATION_SCOPE, [
      {
        id: 'a',
        label: 'A',
        scope: 'panel',
        group: DEFAULT_COMMAND_GROUPS.panel.id,
        defaultKeys: ['Ctrl-k'],
        run: () => true,
      },
    ]);
    const terminal = new XTerm();
    terminal.loadAddon(
      terminalKeymap(commands, (xterm) => ({ session: {}, terminal: xterm }) as unknown as TerminalView),
    );
    terminal.open(document.body);
    terminals.push(terminal);
    const sent = vi.fn<(data: string) => void>();
    terminal.onData(sent);

    pressTerminal(terminal);

    expect(sent).toHaveBeenCalledWith('\x0b');
  });

  test('sends unbound key to shell', () => {
    const { terminal, sent } = openTerminal();
    pressTerminal(terminal);

    expect(sent).toHaveBeenCalledWith('\x0b');
  });

  test('sends key of disabled command to shell', () => {
    const run = vi.fn(() => true);
    const { terminal, sent } = openTerminal({
      id: 'a',
      label: 'A',
      scope: 'terminal',
      group: DEFAULT_COMMAND_GROUPS.terminal.id,
      defaultKeys: ['Ctrl-k'],
      enabled: () => false,
      run,
    });
    pressTerminal(terminal);

    expect(run).not.toHaveBeenCalled();
    expect(sent).toHaveBeenCalledWith('\x0b');
  });

  test('sends key of commands returning false to shell', () => {
    const first = vi.fn(() => false);
    const second = vi.fn(() => false);
    const { terminal, sent } = openTerminal(
      {
        id: 'first',
        label: 'First',
        scope: 'terminal',
        group: DEFAULT_COMMAND_GROUPS.terminal.id,
        defaultKeys: ['Ctrl-k'],
        run: first,
      },
      {
        id: 'second',
        label: 'Second',
        scope: 'terminal',
        group: DEFAULT_COMMAND_GROUPS.terminal.id,
        defaultKeys: ['Ctrl-k'],
        run: second,
      },
    );
    pressTerminal(terminal);

    expect(second).toHaveBeenCalledBefore(first);
    expect(sent).toHaveBeenCalledWith('\x0b');
  });
});
