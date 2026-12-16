'use client';

import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';
import { createContext, type ReactNode, useContext, useMemo } from 'react';

import { cn } from '../lib/utils';

/**
 * Whether a tooltip labels or describes its trigger.
 */
export type TooltipType = 'label' | 'description';

const DEFAULT_DELAYS: Readonly<Record<TooltipType, number>> = { label: 300, description: 1000 };

const TooltipDelaysContext = createContext(DEFAULT_DELAYS);
const TooltipGroupContext = createContext(false);
const TooltipTypeContext = createContext<TooltipType>('label');

/**
 * Sets the time to wait before tooltips appear.
 */
export function TooltipProvider({
  labelDelay = DEFAULT_DELAYS.label,
  descriptionDelay = DEFAULT_DELAYS.description,
  children,
}: {
  labelDelay?: number;
  descriptionDelay?: number;
  children?: ReactNode;
}) {
  const delays = useMemo(() => ({ label: labelDelay, description: descriptionDelay }), [labelDelay, descriptionDelay]);
  return <TooltipDelaysContext value={delays}>{children}</TooltipDelaysContext>;
}

/**
 * Returns the milliseconds a tooltip of `type` waits before appearing.
 */
export function useTooltipDelay(type: TooltipType): number {
  return useContext(TooltipDelaysContext)[type];
}

/**
 * Groups related tooltips. Once a tooltip is open, hovering over other tooltips in the group opens them without delay.
 */
export function TooltipGroup({ ...props }: Omit<TooltipPrimitive.Provider.Props, 'delay'>) {
  return (
    <TooltipGroupContext value>
      <TooltipPrimitive.Provider data-slot="tooltip-group" {...props} />
    </TooltipGroupContext>
  );
}

export function Tooltip({ type = 'label', ...props }: TooltipPrimitive.Root.Props & { type?: TooltipType }) {
  const root = (
    <TooltipTypeContext value={type}>
      <TooltipPrimitive.Root data-slot="tooltip" {...props} />
    </TooltipTypeContext>
  );
  return useContext(TooltipGroupContext) ? root : <TooltipGroup>{root}</TooltipGroup>;
}

export function TooltipTrigger({ ...props }: Omit<TooltipPrimitive.Trigger.Props, 'delay'>) {
  const delay = useTooltipDelay(useContext(TooltipTypeContext));
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" delay={delay} {...props} />;
}

export function TooltipContent({
  className,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  alignOffset = 0,
  anchor,
  container,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  // `container` redirects the portal from `<body>`. Needed wherever the default
  // target is the wrong one: a themed subtree, or a stacking context the popup
  // has to stay inside.
  Pick<TooltipPrimitive.Portal.Props, 'container'> &
  Pick<TooltipPrimitive.Positioner.Props, 'align' | 'alignOffset' | 'anchor' | 'side' | 'sideOffset'>) {
  return (
    <TooltipPrimitive.Portal container={container}>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-50"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            'z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-md bg-popover px-3 py-1.5 text-(length:--tooltip-text)/(--tooltip-line-height) text-popover-foreground shadow-md ring-1 ring-foreground/10 transition-[transform,opacity] duration-125 ease-out has-data-[slot=kbd]:gap-2 data-ending-style:scale-97 data-ending-style:opacity-0 data-instant:duration-0 data-starting-style:scale-97 data-starting-style:opacity-0',
            className,
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}
