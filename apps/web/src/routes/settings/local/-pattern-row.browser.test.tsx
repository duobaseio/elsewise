import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PatternRow } from './-pattern-row';

const DEFAULTS = DEFAULT_FRONTEND_SETTINGS.fileTree.hidden;

// Renders the row with `patterns`, which it keeps as they change. Returns the row's change listener.
async function mount(patterns: readonly string[] = DEFAULTS) {
  const onChange = vi.fn<(patterns: readonly string[]) => void>();
  await render(<Stateful patterns={patterns} onChange={onChange} />);
  return onChange;
}

function Stateful({
  patterns,
  onChange,
}: {
  patterns: readonly string[];
  onChange: (patterns: readonly string[]) => void;
}) {
  const [current, setCurrent] = useState(patterns);
  return (
    <PatternRow
      id="hidden"
      label="Hidden files"
      description="Hide matching files and folders in the file tree."
      duplicate={(pattern) => `“${pattern}” is already hidden.`}
      patterns={current}
      onChange={(next) => {
        onChange(next);
        setCurrent(next);
      }}
    />
  );
}

function option(pattern: string) {
  return page.getByRole('option', { name: pattern, exact: true });
}

const field = () => page.getByRole('textbox', { name: 'Pattern', exact: true });

const adding = () => page.getByRole('textbox', { name: 'Add pattern' });

describe('PatternRow', () => {
  test('adds pattern', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('dist{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith([...DEFAULTS, 'dist']);
    await expect.element(adding()).toHaveValue('');
    await expect.element(adding()).toHaveFocus();
  });

  test('adds pattern on blur', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('dist{Tab}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith([...DEFAULTS, 'dist']);
  });

  test('ignores empty new pattern', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('  {Enter}');

    expect(onChange).not.toHaveBeenCalled();
  });

  test('clears new pattern on Escape', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('dist{Escape}');

    await expect.element(adding()).toHaveValue('');
    await expect.element(adding()).not.toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('edits pattern in place', async () => {
    const onChange = await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('tmp/{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.with(1, 'tmp/'));
    await expect.element(option('tmp/')).toHaveFocus();
  });

  test('edits selected pattern on Enter', async () => {
    await mount();

    await userEvent.click(option('.hg'));
    await userEvent.keyboard('{Escape}');
    await expect.element(option('.hg')).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await expect.element(field()).toHaveValue('.hg');
  });

  test('saves open edit on clicking another pattern', async () => {
    const onChange = await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('tmp');
    await userEvent.click(option('.hg'));

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.with(1, 'tmp'));
    await expect.element(field()).toHaveValue('.hg');
  });

  test('removes emptied pattern', async () => {
    const onChange = await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('{Backspace}{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.filter((pattern) => pattern !== '.svn'));
  });

  test('saves on blur', async () => {
    const onChange = await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('tmp{Tab}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.with(1, 'tmp'));
  });

  test('cancels on Escape', async () => {
    const onChange = await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('tmp{Escape}');

    await expect.element(option('.svn')).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('rejects duplicate', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('.git{Enter}');

    await expect.element(adding()).toHaveAttribute('aria-invalid', 'true');
    await expect.element(adding()).toHaveAccessibleDescription('“.git” is already hidden.');
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.keyboard('{Backspace}');

    await expect.element(adding()).not.toHaveAttribute('aria-invalid');
  });

  test('removes pattern by button', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByRole('button', { name: 'Remove .hg' }));

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.filter((pattern) => pattern !== '.hg'));
  });

  test('removes selected pattern by Mod-Backspace', async () => {
    const onChange = await mount();

    await userEvent.click(option('.hg'));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Meta>}{Backspace}{/Meta}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith(DEFAULTS.filter((pattern) => pattern !== '.hg'));
    await expect.element(option('.DS_Store')).toHaveFocus();
  });

  test('moves selection by arrow keys', async () => {
    await mount();

    await userEvent.click(option('.svn'));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(option('.hg')).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{End}');
    await expect.element(option('Thumbs.db')).toHaveFocus();

    await userEvent.keyboard('{Home}');
    await expect.element(option('.git')).toHaveFocus();
  });

  test('shows typed pattern undimmed while inherited', async () => {
    await render(
      <PatternRow
        id="hidden"
        label="Hidden files"
        description="Hide matching files and folders in the file tree."
        duplicate={(pattern) => `“${pattern}” is already hidden.`}
        patterns={['.git/']}
        inherited
        onChange={() => {}}
      />,
    );

    await userEvent.fill(adding(), 'dist/');

    expect(getComputedStyle(adding().element()).color).not.toBe(getComputedStyle(option('.git/').element()).color);
  });

  test('shows only add field when empty', async () => {
    await mount([]);

    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    await expect.element(adding()).toBeVisible();
  });
});
