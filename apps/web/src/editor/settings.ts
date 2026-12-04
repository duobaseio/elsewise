import { indentUnit } from '@codemirror/language';
import { EditorState, type Extension, Prec } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import type { EditorDocumentLayout, WorkspaceId } from '@elsewise/frontend-plugin';
import { useMemo } from 'react';
import { completionDocumentation } from '@/editor/completion';
import { highlightUsages } from '@/editor/lsp/highlights';
import { scrollbarMarkers } from '@/editor/scrollbar-markers/scrollbar-markers';
import { visualGuides } from '@/editor/visual-guides';
import { useEditorSettings, useFrontendSettings } from '@/settings/settings';

/**
 * Returns the CodeMirror extension that applies the editor's settings as `workspace` has them, with `language`'s
 * overrides, to a view in `layout`.
 *
 * `language` is CodeMirror's name for the language, e.g. `TypeScript`. A preview has no scrollbar markers.
 */
export function useSettingsExtension(
  workspace: WorkspaceId | undefined,
  language: string | undefined,
  layout: EditorDocumentLayout,
): Extension {
  const tabSize = useEditorSettings(workspace, language, 'tabSize');
  const indent = useEditorSettings(workspace, language, 'indentUnit');
  const showLineNumbers = useFrontendSettings(workspace, (settings) => settings.editor.lineNumbers);
  const lineWrapping = useFrontendSettings(workspace, (settings) => settings.editor.lineWrapping);
  const guides = useEditorSettings(workspace, language, 'visualGuides');
  const documentation = useFrontendSettings(workspace, (settings) => settings.editor.completionDocumentation);
  const usages = useFrontendSettings(workspace, (settings) => settings.editor.highlightUsages);
  const showScrollbarMarkers =
    useFrontendSettings(workspace, (settings) => settings.editor.scrollbarMarkers) && layout.type !== 'preview';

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
      highlightUsages.of(usages),
      showScrollbarMarkers ? scrollbarMarkers() : [],
    ],
    [tabSize, indent, showLineNumbers, lineWrapping, guides, documentation, usages, showScrollbarMarkers],
  );
}
