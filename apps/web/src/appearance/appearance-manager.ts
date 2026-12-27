import type { ActiveTheme, Appearance } from '@elsewise/frontend-plugin';
import type { Disposable } from '@elsewise/otherwise';

export class AppearanceManager implements Appearance {
  readonly #brightnessListeners = new Set<(brightness: 'light' | 'dark') => void>();
  readonly #themeListeners = new Set<(theme: ActiveTheme) => void>();
  #currentBrightness: 'light' | 'dark';
  #currentTheme: ActiveTheme;

  constructor(currentBrightness: 'light' | 'dark', currentTheme: ActiveTheme) {
    this.#currentBrightness = currentBrightness;
    this.#currentTheme = currentTheme;
  }

  get brightness(): 'light' | 'dark' {
    return this.#currentBrightness;
  }

  /**
   * Sets the brightness, and calls the listeners only if it changed.
   */
  set brightness(brightness: 'light' | 'dark') {
    if (brightness === this.#currentBrightness) {
      return;
    }

    this.#currentBrightness = brightness;
    for (const listener of this.#brightnessListeners) {
      try {
        listener(brightness);
      } catch (error) {
        console.error('Brightness listener failed', error);
      }
    }
  }

  onBrightnessChange(listener: (brightness: 'light' | 'dark') => void): Disposable {
    this.#brightnessListeners.add(listener);
    return () => {
      this.#brightnessListeners.delete(listener);
    };
  }

  get theme(): ActiveTheme {
    return this.#currentTheme;
  }

  /**
   * Sets the theme, and calls the listeners only if it changed.
   */
  set theme(theme: ActiveTheme) {
    if (theme === this.#currentTheme) {
      return;
    }

    this.#currentTheme = theme;
    for (const listener of this.#themeListeners) {
      try {
        listener(theme);
      } catch (error) {
        console.error('Theme listener failed', error);
      }
    }
  }

  onThemeChange(listener: (theme: ActiveTheme) => void): Disposable {
    this.#themeListeners.add(listener);
    return () => {
      this.#themeListeners.delete(listener);
    };
  }
}
