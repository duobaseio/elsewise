import { LanguageDescription } from '@codemirror/language';
import { languages as DEFAULT_LANGUAGES } from '@codemirror/language-data';
import { APPLICATION_SCOPE } from '@elsewise/core';
import type { LanguageServer } from '@elsewise/frontend-plugin';
import { describe, expect, test } from 'vitest';
import { LanguageManager } from '@/editor/language-manager';

// Returns a language named `name` whose grammar never loads.
function language(name: string): LanguageDescription {
  return LanguageDescription.of({ name, extensions: ['toy'], load: () => new Promise(() => {}) });
}

// Returns a language server with `id` that never starts.
function server(id: string): LanguageServer {
  return { id, name: id, languages: { Toy: 'toy' }, start: () => new Promise(() => {}) };
}

describe('add', () => {
  test('prepends languages until disposed', async () => {
    const manager = new LanguageManager(() => {});
    const first = [language('a'), language('b')];
    const second = [language('c')];
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, first);
    manager.add(APPLICATION_SCOPE, second);

    expect(manager.languages).toEqual([...second, ...first, ...DEFAULT_LANGUAGES]);

    await scope.dispose();

    expect(manager.languages).toEqual([...second, ...DEFAULT_LANGUAGES]);
  });

  test('removes only disposed addition when added twice', async () => {
    const manager = new LanguageManager(() => {});
    const languages = [language('a')];
    const scope = APPLICATION_SCOPE.child();
    manager.add(scope, languages);
    manager.add(APPLICATION_SCOPE, languages);
    await scope.dispose();

    expect(manager.languages).toEqual([...languages, ...DEFAULT_LANGUAGES]);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const manager = new LanguageManager(() => {});
    manager.add(scope, [language('a')]);

    expect(manager.languages).toEqual(DEFAULT_LANGUAGES);
  });
});

describe('addServers', () => {
  test('prepends servers until disposed', async () => {
    const manager = new LanguageManager(() => {});
    const first = [server('a'), server('b')];
    const second = [server('c')];
    const scope = APPLICATION_SCOPE.child();
    manager.addServers(scope, first);
    manager.addServers(APPLICATION_SCOPE, second);

    expect(manager.servers).toEqual([...second, ...first]);

    await scope.dispose();

    expect(manager.servers).toEqual(second);
  });

  test('removes only disposed addition when added twice', async () => {
    const manager = new LanguageManager(() => {});
    const servers = [server('a')];
    const scope = APPLICATION_SCOPE.child();
    manager.addServers(scope, servers);
    manager.addServers(APPLICATION_SCOPE, servers);
    await scope.dispose();

    expect(manager.servers).toEqual(servers);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    await scope.dispose();

    const manager = new LanguageManager(() => {});
    manager.addServers(scope, [server('a')]);

    expect(manager.servers).toEqual([]);
  });
});
