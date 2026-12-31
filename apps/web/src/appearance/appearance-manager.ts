import type { ActiveTheme, Appearance } from '@elsewise/frontend-plugin';
import { ValueNotifier } from '@elsewise/otherwise';

export class AppearanceManager implements Appearance {
  readonly brightness: ValueNotifier<'light' | 'dark'>;
  readonly theme: ValueNotifier<ActiveTheme>;

  constructor(brightness: 'light' | 'dark', theme: ActiveTheme) {
    this.brightness = new ValueNotifier(brightness);
    this.theme = new ValueNotifier(theme);
  }
}
