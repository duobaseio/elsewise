import type { EditorView } from '@codemirror/view';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@elsewise/components/components/dropdown-menu';
import { Fragment, type ReactElement, type RefObject, useState } from 'react';
import { useApplicationManager } from '@/application-context';
import { useDiffManager } from '@/diff/diff-manager';
import { EDITOR_DIFF } from '@/editor/diff/diff';

export interface DiffSourceMenuProps {
  readonly view: RefObject<EditorView | null>;
  /**
   * The edge of `trigger` that the menu lines up with. Defaults to its start.
   */
  readonly align?: 'start' | 'center' | 'end';
  /**
   * The element that opens the menu, e.g. a button.
   */
  readonly trigger: ReactElement;
}

/**
 * A menu of the sources that the file can be compared with, which checks the one it is compared with.
 */
export function DiffSourceMenu({ view, align, trigger }: DiffSourceMenuProps) {
  const application = useApplicationManager();
  const groups = useDiffManager((diffs) => diffs.groups);
  // Controlled, so that the menu renders the editor's state as of opening.
  const [open, setOpen] = useState(false);
  const editor = view.current;

  return (
    <DropdownMenu
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(open) => {
        if (!open) {
          editor?.focus();
        }
      }}
    >
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align={align}>
        {editor !== null && (
          <DropdownMenuRadioGroup
            value={editor.state.facet(EDITOR_DIFF)?.source ?? null}
            onValueChange={(id: string) => application.editor.setDiff(editor, id)}
          >
            {groups
              .map((group) => ({
                ...group,
                sources: group.sources.filter((source) => source.shown?.(application, editor) !== false),
              }))
              .filter((group) => group.sources.length > 0)
              .map((group, i) => (
                <Fragment key={group.id}>
                  {i > 0 && <DropdownMenuSeparator />}
                  {group.sources.map((source) => (
                    <DropdownMenuRadioItem key={source.id} value={source.id} closeOnClick>
                      {source.label}
                    </DropdownMenuRadioItem>
                  ))}
                </Fragment>
              ))}
          </DropdownMenuRadioGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
