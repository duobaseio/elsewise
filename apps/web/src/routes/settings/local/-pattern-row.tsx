import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { Input } from '@elsewise/components/components/input';
import { Row } from '@elsewise/components/components/settings';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { cn } from '@elsewise/components/lib/utils';
import { type ComponentProps, type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * A row listing gitignore-style patterns. A pattern is edited in place, and an empty one is removed. The field under
 * the patterns adds one.
 */
export function PatternRow({
  id,
  label,
  description,
  status,
  patterns,
  defaults,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  /**
   * What a listed pattern already is, such as `hidden`.
   */
  status: string;
  patterns: readonly string[];
  defaults: readonly string[];
  onChange: (patterns: readonly string[]) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const focusing = useRef<number>(undefined);
  const [selection, setSelection] = useState<number>();
  const [editing, setEditing] = useState<number>();
  const [duplicate, setDuplicate] = useState<{ index: number; pattern: string }>();

  const edit = (index: number) => {
    if (editing !== undefined && field.current !== null && !commit(editing, field.current.value)) {
      return;
    }
    flushSync(() => setEditing(index));
    field.current?.focus();
    field.current?.select();
  };

  const commit = (index: number, value: string): boolean => {
    const pattern = value.trim();
    const others = patterns.filter((_, other) => other !== index);
    if (pattern !== '' && others.includes(pattern)) {
      setDuplicate({ index, pattern });
      return false;
    }
    setEditing(undefined);

    if (pattern === '') {
      if (index < patterns.length) {
        onChange(others);
      }
    } else if (pattern !== patterns[index]) {
      onChange(index < patterns.length ? patterns.with(index, pattern) : [...patterns, pattern]);
    }
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (selection === undefined || !(event.target instanceof Element) || event.target.role !== 'option') {
      return;
    }
    const moves: Record<string, number> = {
      ArrowDown: Math.min(selection + 1, patterns.length - 1),
      ArrowUp: Math.max(selection - 1, 0),
      Home: 0,
      End: patterns.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      document.getElementById(`${id}-${moves[event.key]}`)?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      edit(selection);
    } else if (PLATFORM === 'mac' ? event.key === 'Backspace' && event.metaKey : event.key === 'Delete') {
      event.preventDefault();
      focusing.current = Math.min(selection, patterns.length - 2);
      remove(selection);
    }
  };

  const remove = (index: number) => onChange(patterns.filter((_, other) => other !== index));

  const modified =
    patterns.length !== defaults.length || patterns.some((pattern, index) => pattern !== defaults[index]);

  return (
    <div className="flex flex-col gap-3">
      <Row
        id={id}
        label={label}
        description={description}
        help={<PatternHelp />}
        onReset={modified ? () => onChange(defaults) : undefined}
      />

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-col rounded-lg border p-1">
          {patterns.length > 0 && (
            <div
              aria-label={label}
              className="flex flex-col"
              onKeyDown={onKeyDown}
              onFocus={(event) => {
                if (event.target.role === 'option') {
                  setSelection(Number(event.target.dataset.index));
                }
              }}
              onBlur={(event) => {
                if (
                  !(event.relatedTarget instanceof Element) ||
                  event.relatedTarget.closest('[role="listbox"]') === null
                ) {
                  setSelection(undefined);
                }
              }}
              role="listbox"
            >
              {patterns.map((pattern, index) =>
                editing === index ? (
                  <PatternField
                    key={pattern}
                    describedBy={duplicate?.index === index ? `${id}-duplicate` : undefined}
                    aria-label="Pattern"
                    defaultValue={pattern}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        const empty = event.currentTarget.value.trim() === '';
                        focusing.current = empty ? Math.min(index, patterns.length - 2) : index;
                        if (!commit(index, event.currentTarget.value)) {
                          focusing.current = undefined;
                        }
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        focusing.current = index;
                        setDuplicate(undefined);
                        setEditing(undefined);
                      }
                    }}
                    onBlur={(event) => {
                      if (event.currentTarget.isConnected) {
                        commit(index, event.currentTarget.value);
                      }
                    }}
                    onChange={() => setDuplicate(undefined)}
                    ref={field}
                  />
                ) : (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: The listbox edits on Enter.
                  <div
                    key={pattern}
                    id={`${id}-${index}`}
                    data-index={index}
                    tabIndex={index === Math.min(selection ?? 0, patterns.length - 1) ? 0 : -1}
                    role="option"
                    aria-label={pattern}
                    aria-selected={selection === index}
                    className="group flex h-6 items-center justify-between gap-4 rounded-sm pl-2 outline-none hover:overlay-hover aria-selected:bg-layer-selected"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => edit(index)}
                    ref={(node) => {
                      if (node !== null && focusing.current === index) {
                        focusing.current = undefined;
                        node.focus();
                      }
                    }}
                  >
                    <span className="truncate text-sm">{pattern}</span>
                    <Button
                      aria-label={`Remove ${pattern}`}
                      className="mr-0.5 size-5 rounded-sm text-text-3 opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100"
                      onClick={(event) => {
                        event.stopPropagation();
                        remove(index);
                      }}
                      size="icon-xs"
                      tabIndex={-1}
                      type="button"
                      variant="ghost"
                    >
                      <Icon name="close" className="size-3" />
                    </Button>
                  </div>
                ),
              )}
            </div>
          )}
          <PatternField
            describedBy={duplicate?.index === patterns.length ? `${id}-duplicate` : undefined}
            variant="add"
            aria-label="Add pattern"
            placeholder="e.g. *.log or dist/"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (commit(patterns.length, event.currentTarget.value)) {
                  event.currentTarget.value = '';
                }
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.currentTarget.value = '';
                setDuplicate(undefined);
                event.currentTarget.blur();
              }
            }}
            onBlur={(event) => {
              if (commit(patterns.length, event.currentTarget.value)) {
                event.currentTarget.value = '';
              }
            }}
            onChange={() => setDuplicate(undefined)}
          />
        </div>
        {duplicate !== undefined && (
          <p className="text-error text-sm" id={`${id}-duplicate`} role="alert">
            “{duplicate.pattern}
            {`” is already ${status}.`}
          </p>
        )}
      </div>
    </div>
  );
}

function PatternField({
  describedBy,
  variant,
  className,
  ...props
}: ComponentProps<typeof Input> & { describedBy: string | undefined; variant?: 'add' }) {
  return (
    <div className="relative flex flex-col">
      <Input
        className={cn(
          'peer h-6 rounded-sm px-[calc(--spacing(2)-1px)] text-sm',
          variant === 'add' &&
            'not-focus-visible:not-aria-invalid:border-transparent not-focus:placeholder:text-transparent dark:bg-transparent',
          className,
        )}
        aria-describedby={describedBy}
        aria-invalid={describedBy !== undefined || undefined}
        {...props}
      />
      {variant === 'add' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1.5 hidden h-6 items-center gap-[5px] text-sm text-text-2 peer-placeholder-shown:flex peer-focus:hidden"
        >
          <Icon name="add" className="w-3 -translate-y-[0.5px] text-text-3" />
          Add pattern
        </span>
      )}
    </div>
  );
}

export function PatternHelp() {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-3 py-2">
      {[
        ['*.log', 'Every .log file and folder'],
        ['out/', 'Every folder named “out”'],
        ['/build', 'Only the top-level “build”'],
        ['src/gen', 'Only the top-level “src/gen”'],
      ].map(([pattern, matches]) => (
        <div key={pattern} className="contents">
          <dt>{pattern}</dt>
          <dd className="text-text-2">{matches}</dd>
        </div>
      ))}
    </dl>
  );
}
