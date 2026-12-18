import { indentUnit } from '@codemirror/language';
import { EditorState, type Extension, Prec } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { useFileIcons } from '@elsewise/components/components/file-icon';
import type { WorkspaceId } from '@elsewise/frontend-plugin';
import { useMemo } from 'react';
import { completionDocumentation } from '@/editor/completion';
import { hoverAbove } from '@/editor/hover';
import { highlightUsages } from '@/editor/lsp/highlights';
import { fileIcons } from '@/editor/lsp/references';
import { scrollbarMarkers } from '@/editor/scrollbar-markers/scrollbar-markers';
import { visualGuides } from '@/editor/visual-guides';
import { useEditorSettings, useFrontendSettings } from '@/settings/settings';

/**
 * Returns the CodeMirror extension that applies the editor's settings as `workspace` has them, with `language`'s
 * overrides.
 *
 * `language` is CodeMirror's name for the language, e.g. `TypeScript`.
 */
export function useSettingsExtension(workspace: WorkspaceId | undefined, language: string | undefined): Extension {
  const tabSize = useEditorSettings(workspace, language, 'tabSize');
  const indent = useEditorSettings(workspace, language, 'indentUnit');
  const showLineNumbers = useFrontendSettings(workspace, (settings) => settings.editor.lineNumbers);
  const lineWrapping = useFrontendSettings(workspace, (settings) => settings.editor.lineWrapping);
  const guides = useEditorSettings(workspace, language, 'visualGuides');
  const documentation = useFrontendSettings(workspace, (settings) => settings.editor.completionDocumentation);
  const above = useFrontendSettings(workspace, (settings) => settings.editor.hoverAbove);
  const usages = useFrontendSettings(workspace, (settings) => settings.editor.highlightUsages);
  const showScrollbarMarkers = useFrontendSettings(workspace, (settings) => settings.editor.scrollbarMarkers);
  const icons = useFileIcons();

  return useMemo(
    () => [
      // The plugins' extensions come first in the editor's configuration, and these facets take their first value, so
      // the settings need the precedence to beat a plugin's.
      Prec.highest(EditorState.tabSize.of(tabSize)),
      Prec.highest(indentUnit.of(indent)),
      showLineNumbers ? lineNumbers() : [],
      lineWrapping ? EditorView.lineWrapping : [],
      visualGuides(guides),
      completionDocumentation.of(documentation),
      hoverAbove.of(above),
      highlightUsages.of(usages),
      showScrollbarMarkers ? scrollbarMarkers() : [],
      fileIcons.of(icons),
    ],
    [tabSize, indent, showLineNumbers, lineWrapping, guides, documentation, above, usages, showScrollbarMarkers, icons],
  );
}
