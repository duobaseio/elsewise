import type { LanguageDescription } from '@codemirror/language';
import { languages as DEFAULT_LANGUAGES } from '@codemirror/language-data';
import type { EditorLanguages, LanguageServer, ReadonlySignal, Scope } from '@elsewise/frontend-plugin';
import { computed, observable } from 'mobx';

/**
 * The languages and their language servers as plugins see them.
 */
export class LanguageManager implements EditorLanguages {
  /**
   * The languages, sorted by most recently added, then the built-in ones.
   */
  readonly languages: ReadonlySignal<readonly LanguageDescription[]> = computed(
    () => this.#addedLanguages.get().flat(),
    {
      keepAlive: true,
    },
  );

  /**
   * The language servers, sorted by most recently added.
   */
  readonly servers: ReadonlySignal<readonly LanguageServer[]> = computed(() => this.#addedServers.get().flat(), {
    keepAlive: true,
  });

  readonly #addedLanguages = observable.box<readonly (readonly LanguageDescription[])[]>([DEFAULT_LANGUAGES], {
    deep: false,
  });
  readonly #addedServers = observable.box<readonly (readonly LanguageServer[])[]>([], { deep: false });

  add(scope: Scope, languages: readonly LanguageDescription[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...languages];
    this.#addedLanguages.set([added, ...this.#addedLanguages.get()]);
    scope.add(() => {
      this.#addedLanguages.set(this.#addedLanguages.get().filter((other) => other !== added));
    });
  }

  addServers(scope: Scope, servers: readonly LanguageServer[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...servers];
    this.#addedServers.set([added, ...this.#addedServers.get()]);
    scope.add(() => {
      this.#addedServers.set(this.#addedServers.get().filter((other) => other !== added));
    });
  }
}
