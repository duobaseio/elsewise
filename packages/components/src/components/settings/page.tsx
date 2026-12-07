import type { ReactNode } from 'react';
import { Separator } from '../separator';

export type PageProps = {
  /**
   * The page's title.
   */
  title: ReactNode;

  /**
   * The row that selects whose settings the page edits, shown above its rows.
   */
  scope?: ReactNode;

  /**
   * Whether the page's rows, other than `scope`, can be interacted with.
   */
  disabled?: boolean;

  /**
   * The page's rows.
   */
  children?: ReactNode;
};

/**
 * A settings page.
 */
export function Page({ title, scope, disabled = false, children }: PageProps) {
  return (
    <div className="flex max-w-3xl flex-col gap-8 p-8" data-slot="page">
      <h1 className="font-display text-display-sm">{title}</h1>
      {scope !== undefined && (
        <>
          {scope}
          <Separator />
        </>
      )}
      {disabled ? (
        <div className="flex flex-col gap-8 opacity-60" data-slot="page-rows" inert>
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  );
}
