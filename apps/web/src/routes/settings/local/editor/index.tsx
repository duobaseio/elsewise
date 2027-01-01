import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@elsewise/components/components/select';
import { Separator } from '@elsewise/components/components/separator';
import { IntInput, Row, SplitPage } from '@elsewise/components/components/settings';
import { Switch } from '@elsewise/components/components/switch';
import {
  type DiffLayout,
  EDITOR_FONT_SIZES,
  type FrontendSettings,
  type SettingsSearchTerm,
  useWatch,
} from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-manager';
import { DEFAULT_MONO_FONTS, monoFontStack } from '@/settings/fonts';
import { LANGUAGES } from '@/settings/languages';
import { useFrontendSettings } from '@/settings/settings';
import { useUpdateFrontendSettingsSection } from '@/settings/settings-manager';
import { FontRows } from '../-font-rows';
import { ThemeSelect } from '../-theme';
import { CompletionDocumentationHelp, HighlightUsagesHelp, HoverAboveHelp, ScrollbarMarkersHelp } from './-help';
import { LanguageRows } from './-language-rows';
import { Preview } from './-preview';

export const Route = createFileRoute('/settings/local/editor/')({ component: Editor });

export const EDITOR_TERMS = {
  theme: { label: 'Theme', keywords: ['colors', 'color scheme', 'syntax highlighting', 'light', 'dark'] },
  font: { label: 'Font', keywords: ['font family', 'typeface', 'monospace', 'font size', 'code font'] },
  lineHeight: { label: 'Line height', keywords: ['line spacing', 'leading', 'row height', 'code font'] },
  ligatures: { label: 'Ligatures', keywords: ['font', 'glyphs', 'monospace', 'code font'] },
  lineNumbers: { label: 'Line numbers', keywords: ['gutter', 'numbering', 'show line numbers'] },
  lineWrapping: { label: 'Line wrapping', keywords: ['word wrap', 'soft wrap', 'long lines', 'horizontal scrolling'] },
  tabSize: { label: 'Tab width', keywords: ['tab size', 'columns', 'indentation'] },
  indentUnit: { label: 'Indent with', keywords: ['tabs', 'spaces', 'indentation', 'indent size'] },
  lineSeparator: { label: 'Line endings', keywords: ['lf', 'crlf', 'eol', 'newline', 'line separator'] },
  visualGuides: { label: 'Visual guides', keywords: ['rulers', 'column guides', 'vertical rule', 'margin'] },
  completionDocumentation: { label: 'Completion documentation', keywords: ['autocomplete', 'docs', 'popup', 'info'] },
  hoverAbove: { label: 'Hover above', keywords: ['tooltip', 'popup', 'documentation', 'placement', 'position'] },
  hoverDelay: {
    label: 'Hover delay (ms)',
    keywords: ['tooltip', 'popup', 'documentation', 'wait', 'time', 'milliseconds'],
  },
  highlightUsages: { label: 'Highlight usages', keywords: ['occurrences', 'symbol', 'references', 'selection'] },
  scrollbarMarkers: { label: 'Scrollbar markers', keywords: ['overview', 'marks', 'diagnostics', 'matches'] },
  diffLayout: { label: 'Default diff layout', keywords: ['compare', 'split', 'unified', 'side by side', 'inline'] },
  languages: { label: 'Languages', keywords: ['overrides', 'per language'] },
} as const satisfies Record<
  Exclude<keyof FrontendSettings['editor'], 'lineNumberFontDelta'> | 'lineHeight' | 'ligatures',
  SettingsSearchTerm
>;

const DIFF_LAYOUTS: Record<DiffLayout, string> = { split: 'Split', unified: 'Unified' };

