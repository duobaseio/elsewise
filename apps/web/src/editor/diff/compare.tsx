import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@elsewise/components/components/tooltip';
import type { EditorToolbarProps } from '@elsewise/frontend-plugin';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { EDITOR_DIFF } from '@/editor/diff/diff';
import { DiffSourceMenu } from '@/editor/diff/diff-source-menu';
import { useWatch } from '@/hooks';

/**
 * The toolbar's Compare button, which opens the sources while the file is not compared.
 */
export function CompareToolbarItem({ view, onChange }: EditorToolbarProps) {
  const listen = useCallback((listener: () => void) => onChange(() => listener()), [onChange]);
  const sources = useWatch(useApplicationManager().diffs.sources);
  const comparing = useSyncExternalStore(listen, () => view.state.facet(EDITOR_DIFF)?.source != null);
  const ref = useMemo(() => ({ current: view }), [view]);

  if (comparing || sources.length === 0) {
    return null;
  }

  return (
    <Tooltip>
      <DiffSourceMenu
        view={ref}
        align="end"
        trigger={
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-foreground"
                aria-label="Compare with"
              />
            }
          >
            <Icon name="compare" />
          </TooltipTrigger>
        }
      />
      <TooltipContent>Compare with</TooltipContent>
    </Tooltip>
  );
}
