import { registerHooks } from 'node:module';
import type { PEER_MODULES } from '@elsewise/daemon-plugin/build';
import * as otherwise from '@elsewise/otherwise';

const PREFIX = 'elsewise-peer:';
const GLOBAL = '__ELSEWISE_PEER_MODULES__';
const MODULES: Record<(typeof PEER_MODULES)[number], object> = { '@elsewise/otherwise': otherwise };

/**
 * Makes each plugin's import of a peer module return the plugin host's copy.
 *
 * Without this, a plugin gets its own copy of a module, e.g. `@elsewise/otherwise`, whose effects cannot watch the
 * plugin host's values.
 *
 * For each peer module, a **facade module** that re-exports everything from the plugin host's copy is generated when a
 * plugin imports it. The facade reads the copy from a global, since the copy is bundled into the plugin host and has
 * no file to import.
 */
export function sharePeerModules(): void {
  const modules = new Map(Object.entries(MODULES));
  Object.defineProperty(globalThis, GLOBAL, { value: modules });

  registerHooks({
    resolve: (specifier, context, next) =>
      modules.has(specifier) ? { url: PREFIX + specifier, shortCircuit: true } : next(specifier, context),

    load(url, context, next) {
      const specifier = url.startsWith(PREFIX) ? url.slice(PREFIX.length) : undefined;
      const module = specifier === undefined ? undefined : modules.get(specifier);
      if (module === undefined) {
        return next(url, context);
      }

      const names = Object.keys(module).join(', ');
      return {
        format: 'module',
        source: `export const { ${names} } = ${GLOBAL}.get(${JSON.stringify(specifier)});`,
        shortCircuit: true,
      };
    },
  });
}
