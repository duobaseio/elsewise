import type { EditorView } from '@codemirror/view';
import { Button } from '@elsewise/components/components/button';
import type { WorkspaceId } from '@elsewise/frontend-plugin';
import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { useDiffManager } from '@/diff/diff-manager';
import type { DiffState } from '@/editor/diff/diff';
import { DiffHeader } from '@/editor/diff/diff-header';
import type { EditorSession } from '@/editor/layouts/layout';
import { SplitLayout } from '@/editor/layouts/split-layout';
import { UnifiedLayout } from '@/editor/layouts/unified-layout';
import type { FileHandle } from '@/fs/file-handle';

export interface EditorProps {
  /**
   * The workspace that the file is in, if any. A file outside one cannot be diffed.
   */
  workspace?: WorkspaceId;
  /**
   * The root of the worktree that the file is in, ending in `/`.
   */
  root?: URL;
  /**
   * The file's path, relative to the worktree's root, e.g. `src/main.ts`.
   */
  relativePath: string;
  /**
   * Which source the file is diffed against, and in which layout.
   */
  diff: DiffState;

  content: EditorContent;
  /**
   * The file that the editor saves to and reloads from when it changes on disk, if any.
   */
  file?: FileHandle;
}

export interface EditorContent {
  /**
   * The content's name, e.g. `Current`, shown while it is compared.
   */
  readonly label: string;
  readonly code: string;
}

/**
 * A code editor.
 */
export function Editor({ workspace, root, relativePath, content, diff, file }: EditorProps) {
  const subscribe = useCallback((listener: () => void) => diff.onChange(listener), [diff]);
  const source = useSyncExternalStore(subscribe, () => diff.source);
  const layout = useSyncExternalStore(subscribe, () => diff.layout);
  const application = useApplicationManager();
  const sources = useDiffManager((diffs) => diffs.list());

  // The base of the source once it has been fetched, or the previous source's while it is fetched, so that the layout
  // stays the same in the meantime.
  const [base, setBase] = useState<EditorContent | { readonly label: string; readonly error: string } | null>(null);
  const session = useRef<EditorSession>(null);
  const ratio = useRef(0.5);

  // Fetches the base of the source. Keeps a base that arrives late from being applied to another source.
  useEffect(() => {
    const found = source === null ? undefined : sources.find((other) => other.id === source);
    if (found === undefined) {
      setBase(null);
      return;
    }

    if (workspace === undefined) {
      setBase({ label: found.label, error: 'The file is not in a workspace.' });
      return;
    }

    let live = true;
    found.revision(application, workspace, relativePath).then(
      (read) => {
        if (live) {
          const label = read.label ?? found.label;
          setBase(
            read.content?.type === 'binary'
              ? { label, error: 'The file is binary.' }
              : { label, code: read.content?.content ?? '' },
          );
        }
      },
      (error) => {
        console.error(`Diff source ${source} failed`, error);
        if (live) {
          setBase({ label: found.label, error: error instanceof Error ? error.message : String(error) });
        }
      },
    );

    return () => {
      live = false;
    };
  }, [application, source, sources, workspace, relativePath]);

  const fetched = source === null ? null : base;
  if (fetched !== null && 'error' in fetched) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 font-sans text-sm">
        <p>Cannot compare this file</p>
        <p className="text-muted-foreground">{fetched.error}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            diff.source = null;
          }}
        >
          Stop comparing
        </Button>
      </div>
    );
  }

  const header =
    fetched === null
      ? undefined
      : (view: RefObject<EditorView | null>) => (
          <DiffHeader view={view} diff={diff} base={fetched.label} target={content.label} />
        );
  return fetched !== null && layout === 'split' ? (
    <SplitLayout
      header={header}
      workspace={workspace}
      relativePath={relativePath}
      base={{ source: { type: 'blob' }, code: fetched.code }}
      target={{ source: { type: 'workingTree', root, file }, code: content.code }}
      extensions={diff.extension}
      session={session}
      ratio={ratio}
    />
  ) : (
    <UnifiedLayout
      header={header}
      workspace={workspace}
      source={{ type: 'workingTree', root, file }}
      relativePath={relativePath}
      code={content.code}
      base={fetched?.code ?? null}
      extensions={diff.extension}
      session={session}
    />
  );
}
