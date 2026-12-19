import type { MessageInitShape } from '@bufbuild/protobuf';
import type { TerminalExit, UserProjectSettings } from '@elsewise/frontend-plugin';
import type { BidiCall, Client } from '@elsewise/transport';
import type { IDisposable, IFunctionIdentifier, ITerminalAddon, Terminal as XTerm } from '@xterm/xterm';
import type {
  AttachTerminalRequestSchema,
  AttachTerminalResponse,
  TerminalService,
} from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';

type Request = MessageInitShape<typeof AttachTerminalRequestSchema>;
type Call = BidiCall<Request, AttachTerminalResponse>;

/**
 * The queries the daemon answers and should be ignored by the frontend.
 */
const QUERIES: IFunctionIdentifier[] = [
  { final: 'c' },
  { prefix: '>', final: 'c' },
  { final: 'n' },
  { prefix: '?', final: 'n' },
  { intermediates: '$', final: 'p' },
  { prefix: '?', intermediates: '$', final: 'p' },
];

/**
 * A terminal's attachment to a PTY managed by the daemon.
 */
export class TerminalAttachment implements ITerminalAddon {
  readonly #disposables: IDisposable[] = [];
  #terminal: XTerm | null = null;
  #call: Call | null = null;
  readonly #terminals: Client<typeof TerminalService>;
  readonly #terminalId: string;
  readonly #settings: UserProjectSettings['terminal'];
  #onStart: (() => void) | undefined;
  readonly #onExit: (exit: TerminalExit) => void;

  constructor(
    terminals: Client<typeof TerminalService>,
    terminalId: string,
    settings: UserProjectSettings['terminal'],
    onStart: (() => void) | undefined,
    onExit: (exit: TerminalExit) => void,
  ) {
    this.#terminals = terminals;
    this.#terminalId = terminalId;
    this.#settings = settings;
    this.#onStart = onStart;
    this.#onExit = onExit;
  }

  activate(terminal: XTerm): void {
    this.#terminal = terminal;
    this.#call = this.#terminals.attachTerminal();

    const encoder = new TextEncoder();
    this.#disposables.push(
      ...QUERIES.map((query) => terminal.parser.registerCsiHandler(query, () => true)),
      terminal.parser.registerDcsHandler({ intermediates: '$', final: 'q' }, () => true),
      terminal.onData((data) => this.#send({ event: { case: 'input', value: encoder.encode(data) } })),
      terminal.onBinary((data) =>
        this.#send({ event: { case: 'input', value: Uint8Array.from(data, (char) => char.charCodeAt(0)) } }),
      ),
      terminal.onResize(({ cols, rows }) => this.#send({ event: { case: 'resize', value: { columns: cols, rows } } })),
    );
    this.#send({
      event: {
        case: 'open',
        value: {
          terminalId: this.#terminalId,
          size: { columns: terminal.cols, rows: terminal.rows },
          env: this.#settings?.environment,
        },
      },
    });
    void this.#receive(this.#call);
  }

  #send(request: Request): void {
    this.#call?.send(request).catch(() => {});
  }

  async #receive(call: Call): Promise<void> {
    try {
      for await (const { event } of call.responses) {
        const terminal = this.#terminal;
        if (this.#call !== call || terminal === null) {
          return;
        }

        switch (event.case) {
          case 'buffer':
            terminal.reset();
            terminal.write(event.value);
            break;
          case 'output':
            this.#onStart?.();
            this.#onStart = undefined;
            terminal.write(event.value);
            break;
          case 'exit': {
            const { cause } = event.value;
            this.#onExit(cause.case === 'signal' ? { signal: cause.value } : { code: cause.value ?? 0 });
            return;
          }
        }
      }
    } catch (error) {
      if (this.#call === call) {
        this.#terminal?.write(`\r\n\x1b[2m${(error as Error).message}\x1b[0m\r\n`);
      }
    }
  }

  dispose(): void {
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    this.#disposables.length = 0;
    this.#call?.cancel();
    this.#call = null;
    this.#terminal = null;
  }
}
