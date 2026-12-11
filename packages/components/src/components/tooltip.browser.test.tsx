import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';

import { Tooltip, TooltipContent, TooltipGroup, TooltipProvider, TooltipTrigger } from './tooltip';

function Pair() {
  return (
    <div className="flex gap-4 p-4">
      <Tooltip>
        <TooltipTrigger>first</TooltipTrigger>
        <TooltipContent>First tip</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger>second</TooltipTrigger>
        <TooltipContent>Second tip</TooltipContent>
      </Tooltip>
    </div>
  );
}

const first = () => page.getByRole('button', { name: 'first' });
const second = () => page.getByRole('button', { name: 'second' });
const tip = (text: string) => page.getByText(text);

const INSTANT = 100;
const DELAYED = 500;

test('inside a group, the second tooltip opens instantly and without animation', async () => {
  await render(
    <TooltipGroup>
      <Pair />
    </TooltipGroup>,
  );

  await userEvent.hover(first());
  await expect.element(tip('First tip'), { timeout: 2000 }).toBeVisible();
  expect(getComputedStyle(tip('First tip').element()).transitionDuration).toBe('0.125s');

  await userEvent.hover(second());
  await expect.element(tip('Second tip'), { timeout: INSTANT }).toBeVisible();
  expect(tip('Second tip').element()).toHaveAttribute('data-instant');
  expect(getComputedStyle(tip('Second tip').element()).transitionDuration).toBe('0s');
});

test('outside a group, every tooltip waits out the delay', async () => {
  await render(<Pair />);

  await userEvent.hover(first());
  await expect.element(tip('First tip'), { timeout: DELAYED }).toBeVisible();

  await userEvent.hover(second());
  await new Promise((resolve) => setTimeout(resolve, INSTANT));
  expect(tip('Second tip').query()).toBeNull();
  await expect.element(tip('Second tip'), { timeout: DELAYED }).toBeVisible();
});

test('inside a provider, its label delay applies', async () => {
  await render(
    <TooltipProvider labelDelay={1000}>
      <Pair />
    </TooltipProvider>,
  );

  await userEvent.hover(first());
  await new Promise((resolve) => setTimeout(resolve, DELAYED));
  expect(tip('First tip').query()).toBeNull();
  await expect.element(tip('First tip'), { timeout: 2000 }).toBeVisible();
});

test('inside a provider, its description delay applies', async () => {
  await render(
    <TooltipProvider descriptionDelay={INSTANT}>
      <Tooltip type="description">
        <TooltipTrigger>first</TooltipTrigger>
        <TooltipContent>First tip</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  );

  await userEvent.hover(first());
  await expect.element(tip('First tip'), { timeout: DELAYED }).toBeVisible();
});

test('description tooltip outwaits label tooltip', async () => {
  await render(
    <Tooltip type="description">
      <TooltipTrigger>first</TooltipTrigger>
      <TooltipContent>First tip</TooltipContent>
    </Tooltip>,
  );

  await userEvent.hover(first());
  await new Promise((resolve) => setTimeout(resolve, DELAYED));
  expect(tip('First tip').query()).toBeNull();
  await expect.element(tip('First tip'), { timeout: DELAYED }).toBeVisible();
});

test('inside a provider, a group still opens its second tooltip instantly', async () => {
  await render(
    <TooltipProvider>
      <TooltipGroup>
        <Pair />
      </TooltipGroup>
    </TooltipProvider>,
  );

  await userEvent.hover(first());
  await expect.element(tip('First tip'), { timeout: 2000 }).toBeVisible();

  await userEvent.hover(second());
  await expect.element(tip('Second tip'), { timeout: INSTANT }).toBeVisible();
});
