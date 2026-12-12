import manifest from '../package.json' with { type: 'json' };

/**
 * The daemon's version.
 */
export const VERSION: string = typeof DAEMON_VERSION === 'undefined' ? manifest.version : DAEMON_VERSION;

/**
 * The plugin host's module, relative to the daemon's entry point.
 */
export const PLUGIN_HOST: string =
  typeof DAEMON_PLUGIN_HOST === 'undefined' ? './plugins/plugin-host.ts' : DAEMON_PLUGIN_HOST;

/**
 * The transport's module, which the plugin host shares with the plugins, relative to the plugin host's module.
 * Undefined when run through tsx, where it is the module `@elsewise/transport` resolves to.
 */
export const TRANSPORT: string | undefined = typeof DAEMON_TRANSPORT === 'undefined' ? undefined : DAEMON_TRANSPORT;

/**
 * The platform the daemon runs on similar to the plugin's naming scheme (e.g. `linux-x64-musl`).
 */
export const TARGET: string = `${process.platform}-${process.arch}${musl() ? '-musl' : ''}`;

/**
 * Whether the daemon runs on Linux with musl.
 */
function musl(): boolean {
  if (process.platform !== 'linux') {
    return false;
  }

  const { header } = process.report.getReport() as { header: { glibcVersionRuntime?: string } };
  return header.glibcVersionRuntime === undefined;
}

// The daemon's version from package.json, defined by build.mjs and vitest.config.ts. Undefined when run through tsx,
// which reads package.json instead.
declare const DAEMON_VERSION: string | undefined;

// The plugin host's bundled module, defined by build.mjs. Undefined when run through tsx.
declare const DAEMON_PLUGIN_HOST: string | undefined;

// The transport's bundled module, defined by build.mjs. Undefined when run through tsx.
declare const DAEMON_TRANSPORT: string | undefined;
