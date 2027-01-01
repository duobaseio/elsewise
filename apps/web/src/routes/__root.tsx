import { FileIconProvider } from '@elsewise/components/components/file-icon';
import { IconProvider } from '@elsewise/components/components/icon';
import { Toaster } from '@elsewise/components/components/toast';
import { TooltipProvider } from '@elsewise/components/components/tooltip';
import { useWatch } from '@elsewise/frontend-plugin';
import { createRootRoute, Outlet } from '@tanstack/react-router';
import { useEffect, useLayoutEffect } from 'react';
import type { AppearanceManager } from '@/appearance/appearance-manager';
import { useActiveFileIcons } from '@/appearance/file-icons';
import { useActiveSystemIcons } from '@/appearance/system-icons';
import { useApplicationManager } from '@/application-manager';
import { installApplicationKeys, useSelectedKeymap } from '@/command/keymap/keymap';
import { DevToolsMenu } from '@/dev-tools/dev-tools-menu';
import { usePluginStore } from '@/plugins/plugin-store';
import { DEFAULT_FONTS } from '@/settings/fonts';
import { useFrontendSettings } from '@/settings/settings';

import '../styles.css';

export const Route = createRootRoute({
  component: RootComponent,
});

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'math',
  'emoji',
  'fangsong',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
]);

function RootComponent() {
  const plugins = usePluginStore();
  const application = useApplicationManager();
  const icons = useActiveSystemIcons();
  const fileIcons = useActiveFileIcons();
  const { keymap } = useSelectedKeymap();
  const frontend = useFrontendSettings(undefined);
  const { appearance, commands } = application;

  useCurrentTheme(appearance);
  useCurrentFonts();

  useLayoutEffect(() => {
    document.documentElement.dataset.density = frontend.appearance.density;
  }, [frontend.appearance.density]);

  useEffect(() => {
    commands.selected = keymap;
  }, [commands, keymap]);

  useEffect(() => installApplicationKeys(window, commands), [commands]);

  useEffect(() => {
    void plugins.enableAll(application).then(() => application.docks.closeSourcelessPanels());
    return () => {
      void plugins.disableAll();
    };
  }, [plugins, application]);

  return (
    <IconProvider icons={icons}>
      <FileIconProvider icons={fileIcons}>
        <TooltipProvider
          labelDelay={frontend.appearance.labelTooltipDelay}
          descriptionDelay={frontend.appearance.descriptionTooltipDelay}
        >
          <Toaster>
            <Outlet />
            {frontend.devTools.menu && <DevToolsMenu />}
          </Toaster>
        </TooltipProvider>
      </FileIconProvider>
    </IconProvider>
  );
}

/**
 * Applies the brightness and the interface's theme.
 */
function useCurrentTheme(appearance: AppearanceManager) {
  const brightnessSetting = useFrontendSettings(undefined, (settings) => settings.appearance.brightness);
  const brightness = useWatch(appearance.brightness);
  const theme = useWatch(appearance.theme);

  // Uses brightnessSetting instead of brightness to avoid a circular dependency.
  useLayoutEffect(() => window.bridge?.window?.setBrightness(brightnessSetting), [brightnessSetting]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.brightness = brightness;
    for (const [name, color] of Object.entries(theme.interface)) {
      root.style.setProperty(`--${name}`, color);
    }
    window.bridge?.window?.setBackground(getComputedStyle(document.body).backgroundColor);
  }, [brightness, theme]);
}

/**
 * Applies the interface's and editor's fonts.
 */
function useCurrentFonts() {
  const appearance = useFrontendSettings(undefined, (settings) => settings.appearance.font);
  const display = useFrontendSettings(undefined, (settings) => settings.appearance.displayFont);
  const editor = useFrontendSettings(undefined, (settings) => settings.editor.font);
  const lineNumberFontDelta = useFrontendSettings(undefined, (settings) => settings.editor.lineNumberFontDelta);

  useLayoutEffect(() => {
    const style = document.documentElement.style;
    const fonts = [
      { font: appearance, name: 'sans', text: 'base', fallback: "'Public Sans Variable', system-ui, sans-serif" },
      { font: editor, name: 'mono', text: 'code', fallback: "'JetBrains Mono Variable', monospace" },
    ];
    for (const { font, name, text, fallback } of fonts) {
      if (font.family === null) {
        style.removeProperty(`--font-${name}`);
      } else {
        // Generic family is a keyword, quoting it turns it into an installed font.
        const family = GENERIC_FAMILIES.has(font.family) ? font.family : JSON.stringify(font.family);
        style.setProperty(`--font-${name}`, `${family}, ${fallback}`);
      }

      if (display === null) {
        style.removeProperty('--font-display');
      } else {
        const family = GENERIC_FAMILIES.has(display) ? display : JSON.stringify(display);
        style.setProperty('--font-display', `${family}, 'Fraunces Variable', Georgia, serif`);
      }

      const grid = `round(calc(var(--text-${text}) * ${font.lineHeight}), 1px)`;
      style.setProperty(`--text-${text}`, `${font.size}px`);
      style.setProperty(`--text-${text}--line-height`, grid);
      if (name === 'mono') {
        style.setProperty('--text-code-gutter', `${font.size + lineNumberFontDelta}px`);
        // The gutter shares the editor's line grid.
        style.setProperty('--text-code-gutter--line-height', grid);
      }
      style.setProperty(`--font-${name}-ligatures`, font.ligatures ? 'contextual' : 'none');
    }

    const features = DEFAULT_FONTS.find((choice) => choice.value === appearance.family)?.features;
    if (features) {
      style.setProperty('--font-sans-features', features);
    } else {
      style.removeProperty('--font-sans-features');
    }
  }, [appearance, display, editor, lineNumberFontDelta]);
}
