import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EnvironmentRow } from './-environment-row';

const ENVIRONMENT = { EDITOR: 'vim', PAGER: 'less', LANG: 'en_US.UTF-8' };

// Renders the row with `environment`, which it keeps as it changes. Returns the row's change listener.
async function mount(environment: Readonly<Record<string, string>> = ENVIRONMENT) {
  const onChange = vi.fn<(environment: Readonly<Record<string, string>>) => void>();
  await render(<Stateful environment={environment} onChange={onChange} />);
  return onChange;
}

function Stateful({
  environment,
  onChange,
}: {
  environment: Readonly<Record<string, string>>;
  onChange: (environment: Readonly<Record<string, string>>) => void;
}) {
  const [current, setCurrent] = useState(environment);
  return (
    <EnvironmentRow
      id="environment"
      label="Environment"
      description="Variables set for new terminals."
      environment={current}
      onChange={(next) => {
        onChange(next);
        setCurrent(next);
      }}
    />
  );
}

function option(variable: string) {
  return page.getByRole('option', { name: variable, exact: true });
}

const name = () => page.getByRole('textbox', { name: 'Name' });

const value = () => page.getByRole('textbox', { name: 'Value' });

const adding = () => page.getByRole('button', { name: 'Add variable' });

// Returns the entries of the environment the listener last received, in order.
function last(onChange: Awaited<ReturnType<typeof mount>>) {
  return Object.entries(onChange.mock.lastCall?.[0] ?? {});
}

describe('EnvironmentRow', () => {
  test('adds variable', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('SHELL{Tab}/bin/zsh{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(last(onChange)).toEqual([...Object.entries(ENVIRONMENT), ['SHELL', '/bin/zsh']]);
    await expect.element(name()).toHaveValue('');
    await expect.element(value()).toHaveValue('');
    await expect.element(name()).toHaveFocus();
  });

  test('adds variable on blur', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('SHELL{Tab}/bin/zsh{Tab}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, SHELL: '/bin/zsh' });
    await expect.element(adding()).toBeVisible();
  });

  test('adds variable with empty value', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('DEBUG{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, DEBUG: '' });
  });

  test('trims name, keeping value as typed', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard(' PS1 {Tab} $ {Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, PS1: ' $ ' });
  });

  test('ignores new variable without name', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('  {Tab}vim{Enter}');

    await expect.element(adding()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('closes new variable on Escape', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('SHELL{Escape}');

    await expect.element(adding()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('edits name in place, keeping position', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByText('PAGER', { exact: true }));
    await expect.element(name()).toHaveValue('PAGER');
    await expect.element(name()).toHaveFocus();
    await userEvent.keyboard('MANPAGER{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(last(onChange)).toEqual([
      ['EDITOR', 'vim'],
      ['MANPAGER', 'less'],
      ['LANG', 'en_US.UTF-8'],
    ]);
    await expect.element(option('MANPAGER=less')).toHaveFocus();
  });

  test('edits value on clicking it', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByText('less', { exact: true }));
    await expect.element(value()).toHaveFocus();
    await userEvent.keyboard('bat{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, PAGER: 'bat' });
  });

  test('edits selected variable on Enter', async () => {
    await mount();

    await userEvent.click(option('PAGER=less'));
    await userEvent.keyboard('{Escape}');
    await expect.element(option('PAGER=less')).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await expect.element(name()).toHaveValue('PAGER');
  });

  test('saves open edit on clicking another variable', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByText('less', { exact: true }));
    await userEvent.keyboard('bat');
    await userEvent.click(option('EDITOR=vim'));

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, PAGER: 'bat' });
    await expect.element(name()).toHaveValue('EDITOR');
  });

  test('removes variable with emptied name', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByText('PAGER', { exact: true }));
    await userEvent.keyboard('{Backspace}{Enter}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ EDITOR: 'vim', LANG: 'en_US.UTF-8' });
  });

  test('saves on blur', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByText('less', { exact: true }));
    await userEvent.keyboard('bat{Tab}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ ...ENVIRONMENT, PAGER: 'bat' });
  });

  test('cancels on Escape', async () => {
    const onChange = await mount();

    await userEvent.click(option('PAGER=less'));
    await userEvent.keyboard('X{Escape}');

    await expect.element(option('PAGER=less')).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('rejects duplicate name', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('EDITOR{Enter}');

    await expect.element(name()).toHaveAttribute('aria-invalid', 'true');
    await expect.element(name()).toHaveAccessibleDescription('“EDITOR” is already set.');
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.keyboard('{Backspace}');

    await expect.element(name()).not.toHaveAttribute('aria-invalid');
  });

  test('rejects name containing equals sign', async () => {
    const onChange = await mount();

    await userEvent.click(adding());
    await userEvent.keyboard('A=B{Enter}');

    await expect.element(name()).toHaveAccessibleDescription('A name cannot contain “=”.');
    await expect.element(name()).toHaveValue('A=B');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('removes variable by button', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByRole('button', { name: 'Remove PAGER' }));

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ EDITOR: 'vim', LANG: 'en_US.UTF-8' });
  });

  test('removes selected variable by Mod-Backspace', async () => {
    const onChange = await mount();

    await userEvent.click(option('PAGER=less'));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Meta>}{Backspace}{/Meta}');

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({ EDITOR: 'vim', LANG: 'en_US.UTF-8' });
    await expect.element(option('LANG=en_US.UTF-8')).toHaveFocus();
  });

  test('moves selection by arrow keys', async () => {
    await mount();

    await userEvent.click(option('EDITOR=vim'));
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(option('PAGER=less')).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{End}');
    await expect.element(option('LANG=en_US.UTF-8')).toHaveFocus();

    await userEvent.keyboard('{Home}');
    await expect.element(option('EDITOR=vim')).toHaveFocus();
  });

  test('resets to empty', async () => {
    const onChange = await mount();

    await userEvent.click(page.getByRole('button', { name: 'Reset Environment' }));

    await expect.poll(() => onChange.mock.calls.length).toBe(1);
    expect(onChange).toHaveBeenCalledWith({});
  });

  test('shows only add button when empty', async () => {
    await mount({});

    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Reset Environment' })).not.toBeInTheDocument();
    await expect.element(adding()).toBeVisible();
  });
});
