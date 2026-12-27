import { type Scope, TreeScope } from '@elsewise/otherwise';

const ROOT = new TreeScope('@elsewise');

/**
 * The application's scope, which is never disposed.
 */
export const APPLICATION_SCOPE: Scope = {
  id: '@elsewise',
  label: undefined,
  disposed: false,
  add() {},
  handle: (error) => ROOT.handle(error),
  child: (options) => new TreeScope('@elsewise', options),
};
