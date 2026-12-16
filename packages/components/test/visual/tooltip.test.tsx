import { useState } from 'react';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';

import { Tooltip, TooltipContent, TooltipGroup, TooltipTrigger } from '../../src/components/tooltip';

import { DENSITIES, Sheet, THEMES } from '../sheet';

// Sides, not states — a tooltip is never focusable and carries no hover,
// active or disabled rules, so only its placement varies.
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

for (const density of DENSITIES) {
  test.each(THEMES)(`tooltip sides ${density} (%s)`, async (theme) => {
    await render(<TooltipSheet density={density} theme={theme} />);

    // Base UI keeps one tooltip open per group. A closed popup can still paint, so the count is asserted rather than
    // trusted to the baseline.
    await expect
      .poll(
        () => page.getByTestId('sheet').element().querySelectorAll('[data-slot="tooltip-content"][data-open]').length,
      )
      .toBe(SIDES.length);

    await expect(page.getByTestId('sheet')).toMatchScreenshot(`tooltip-${density}-${theme}`);
  });
}

function TooltipSheet({ density, theme }: { density: (typeof DENSITIES)[number]; theme: 'light' | 'dark' }) {
  // The portal must land inside the sheet (for the local `.dark` and the
  // captured bounding box) and on a plain block — a portal *appends* to its
  // container, so the grid would lay popups out as items.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  return (
    <Sheet density={density} theme={theme}>
      <TooltipGroup>
        <div ref={setContainer}>
          <div className="grid grid-cols-2">
            {SIDES.map((side) => (
              // The popup is out of flow, so each cell must reserve the room
              // its tooltip needs — too small does not reflow, it crops.
              <div className="flex h-32 w-[22rem] items-center justify-center" key={side}>
                <Tooltip open>
                  <TooltipTrigger
                    className="rounded-lg border border-border px-2.5 py-1 text-base"
                    data-testid={`trigger-${side}`}
                  >
                    {side}
                  </TooltipTrigger>
                  <TooltipContent container={container} side={side}>
                    New worktree
                  </TooltipContent>
                </Tooltip>
              </div>
            ))}
          </div>
        </div>
      </TooltipGroup>
    </Sheet>
  );
}
