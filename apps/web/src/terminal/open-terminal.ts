import { toast } from '@elsewise/components/components/toast';
import type { Panel } from '@elsewise/frontend-plugin';
import type { ApplicationManager } from '@/application-manager';

/**
 * Opens a terminal in the shown dock that starts in the folder at `relativePath`, or in a file's folder. Returns false
 * if no dock is shown.
 *
 * The terminal is the last tab in `panel`'s group, or along the dock's bottom if `panel` is not among tabs.
 */
export function openTerminal(
  { docks, settings }: ApplicationManager,
  relativePath: string,
  panel: Panel | undefined,
): boolean {
  const dock = docks.active;
  if (dock === null) {
    return false;
  }

  dock
    .addTerminal(
      {
        cwd: relativePath.slice(0, Math.max(relativePath.lastIndexOf('/'), 0)),
        closeConfirmation: settings.frontend.peek().terminal.closeConfirmation,
      },
      panel?.tab === true ? { tab: 'last', with: panel } : { edge: 'bottom' },
    )
    .catch((error: Error) =>
      toast.add({ type: 'error', title: 'Creating the terminal failed', description: error.message }),
    );
  return true;
}
