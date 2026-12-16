import { Input as InputPrimitive } from '@base-ui/react/input';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/utils';

const inputVariants = cva(
  'block w-full min-w-0 border border-input bg-transparent transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-foreground disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive dark:bg-input/30',
  {
    variants: {
      size: {
        default: 'h-(--input-height) rounded-lg px-2.5 py-1 text-base',
        sm: 'h-(--input-height-sm) rounded-[min(var(--radius-md),10px)] px-2.5 py-1 text-(length:--input-text-sm)',
        xs: 'h-6 rounded-sm px-[calc(--spacing(2)-1px)] py-1 text-sm',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

export function Input({
  className,
  size = 'default',
  ...props
}: Omit<InputPrimitive.Props, 'size'> & VariantProps<typeof inputVariants>) {
  return <InputPrimitive data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}
