import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@elsewise/components/components/select';
import { Separator } from '@elsewise/components/components/separator';
import { IntInput, Page, Row } from '@elsewise/components/components/settings';
import {
  type Brightness,
  DEFAULT_ROUTES,
  type Density,
  type FrontendSettings,
  INTERFACE_FONT_SIZES,
  type SettingsSearchTerm,
  useWatch,
} from '@elsewise/frontend-plugin';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useLoadedFileIconThemes } from '@/appearance/file-icons';
import { useLoadedSystemIconThemes } from '@/appearance/system-icons';
import { useApplicationManager } from '@/application-context';
import { DEFAULT_DISPLAY_FONTS, DEFAULT_FONTS, displayFontStack, fontStack } from '@/settings/fonts';
import { useFrontendSettings, useUpdateFrontendSettingsSection } from '@/settings/settings';
import { FontRows, FontSelect } from '../-font-rows';
import { ThemeSelect } from '../-theme';

export const Route = createFileRoute('/settings/local/appearance/')({ component: Appearance });

export const APPEARANCE_TERMS = {
  brightness: { label: 'Brightness', keywords: ['theme', 'dark mode', 'system', 'light', 'dark'] },
  theme: { label: 'Theme', keywords: ['colors', 'color scheme', 'light', 'dark'] },
  systemIconTheme: { label: 'System icon theme', keywords: ['system icons', 'interface', 'buttons'] },
  fileIconTheme: { label: 'File icon theme', keywords: ['file icons', 'file tree', 'folders', 'tabs'] },
  density: { label: 'Density', keywords: ['comfortable', 'compact', 'spacing', 'size', 'sidebar', 'tabs'] },
  font: { label: 'Font', keywords: ['font family', 'typeface', 'font size', 'ui font'] },
  lineHeight: { label: 'Line height', keywords: ['line spacing', 'leading', 'ui font'] },
  ligatures: { label: 'Ligatures', keywords: ['font', 'glyphs', 'typography'] },
  displayFont: { label: 'Display font', keywords: ['heading', 'title', 'serif', 'typeface'] },
  labelTooltipDelay: {
    label: 'Label tooltip delay (ms)',
    keywords: ['tooltip', 'hover', 'hint', 'icon', 'button', 'wait', 'time', 'milliseconds'],
  },
  descriptionTooltipDelay: {
    label: 'Description tooltip delay (ms)',
    keywords: ['tooltip', 'hover', 'hint', 'tab', 'path', 'details', 'wait', 'time', 'milliseconds'],
  },
} as const satisfies Record<keyof FrontendSettings['appearance'] | 'lineHeight' | 'ligatures', SettingsSearchTerm>;

const BRIGHTNESS: Record<Brightness, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const DENSITY: Record<Density, string> = { comfortable: 'Comfortable', compact: 'Compact' };

export function Appearance() {
  const appearance = useFrontendSettings(undefined, (settings) => settings.appearance);
  const set = useUpdateFrontendSettingsSection('appearance');
  const themes = useWatch(useApplicationManager().appearance.themes);
  const fileIconThemes = useLoadedFileIconThemes();
  const systemIconThemes = useLoadedSystemIconThemes();

  return (
    <Page title="Appearance">
      <Row
        id="brightness"
        label={APPEARANCE_TERMS.brightness.label}
        description="The interface's light or dark appearance."
      >
        <Select
          items={BRIGHTNESS}
          onValueChange={(brightness) => {
            if (brightness) {
              set({ brightness });
            }
          }}
          value={appearance.brightness}
        >
          <SelectTrigger aria-label={APPEARANCE_TERMS.brightness.label} autoWidth size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(BRIGHTNESS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <Row id="theme" label={APPEARANCE_TERMS.theme.label} description="The interface's colors.">
        <ThemeSelect
          label={APPEARANCE_TERMS.theme.label}
          themes={themes}
          theme={appearance.theme}
          onChange={(theme) => set({ theme })}
        />
      </Row>

      <Row
        id="systemIconTheme"
        label={APPEARANCE_TERMS.systemIconTheme.label}
        description="The interface's icons, e.g. the back button."
      >
        <ThemeSelect
          label={APPEARANCE_TERMS.systemIconTheme.label}
          themes={systemIconThemes}
          theme={appearance.systemIconTheme}
          onChange={(systemIconTheme) => set({ systemIconTheme })}
        />
      </Row>

      <Row
        id="fileIconTheme"
        label={APPEARANCE_TERMS.fileIconTheme.label}
        description="The file and folder icons, e.g. in the file tree and tabs."
      >
        <ThemeSelect
          label={APPEARANCE_TERMS.fileIconTheme.label}
          themes={fileIconThemes}
          theme={appearance.fileIconTheme}
          onChange={(fileIconTheme) => set({ fileIconTheme })}
        />
      </Row>

      <Row id="density" label={APPEARANCE_TERMS.density.label} description="The amount of space UI elements occupy.">
        <Select
          items={DENSITY}
          onValueChange={(density) => {
            if (density) {
              set({ density });
            }
          }}
          value={appearance.density}
        >
          <SelectTrigger aria-label={APPEARANCE_TERMS.density.label} autoWidth size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(DENSITY).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <Separator />

      <FontRows
        defaults={DEFAULT_FONTS}
        description={
          <>
            The interface's font.{' '}
            <Link
              className="text-link underline underline-offset-4 hover:text-link-hover"
              replace
              to={DEFAULT_ROUTES.settings.editor}
            >
              Editor
            </Link>{' '}
            and{' '}
            <Link
              className="text-link underline underline-offset-4 hover:text-link-hover"
              replace
              to={DEFAULT_ROUTES.settings.terminal}
            >
              terminal
            </Link>{' '}
            fonts are set separately.
          </>
        }
        font={appearance.font}
        lineHeightDescription="A multiple of the font size, between 1 and 2.5."
        onChange={(font) => set({ font })}
        sizes={INTERFACE_FONT_SIZES}
        stack={fontStack}
        terms={APPEARANCE_TERMS}
      />

      <Row
        id="displayFont"
        label={APPEARANCE_TERMS.displayFont.label}
        description="The interface's accent font for headlines."
      >
        <FontSelect
          family={appearance.displayFont}
          defaults={DEFAULT_DISPLAY_FONTS}
          stack={displayFontStack}
          label={APPEARANCE_TERMS.displayFont.label}
          onChange={(displayFont) => set({ displayFont })}
        />
      </Row>

      <Separator />

      <Row
        id="labelTooltipDelay"
        label={APPEARANCE_TERMS.labelTooltipDelay.label}
        description="The time to wait before a tooltip appears."
      >
        <IntInput
          label={APPEARANCE_TERMS.labelTooltipDelay.label}
          min={1}
          max={10000}
          value={appearance.labelTooltipDelay}
          onChange={(labelTooltipDelay) => set({ labelTooltipDelay })}
        />
      </Row>

      <Row
        id="descriptionTooltipDelay"
        label={APPEARANCE_TERMS.descriptionTooltipDelay.label}
        description="The time to wait before a tooltip with further details appears."
      >
        <IntInput
          label={APPEARANCE_TERMS.descriptionTooltipDelay.label}
          min={1}
          max={10000}
          value={appearance.descriptionTooltipDelay}
          onChange={(descriptionTooltipDelay) => set({ descriptionTooltipDelay })}
        />
      </Row>
    </Page>
  );
}
