import { createFileRoute, Outlet, retainSearchParams } from '@tanstack/react-router';
import { Suspense } from 'react';

export const Route = createFileRoute('/settings/project/$daemon/$project')({
  validateSearch: (search: Record<string, unknown>): { target?: 'user' | 'workspace'; workspace?: string } => ({
    target: search.target === 'user' || search.target === 'workspace' ? search.target : undefined,
    workspace: typeof search.workspace === 'string' ? search.workspace : undefined,
  }),
  search: { middlewares: [retainSearchParams(['target', 'workspace'])] },
  component: () => (
    // TODO: Show a skeleton until the project's workspaces and the selected workspace's project settings have loaded,
    // and an error when they fail to. A page reads project settings that have not loaded as none set, so an edit
    // replaces those in the workspace.
    <Suspense>
      <Outlet />
    </Suspense>
  ),
});
