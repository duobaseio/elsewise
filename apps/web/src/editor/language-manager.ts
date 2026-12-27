import type { LanguageDescription } from '@codemirror/language';
import { languages as DEFAULT_LANGUAGES } from '@codemirror/language-data';
import type { EditorLanguages, LanguageServer } from '@elsewise/frontend-plugin';
import type { Scope } from '@elsewise/otherwise';

/**
 * The languages and their language servers as plugins see them.
 */
export class LanguageManager implements EditorLanguages {
  #addedLanguages: readonly (readonly LanguageDescription[])[] = [DEFAULT_LANGUAGES];
  #currentLanguages: readonly LanguageDescription[] = DEFAULT_LANGUAGES;
  #addedServers: readonly (readonly LanguageServer[])[] = [];
  #currentServers: readonly LanguageServer[] = [];
  readonly #notify: () => void;

  constructor(notify: () => void) {
    this.#notify = notify;
  }

  /**
   * The languages, sorted by most recently added, then the built-in ones.
   */
  get languages(): readonly LanguageDescription[] {
    return this.#currentLanguages;
  }

  add(scope: Scope, languages: readonly LanguageDescription[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...languages];
    this.#addedLanguages = [added, ...this.#addedLanguages];
    this.#currentLanguages = this.#addedLanguages.flat();
    this.#notify();
    scope.add(() => {
      this.#addedLanguages = this.#addedLanguages.filter((other) => other !== added);
      this.#currentLanguages = this.#addedLanguages.flat();
      this.#notify();
    });
  }

  /**
   * The language servers, sorted by most recently added.
   */
  get servers(): readonly LanguageServer[] {
    return this.#currentServers;
  }

  addServers(scope: Scope, servers: readonly LanguageServer[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...servers];
    this.#addedServers = [added, ...this.#addedServers];
    this.#currentServers = this.#addedServers.flat();
    this.#notify();
    scope.add(() => {
      this.#addedServers = this.#addedServers.filter((other) => other !== added);
      this.#currentServers = this.#addedServers.flat();
      this.#notify();
    });
  }
}
