import { FileIconProvider } from '@elsewise/components/components/file-icon';
import { IconProvider } from '@elsewise/components/components/icon';
import { Toaster } from '@elsewise/components/components/toast';
import { TooltipProvider } from '@elsewise/components/components/tooltip';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { batch } from '@elsewise/otherwise';
import { useQueryClient } from '@tanstack/react-query';
import { createRootRoute, Outlet, useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import { AppearanceManager } from '@/appearance/appearance-manager';
import { useActiveFileIcons } from '@/appearance/file-icons';
import { useActiveSystemIcons } from '@/appearance/system-icons';
import { useActiveTheme } from '@/appearance/themes';
import { ApplicationManagerContext } from '@/application-context';
import { ApplicationManager } from '@/application-manager';
import { installApplicationKeys, useSelectedKeymap } from '@/command/keymap/keymap';
import { DaemonsManager } from '@/daemon/daemons-manager';
import { DevToolsMenu } from '@/dev-tools/dev-tools-menu';
import { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_PANEL_COMPONENTS } from '@/dock/panel-component';
import { EditorManager } from '@/editor/editor-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { FileTreeManager } from '@/fs/file-tree-manager';
import { gitDiffSources } from '@/git/diff-sources';
import { usePluginStore } from '@/plugins/plugin-store';
import { ProjectManager } from '@/projects/project-manager';
import { useWorkspaceStateStore } from '@/projects/workspace-state-store';
import { DEFAULT_PANELS, DEFAULT_PROJECT_PANELS } from '@/settings/default-panels';
import { DEFAULT_FONTS } from '@/settings/fonts';
import { useBrightness, useFrontendSettings } from '@/settings/settings';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';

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
  const brightness = useBrightness();
  const theme = useActiveTheme();
  const icons = useActiveSystemIcons();
  const fileIcons = useActiveFileIcons();
  const { keymap } = useSelectedKeymap();
  const frontend = useFrontendSettings(undefined);
  const router = useRouter();
  const client = useQueryClient();
  const workspaceStates = useWorkspaceStateStore();

  const [{ application, languageServers }] = useState(() => {
    const daemons = new DaemonsManager(client);
    const projects = new ProjectManager(client, daemons, router, workspaceStates);
    const terminals = new TerminalManager(client, daemons);
    const diffs = new DiffManager();
    const application = new ApplicationManager(
      new AppearanceManager(brightness, theme),
      router,
      new SettingsManager(
        daemons,
        [...Object.values(DEFAULT_PANELS), ...Object.values(DEFAULT_PROJECT_PANELS)],
        frontend,
      ),
      daemons,
      projects,
      diffs,
      new EditorManager(diffs),
      terminals,
      new FileTreeManager(router, projects.workspaces),
      keymap,
    );

    application.docks.addPanelComponents(DEFAULT_PANEL_COMPONENTS);

    application.diffs.addSources(APPLICATION_SCOPE, gitDiffSources(daemons));

    return {
      application,
      languageServers: new LanguageServers(application.editor),
    };
  });
  const { appearance, commands, settings } = application;

  useCurrentTheme(appearance);
  useCurrentFonts();

  useLayoutEffect(() => {
    document.documentElement.dataset.density = frontend.appearance.density;
  }, [frontend.appearance.density]);

  useEffect(() => {
    commands.selected = keymap;
  }, [commands, keymap]);

  useEffect(() => {
    settings.frontend = frontend;
  }, [settings, frontend]);

  useEffect(() => installApplicationKeys(window, commands), [commands]);

  useEffect(() => {
    void plugins.enableAll(application).then(() => application.docks.closeSourcelessPanels());
    return () => {
      void plugins.disableAll();
    };
  }, [plugins, application]);

  return (
    <ApplicationManagerContext value={application}>
      <LanguageServersContext value={languageServers}>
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
      </LanguageServersContext>
    </ApplicationManagerContext>
  );
}

/**
 * Applies the brightness and the interface's theme.
 */
function useCurrentTheme(appearance: AppearanceManager) {
  const brightnessSetting = useFrontendSettings(undefined, (settings) => settings.appearance.brightness);
  const brightness = useBrightness();
  const theme = useActiveTheme();

  // Uses brightnessSetting instead of brightness to avoid a circular dependency.
  useLayoutEffect(() => window.bridge?.window?.setBrightness(brightnessSetting), [brightnessSetting]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.brightness = brightness;
    for (const [name, color] of Object.entries(theme.interface)) {
      root.style.setProperty(`--${name}`, color);
    }
    window.bridge?.window?.setBackground(getComputedStyle(document.body).backgroundColor);

    // Ensures that their listeners find the page already in the new theme.
    batch(() => {
      appearance.theme.set(theme);
      appearance.brightness.set(brightness);
    });
  }, [appearance, brightness, theme]);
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
