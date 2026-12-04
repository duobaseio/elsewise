import * as z from 'zod';
import type { DeepReadonly } from './plugin';

export type DaemonSettings = DeepReadonly<z.infer<typeof DaemonSettings>>;
export type Shell = DeepReadonly<z.infer<typeof Shell>>;

/**
 * The daemon's settings.
 *
 * A missing or invalid value is replaced with its default while unknown keys are dropped.
 */
export const DaemonSettings = z.lazy(() =>
  z.object({
    fileSystem: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * How long notified changes are debounced, in milliseconds. Defaults to 50 milliseconds.
         */
        debounce: z.int().min(0).catch(50),
        /**
         * The gitignore-style patterns of the files and folders excluded from indexing. Defaults to git's objects and
         * `node_modules`.
         */
        exclusions: z.array(z.string().min(1)).catch(['**/.git/objects/', 'node_modules/']),
        /**
         * The most entries a directory listing can hold. Defaults to 10000.
         */
        listingLimit: z.int().min(1).catch(10000),
        /**
         * How often every watched path is polled for changes, in milliseconds. Defaults to 5 seconds.
         */
        pollInterval: z.int().min(1).catch(5000),
        /**
         * The size,in bytes, of the largest file `ReadFile` returns. Defaults to 10 MiB.
         */
        readLimitBytes: z
          .int()
          .min(1)
          .catch(10 * 1024 * 1024),
      }),
    ),
    git: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * How long notified changes are debounced in milliseconds. Defaults to 100 milliseconds.
         */
        debounce: z.int().min(0).catch(100),
        /**
         * The maximum number of commits in a log page. Defaults to 500.
         */
        logLimit: z.int().min(1).catch(500),
        /**
         * How often a watched status is read again regardless of notified changes in milliseconds. Defaults to 5
         * seconds.
         */
        pollInterval: z.int().min(1).catch(5000),
        /**
         * The maximum size, in bytes, of a git command's output before an RPC fails. Defaults to 10 MiB.
         */
        readLimitBytes: z
          .int()
          .min(1)
          .catch(10 * 1024 * 1024),
      }),
    ),
    plugins: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * The amount of time, in milliseconds, the daemon waits before killing the plugins. Defaults to 20 seconds.
         */
        closeTimeout: z.int().min(1).catch(20000),
        /**
         * The number of crashes in a window before the plugin host is no longer restarted. Defaults to 3.
         */
        crashLimit: z.int().min(1).catch(3),
        /**
         * The crash windows, in milliseconds. Defaults to 5 minutes.
         */
        crashWindow: z.int().min(1).catch(300000),
        /**
         * The initial restart, in milliseconds, after a crash. Doubles with each crash in a window. Defaults to 1
         * second.
         */
        restartDelay: z.int().min(0).catch(1000),
      }),
    ),
    project: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * The maximum size, in bytes, of a git command's output before an RPC fails. Defaults to 10 MiB.
         */
        readLimitBytes: z
          .int()
          .min(1)
          .catch(10 * 1024 * 1024),
      }),
    ),
    shellEnvironment: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * How long the login shell's environment is waited for, in milliseconds. Defaults to 10 seconds.
         */
        timeout: z.int().min(1).catch(10000),
      }),
    ),
    terminal: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * The name of a terminal created without one. Defaults to `Terminal`.
         */
        defaultName: z.string().trim().min(1).catch('Terminal'),
        /**
         * The terminal's environment variables.
         */
        environment: z.record(z.string().regex(/^[^=]+$/), z.string()).catch({}),
        /**
         * The maximum number of queued output bytes for slow clients. Defaults to 1 MiB.
         *
         * Exceeding this causes the queue to be cleared and the terminal's current contents to be sent instead.
         */
        maxQueuedBytes: z
          .int()
          .min(0)
          .catch(1024 * 1024),
        /**
         * The delay, in milliseconds, before a shell's buffer is saved after it prints output. Defaults to 2 seconds.
         */
        saveDelay: z.int().min(0).catch(2000),
        /**
         * The number of lines kept above the screen. Defaults to 10000.
         */
        scrollback: z.int().min(1000).max(100000).catch(10000),
        /**
         * The command line of the shell a terminal runs.
         *
         * Defaults to `$SHELL -l` on Unix, and PowerShell on Windows.
         */
        shell: Shell.nullable().catch(null),
      }),
    ),
  }),
);

/**
 * A command line: a program and its arguments, separated by spaces.
 */
export const Shell = z
  .string()
  .trim()
  .min(1)
  .refine((command) => !/['"]/.test(command.replace(/"[^"]*"|'[^']*'/g, '')) && !/^(?:""|'')+(?:\s|$)/.test(command));

/**
 * The settings a missing or invalid value is replaced with.
 */
export const DEFAULT_DAEMON_SETTINGS: DaemonSettings = DaemonSettings.parse({});
