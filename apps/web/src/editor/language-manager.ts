import type { LanguageDescription } from '@codemirror/language';
import { languages as DEFAULT_LANGUAGES } from '@codemirror/language-data';
import type { EditorLanguages, LanguageServer } from '@elsewise/frontend-plugin';
import { type Scope, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';

/**
 * The languages and their language servers as plugins see them.
 */
export class LanguageManager implements EditorLanguages {
  #addedLanguages: readonly (readonly LanguageDescription[])[] = [DEFAULT_LANGUAGES];
  readonly #currentLanguages = new ValueNotifier<readonly LanguageDescription[]>(DEFAULT_LANGUAGES);
  #addedServers: readonly (readonly LanguageServer[])[] = [];
  readonly #currentServers = new ValueNotifier<readonly LanguageServer[]>([], { equals: Object.is });

  /**
   * The languages, sorted by most recently added, then the built-in ones.
   */
  get languages(): ValueListenable<readonly LanguageDescription[]> {
    return this.#currentLanguages;
  }

  add(scope: Scope, languages: readonly LanguageDescription[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...languages];
    this.#addedLanguages = [added, ...this.#addedLanguages];
    this.#currentLanguages.set(this.#addedLanguages.flat());
    scope.add(() => {
      this.#addedLanguages = this.#addedLanguages.filter((other) => other !== added);
      this.#currentLanguages.set(this.#addedLanguages.flat());
    });
  }

  /**
   * The language servers, sorted by most recently added.
   */
  get servers(): ValueListenable<readonly LanguageServer[]> {
    return this.#currentServers;
  }

  addServers(scope: Scope, servers: readonly LanguageServer[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...servers];
    this.#addedServers = [added, ...this.#addedServers];
    this.#currentServers.set(this.#addedServers.flat());
    scope.add(() => {
      this.#addedServers = this.#addedServers.filter((other) => other !== added);
      this.#currentServers.set(this.#addedServers.flat());
    });
  }
}
