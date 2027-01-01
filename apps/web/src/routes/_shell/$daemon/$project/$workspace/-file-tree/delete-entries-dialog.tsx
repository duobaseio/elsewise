import { Button } from '@elsewise/components/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@elsewise/components/components/dialog';
import { toast } from '@elsewise/components/components/toast';
import type { FileTreeSelection } from '@elsewise/frontend-plugin';
import { isEqual } from '@elsewise/otherwise';
import { useMutation } from '@tanstack/react-query';
import { useApplicationManager } from '@/application-manager';
import { daemonQuery } from '@/daemon/daemons-manager';

export function DeleteEntriesDialog() {
  const { docks, fileTree } = useApplicationManager();

  const remove = useMutation({
    mutationFn: async ({ workspace, entries }: FileTreeSelection, { client }) => {
      const daemon = await client.query(daemonQuery(workspace.id.daemon));
      const paths = entries.map(({ relativePath }) => relativePath);
      const folders = paths.filter((path) => path.endsWith('/'));
      const outermost = paths.filter((path) => !folders.some((folder) => folder !== path && path.startsWith(folder)));
      const { failures } = await daemon.fileSystem.deleteEntries({
        root: workspace.absolutePath,
        relativePaths: outermost.map((path) => path.replace(/\/$/, '')),
      });

      const dock = docks.active;
      const open = dock !== null && isEqual(dock.workspaceId, workspace.id) ? dock.panels : [];

      for (const path of outermost) {
        const failure = failures.find((other) => other.relativePath === path.replace(/\/$/, ''));
        if (failure === undefined) {
          fileTree.deleteClipboardPaths(workspace.id, path);
          for (const panel of open) {
            if (
              panel.type === 'file' &&
              (panel.relativePath === path || (path.endsWith('/') && panel.relativePath.startsWith(path)))
            ) {
              void dock?.close(panel, true);
            }
          }
        } else {
          toast.add({ type: 'error', title: `Deleting “${name(path)}” failed`, description: failure.message });
        }
      }
    },
    onSuccess: () => fileTree.deleteDialog.close(),
    onError: (error) => toast.add({ type: 'error', title: 'Deleting failed', description: error.message }),
  });

  return (
    <Dialog
      handle={fileTree.deleteDialog}
      onOpenChange={(_, details) => {
        if (remove.isPending && details.reason !== 'imperative-action') {
          details.cancel();
        }
      }}
    >
      {({ payload }) => {
        if (payload === undefined) {
          return null;
        }

        const folders = payload.entries.filter(({ relativePath }) => relativePath.endsWith('/')).length;
        const kinds = folders === 0 ? 'files' : folders === payload.entries.length ? 'folders' : 'files and folders';
        return (
          <DialogContent className="max-w-md" showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>
                {payload.entries.length === 1
                  ? `Delete “${name(payload.entries[0]?.relativePath ?? '')}” ${payload.entries[0]?.relativePath.endsWith('/') ? 'folder' : 'file'}?`
                  : `Delete ${payload.entries.length} ${kinds}?`}
              </DialogTitle>
              <DialogDescription>
                {folders === 0
                  ? `${payload.entries.length === 1 ? 'This file' : 'These files'} will be permanently deleted.`
                  : `${folders === 1 ? 'This folder’s' : 'These folders’'} files and subfolders will be permanently deleted.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose disabled={remove.isPending} render={<Button variant="outline" />}>
                Cancel
              </DialogClose>
              <Button onClick={() => remove.mutate(payload)} pending={remove.isPending} variant="destructive">
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        );
      }}
    </Dialog>
  );
}

function name(path: string): string {
  return path.replace(/\/$/, '').split('/').at(-1) ?? path;
}
