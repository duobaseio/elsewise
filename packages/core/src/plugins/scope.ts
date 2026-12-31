import { type Scope, TreeScope } from '@elsewise/otherwise';

/**
 * The application's scope, which is never disposed.
 */
export const APPLICATION_SCOPE: Scope = new TreeScope('@elsewise');