export function Editor() {
  const editor = useFrontendSettings(undefined, (settings) => settings.editor);
  const themes = useWatch(useApplicationManager().appearance.themes);
  const set = useUpdateFrontendSettingsSection('editor');

  return (
    <SplitPage preview={<Preview language={LANGUAGES.Rust} settings={editor} />} title="Editor">
      <Row
        id="theme"
        label={EDITOR_TERMS.theme.label}
        description="The editor's colors."
        help="A theme without a light or dark variant uses the default theme's variant."
      >
        <ThemeSelect
          inheritable
          label={EDITOR_TERMS.theme.label}
          themes={themes}
          theme={editor.theme}
          onChange={(theme) => set({ theme })}
        />
      </Row>

      <Separator />

      <FontRows
        defaults={DEFAULT_MONO_FONTS}
        description="The editor's font."
        font={editor.font}
        lineHeightDescription="A multiple of the font size, between 1 and 2.5."
        onChange={(font) => set({ font })}
        sizes={EDITOR_FONT_SIZES}
        stack={monoFontStack}
        terms={EDITOR_TERMS}
      />

      <Separator />

      <LanguageRows onChange={set} terms={EDITOR_TERMS} values={editor} />

      <Separator />

      <Row
        id="hoverAbove"
        label={EDITOR_TERMS.hoverAbove.label}
        description="The preferred hover placement, relative to the code."
        help={<HoverAboveHelp enabled={editor.hoverAbove} />}
      >
        <Switch
          aria-label={EDITOR_TERMS.hoverAbove.label}
          checked={editor.hoverAbove}
          onCheckedChange={(hoverAbove) => set({ hoverAbove })}
        />
      </Row>

      <Row
        id="hoverDelay"
        label={EDITOR_TERMS.hoverDelay.label}
        description="The time to wait before the hover appears."
      >
        <IntInput
          label={EDITOR_TERMS.hoverDelay.label}
          min={1}
          max={10000}
          value={editor.hoverDelay}
          onChange={(hoverDelay) => set({ hoverDelay })}
        />
      </Row>

      <Separator />

      <Row id="lineNumbers" label={EDITOR_TERMS.lineNumbers.label} description="Shown beside the code.">
        <Switch
          aria-label={EDITOR_TERMS.lineNumbers.label}
          checked={editor.lineNumbers}
          onCheckedChange={(lineNumbers) => set({ lineNumbers })}
        />
      </Row>

      <Row
        id="lineWrapping"
        label={EDITOR_TERMS.lineWrapping.label}
        description="Long lines continue on the next line instead of scrolling horizontally."
      >
        <Switch
          aria-label={EDITOR_TERMS.lineWrapping.label}
          checked={editor.lineWrapping}
          onCheckedChange={(lineWrapping) => set({ lineWrapping })}
        />
      </Row>

      <Row id="diffLayout" label={EDITOR_TERMS.diffLayout.label} description="The default layout when opening a diff.">
        <Select
          items={DIFF_LAYOUTS}
          onValueChange={(diffLayout) => {
            if (diffLayout) {
              set({ diffLayout });
            }
          }}
          value={editor.diffLayout}
        >
          <SelectTrigger aria-label={EDITOR_TERMS.diffLayout.label} autoWidth size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(DIFF_LAYOUTS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <Row
        id="highlightUsages"
        label={EDITOR_TERMS.highlightUsages.label}
        description="Highlight usages of the symbol under the cursor."
        help={<HighlightUsagesHelp enabled={editor.highlightUsages}>Requires a language server.</HighlightUsagesHelp>}
      >
        <Switch
          aria-label={EDITOR_TERMS.highlightUsages.label}
          checked={editor.highlightUsages}
          onCheckedChange={(highlightUsages) => set({ highlightUsages })}
        />
      </Row>

      <Row
        id="completionDocumentation"
        label={EDITOR_TERMS.completionDocumentation.label}
        description="Show a completion's documentation beside the list."
        help={
          <CompletionDocumentationHelp enabled={editor.completionDocumentation}>
            Documentation may require a language server.
          </CompletionDocumentationHelp>
        }
      >
        <Switch
          aria-label={EDITOR_TERMS.completionDocumentation.label}
          checked={editor.completionDocumentation}
          onCheckedChange={(completionDocumentation) => set({ completionDocumentation })}
        />
      </Row>

      <Row
        id="scrollbarMarkers"
        label={EDITOR_TERMS.scrollbarMarkers.label}
        description="Mark diagnostics, usages and search matches on the scrollbar."
        help={
          <ScrollbarMarkersHelp enabled={editor.scrollbarMarkers}>
            Diagnostics may require a language server.
          </ScrollbarMarkersHelp>
        }
      >
        <Switch
          aria-label={EDITOR_TERMS.scrollbarMarkers.label}
          checked={editor.scrollbarMarkers}
          onCheckedChange={(scrollbarMarkers) => set({ scrollbarMarkers })}
        />
      </Row>
    </SplitPage>
  );
}
