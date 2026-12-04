import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { Input } from '@elsewise/components/components/input';
import { Row } from '@elsewise/components/components/settings';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const NEW = Number.POSITIVE_INFINITY;

/**
 * A row listing environment variables. A variable is edited in place, and one without a name is removed. The button
 * under the variables adds one.
 */
export function EnvironmentRow({
  id,
  label,
  description,
  environment,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  environment: Readonly<Record<string, string>>;
  onChange: (environment: Readonly<Record<string, string>>) => void;
}) {
  const variables = Object.entries(environment);
  const nameField = useRef<HTMLInputElement>(null);
  const valueField = useRef<HTMLInputElement>(null);
  const adding = useRef<HTMLButtonElement>(null);
  const focusing = useRef<number>(undefined);
  const [selection, setSelection] = useState<number>();
  const [editing, setEditing] = useState<number>();
  const [error, setError] = useState<string>();

  const edit = (index: number, field = nameField) => {
    if (editing !== undefined && !commit(editing)) {
      return;
    }
    flushSync(() => setEditing(index));
    field.current?.focus();
    field.current?.select();
  };

  const commit = (index: number): boolean => {
    const name = nameField.current?.value.trim() ?? '';
    const value = valueField.current?.value ?? '';
    const others = variables.filter((_, other) => other !== index);
    if (name.includes('=')) {
      setError('A name cannot contain “=”.');
      return false;
    }
    if (others.some(([other]) => other === name)) {
      setError(`“${name}” is already set.`);
      return false;
    }
    setEditing(undefined);

    if (name === '') {
      if (index < variables.length) {
        onChange(Object.fromEntries(others));
      }
    } else if (name !== variables[index]?.[0] || value !== variables[index]?.[1]) {
      onChange(
        Object.fromEntries(
          index < variables.length ? variables.with(index, [name, value]) : [...variables, [name, value]],
        ),
      );
    }
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (selection === undefined || !(event.target instanceof Element) || event.target.role !== 'option') {
      return;
    }
    const moves: Record<string, number> = {
      ArrowDown: Math.min(selection + 1, variables.length - 1),
      ArrowUp: Math.max(selection - 1, 0),
      Home: 0,
      End: variables.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      document.getElementById(`${id}-${moves[event.key]}`)?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      edit(selection);
    } else if (PLATFORM === 'mac' ? event.key === 'Backspace' && event.metaKey : event.key === 'Delete') {
      event.preventDefault();
      focusing.current = Math.min(selection, variables.length - 2);
      remove(selection);
    }
  };

  const remove = (index: number) => onChange(Object.fromEntries(variables.filter((_, other) => other !== index)));

  const fields = (index: number) => (
    // biome-ignore lint/a11y/noStaticElementInteractions: The fields inside take the keys.
    <div
      key={variables[index]?.[0] ?? ''}
      className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-1"
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          const empty = nameField.current?.value.trim() === '';
          if (!commit(index)) {
            return;
          }
          if (index < variables.length) {
            focusing.current = empty ? Math.min(index, variables.length - 2) : index;
          } else if (empty) {
            flushSync(() => setEditing(undefined));
            adding.current?.focus();
          } else if (nameField.current !== null && valueField.current !== null) {
            setEditing(NEW);
            nameField.current.value = '';
            valueField.current.value = '';
            nameField.current.focus();
          }
        } else if (event.key === 'Escape') {
          event.preventDefault();
          setError(undefined);
          if (index < variables.length) {
            focusing.current = index;
            setEditing(undefined);
          } else {
            flushSync(() => setEditing(undefined));
            adding.current?.focus();
          }
        }
      }}
      onBlur={(event) => {
        if (event.currentTarget.isConnected && !event.currentTarget.contains(event.relatedTarget)) {
          commit(index);
        }
      }}
    >
      <Input
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        aria-invalid={error !== undefined || undefined}
        aria-label="Name"
        className="h-6 rounded-sm px-[calc(--spacing(2)-1px)] text-sm"
        defaultValue={variables[index]?.[0]}
        onChange={() => setError(undefined)}
        placeholder="Name"
        ref={nameField}
        spellCheck={false}
      />
      <Input
        aria-label="Value"
        className="h-6 rounded-sm px-[calc(--spacing(2)-1px)] text-sm"
        defaultValue={variables[index]?.[1]}
        placeholder="Value"
        ref={valueField}
        spellCheck={false}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <Row
        id={id}
        label={label}
        description={description}
        onReset={variables.length > 0 ? () => onChange({}) : undefined}
      />

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-col rounded-lg border p-1">
          {variables.length > 0 && (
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
              {variables.map(([name, value], index) =>
                editing === index ? (
                  fields(index)
                ) : (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: The listbox edits on Enter.
                  <div
                    key={name}
                    id={`${id}-${index}`}
                    data-index={index}
                    tabIndex={index === Math.min(selection ?? 0, variables.length - 1) ? 0 : -1}
                    role="option"
                    aria-label={`${name}=${value}`}
                    aria-selected={selection === index}
                    className="group relative grid h-6 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-1 rounded-sm outline-none hover:overlay-hover aria-selected:bg-layer-selected"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) =>
                      edit(
                        index,
                        event.target instanceof Element && event.target.closest('[data-value]') !== null
                          ? valueField
                          : nameField,
                      )
                    }
                    ref={(node) => {
                      if (node !== null && focusing.current === index) {
                        focusing.current = undefined;
                        node.focus();
                      }
                    }}
                  >
                    <span className="truncate pl-2 text-sm">{name}</span>
                    <span className="truncate pr-6 pl-2 text-sm text-text-2" data-value>
                      {value}
                    </span>
                    <Button
                      aria-label={`Remove ${name}`}
                      className="absolute right-0.5 size-5 rounded-sm text-text-3 opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100"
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
          {editing === NEW ? (
            fields(NEW)
          ) : (
            <Button
              className="h-6 justify-start gap-[5px] rounded-sm px-1.5 font-normal text-sm text-text-2"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => edit(NEW)}
              ref={adding}
              type="button"
              variant="ghost"
            >
              <Icon name="add" className="w-3 -translate-y-[0.5px] text-text-3" />
              Add variable
            </Button>
          )}
        </div>
        {error !== undefined && (
          <p className="text-error text-sm" id={`${id}-error`} role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
