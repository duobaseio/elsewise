/**
 * The terminals.
 */
export interface Terminals {
  /**
   * Sets the command that is run in place of `terminal`'s program when the terminal is restored, or null to run the
   * program with the standard configration. A program in the terminal may set resume by reporting through OSC 7577.
   *
   * ```ts
   * await daemon.terminals.setResume(terminal, { args: ['claude', '--resume', session] });
   * ```
   *
   * Throws an error if `terminal` is not a terminal's id.
   */
  setResume(terminal: string, resume: TerminalResume | null): Promise<void>;

  /**
   * Sets a status of a program in `terminal`. A program in the terminal sets the same statuses by reporting through
   * OSC 7501.
   *
   * ```ts
   * await daemon.terminals.setStatus(terminal, { state: 'blocked', waitingFor: 'permission' });
   * ```
   *
   * Throws an error if `terminal` is not a terminal's id.
   */
  setStatus(terminal: string, status: ProgramStatus): Promise<void>;

  /**
   * Deletes the status with `id` in `terminal`. Defaults to the program's own status.
   *
   * Throws an error if `terminal` is not a terminal's id.
   */
  deleteStatus(terminal: string, id?: string): Promise<void>;
}

/**
 * The command that is run in place of a terminal's program when the terminal is restored.
 */
export interface TerminalResume {
  /**
   * The program and its arguments (e.g. `['claude', '--resume', '8f2c1d']`).
   */
  readonly args: readonly string[];

  /**
   * The absolute native path of the folder to start in. Defaults to the folder the terminal starts in.
   */
  readonly cwd?: string;
}

/**
 * A status of a program in a terminal.
 */
export type ProgramStatus = ProgramStatusDetails & ProgramState;

/**
 * What a program is doing:
 * * `idle` while it waits for its next task.
 * * `working` while it works.
 * * `done` once it has finished its task.
 * * `blocked` while it cannot continue until the user acts.
 * * `failed` once its task has failed.
 */
type ProgramState =
  | {
      readonly state: 'idle' | 'done' | 'failed';
    }
  | {
      readonly state: 'working';

      /**
       * How far the work is, from 0 to 100.
       */
      readonly progress?: number;
    }
  | {
      readonly state: 'blocked';

      /**
       * What the program is waiting for.
       */
      readonly waitingFor?: 'permission' | 'question' | 'auth';

      /**
       * How far the work is, from 0 to 100.
       */
      readonly progress?: number;
    };

interface ProgramStatusDetails {
  /**
   * The path that tells the program's statuses apart (e.g. `agents/2`). Defaults to the program's own status.
   */
  readonly id?: string;

  /**
   * The identifier of the program (e.g. `claude-code`).
   */
  readonly app?: string;

  /**
   * A short label.
   */
  readonly title?: string;

  /**
   * One line on what the program is doing.
   */
  readonly message?: string;
}
