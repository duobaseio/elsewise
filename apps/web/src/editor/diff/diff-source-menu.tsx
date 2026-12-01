import type { EditorView } from '@codemirror/view';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@elsewise/components/components/dropdown-menu';
import type { DiffSource } from '@elsewise/frontend-plugin';
import { Fragment, type ReactElement, type RefObject, useState } from 'react';
import { useApplicationManager } from '@/application-context';
import { type DropdownGroup, resolveDropdownMenu } from '@/components/dropdown-menu';
import { useDiffManager } from '@/diff/diff-manager';
import { EDITOR_DIFF } from '@/editor/diff/diff';
import { useEditorManager } from '@/editor/editor-manager';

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
  const menu = useEditorManager((manager) => manager.diffMenu);
  const sources = useDiffManager((diffs) => diffs.list());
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
          <SourceGroups
            groups={resolveDropdownMenu(menu, sources, (source) => source.shown?.(application, editor) !== false)}
            value={editor.state.facet(EDITOR_DIFF)?.source ?? null}
            disabled={(source) => source.enabled?.(application, editor) === false}
            onChange={(id) => application.editor.setDiff(editor, id)}
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SourceGroups({
  groups,
  value,
  disabled,
  onChange,
}: {
  groups: readonly DropdownGroup<DiffSource>[];
  value: string | null;
  disabled: (source: DiffSource) => boolean;
  onChange: (id: string) => void;
}) {
  return (
    <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
      {groups.map((group, i) => (
        <Fragment key={group.id}>
          {i > 0 && <DropdownMenuSeparator />}
          {group.items.map((item) =>
            'submenu' in item ? (
              <DropdownMenuSub key={`submenu:${item.submenu}`}>
                <DropdownMenuSubTrigger>{item.label}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <SourceGroups groups={item.groups} value={value} disabled={disabled} onChange={onChange} />
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuRadioItem
                key={`source:${item.value.id}`}
                value={item.value.id}
                disabled={disabled(item.value)}
                closeOnClick
              >
                {item.label}
              </DropdownMenuRadioItem>
            ),
          )}
        </Fragment>
      ))}
    </DropdownMenuRadioGroup>
  );
}
