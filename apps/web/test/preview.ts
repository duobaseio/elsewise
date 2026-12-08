import { vi } from 'vitest';

// Waits for the settings preview to highlight its sample and to be as wide as the sample's longest line, which it is
// once the language and the fonts have loaded. The page must be wide enough for the preview to fit that line.
export async function settlePreview() {
  await vi.waitFor(() => {
    if (document.querySelector('.cm-line span') === null) {
      throw new Error('not highlighted');
    }
  });
  await document.fonts.ready;
  await vi.waitFor(() => {
    const scroller = document.querySelector<HTMLElement>('.cm-scroller');
    const content = scroller?.querySelector<HTMLElement>('.cm-content');
    const line = content?.querySelector<HTMLElement>('.cm-line');
    if (!scroller || !content || !line) {
      throw new Error('not rendered');
    }

    const left = content.getBoundingClientRect().left;
    const range = document.createRange();
    let right = left;
    for (const line of content.querySelectorAll('.cm-line')) {
      range.selectNodeContents(line);
      right = Math.max(right, range.getBoundingClientRect().right);
    }
    const text = Math.max(right - left, Number.parseFloat(getComputedStyle(content).minWidth) || 0);
    const gutters = scroller.querySelector<HTMLElement>('.cm-gutters')?.offsetWidth ?? 0;
    const padding = Number.parseFloat(getComputedStyle(line).paddingRight);
    if (Math.abs(scroller.clientWidth - Math.ceil(gutters + text + padding)) > 1) {
      throw new Error('not fitted');
    }
  });
}
