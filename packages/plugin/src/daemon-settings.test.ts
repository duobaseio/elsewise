import { describe, expect, test } from 'vitest';
import { DaemonSettings, DEFAULT_DAEMON_SETTINGS } from './daemon-settings';

describe('DaemonSettings', () => {
  test('defaults empty settings', () => {
    expect(DaemonSettings.parse({})).toEqual({
      terminal: {
        defaultName: 'Terminal',
        shell: null,
        environment: {},
        scrollback: 10000,
        saveDelay: 2000,
        maxQueuedBytes: 1024 * 1024,
      },
      fileSystem: {
        exclusions: ['**/.git/objects/', 'node_modules/'],
        readLimitBytes: 10 * 1024 * 1024,
        listingLimit: 10000,
        pollInterval: 5000,
        debounce: 50,
      },
      git: {
        readLimitBytes: 10 * 1024 * 1024,
        logLimit: 500,
        pollInterval: 5000,
        debounce: 100,
      },
      project: {
        readLimitBytes: 10 * 1024 * 1024,
      },
      plugins: {
        restartDelay: 1000,
        crashLimit: 3,
        crashWindow: 300000,
        closeTimeout: 20000,
      },
      shellEnvironment: {
        timeout: 10000,
      },
    });
  });

  test('defaults undefined sections', () => {
    expect(
      DaemonSettings.parse({
        terminal: undefined,
        fileSystem: undefined,
        git: undefined,
        project: undefined,
        plugins: undefined,
        shellEnvironment: undefined,
      }),
    ).toEqual(DEFAULT_DAEMON_SETTINGS);
  });

  test('defaults null sections', () => {
    expect(DaemonSettings.parse({ terminal: null, git: null })).toEqual(DEFAULT_DAEMON_SETTINGS);
  });

  test('falls back for invalid value', () => {
    expect(DaemonSettings.parse({ git: { logLimit: 'many', debounce: 20 } }).git).toEqual({
      ...DEFAULT_DAEMON_SETTINGS.git,
      debounce: 20,
    });
  });

  test('falls back for zero limit', () => {
    expect(DaemonSettings.parse({ fileSystem: { listingLimit: 0 } }).fileSystem.listingLimit).toBe(10000);
  });

  test('keeps zero debounce', () => {
    expect(DaemonSettings.parse({ fileSystem: { debounce: 0 } }).fileSystem.debounce).toBe(0);
  });

  test('drops unknown keys', () => {
    const settings = DaemonSettings.parse({
      editor: {},
      terminal: { theme: 'dark', scrollback: 2000 },
    });

    expect(settings).not.toHaveProperty('editor');
    expect(settings.terminal).not.toHaveProperty('theme');
    expect(settings.terminal.scrollback).toBe(2000);
  });

  test('keeps null shell', () => {
    expect(DaemonSettings.parse({ terminal: { shell: null } }).terminal.shell).toBeNull();
  });

  test.each(['/bin/zsh -l', `'/bin/bash'  -c "tmux new -A"`, String.raw`"C:\Program Files\Git\bin\bash.exe" -i`])(
    'keeps shell of %j as written',
    (shell) => {
      expect(DaemonSettings.parse({ terminal: { shell } }).terminal.shell).toBe(shell);
    },
  );

  test('trims shell', () => {
    expect(DaemonSettings.parse({ terminal: { shell: ' /bin/zsh -l ' } }).terminal.shell).toBe('/bin/zsh -l');
  });

  test.each(['', '  ', '/bin/zsh -c "tmux new', "it's", '"" -l', "''", { program: '/bin/zsh', args: ['-l'] }])(
    'falls back for shell of %j',
    (shell) => {
      expect(DaemonSettings.parse({ terminal: { shell } }).terminal.shell).toBeNull();
    },
  );

  test('keeps default name', () => {
    expect(DaemonSettings.parse({ terminal: { defaultName: ' Shell ' } }).terminal.defaultName).toBe('Shell');
  });

  test.each(['', '  ', 1])('falls back for default name of %j', (defaultName) => {
    expect(DaemonSettings.parse({ terminal: { defaultName } }).terminal.defaultName).toBe('Terminal');
  });

  test('keeps environment', () => {
    expect(DaemonSettings.parse({ terminal: { environment: { EDITOR: 'vim' } } }).terminal.environment).toEqual({
      EDITOR: 'vim',
    });
  });

  test.each(['', 'A=B'])('falls back for environment with name of %j', (name) => {
    expect(DaemonSettings.parse({ terminal: { environment: { [name]: 'vim' } } }).terminal.environment).toEqual({});
  });

  test('falls back for environment with non-string value', () => {
    expect(DaemonSettings.parse({ terminal: { environment: { DEBUG: 1 } } }).terminal.environment).toEqual({});
  });

  test.each([1000, 100000])('keeps scrollback of %i', (scrollback) => {
    expect(DaemonSettings.parse({ terminal: { scrollback } }).terminal.scrollback).toBe(scrollback);
  });

  test.each([999, 100001, 5000.5])('falls back for scrollback of %d', (scrollback) => {
    expect(DaemonSettings.parse({ terminal: { scrollback } }).terminal.scrollback).toBe(10000);
  });
});
