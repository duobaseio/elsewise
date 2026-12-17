import { cn } from '@/lib/cn';
import darkLogo from '../../../../brand/elsewise-dark-full-borderless.svg';
import lightLogo from '../../../../brand/elsewise-light-full-borderless.svg';

export function Logo({ className }: { className?: string }) {
  return (
    <>
      <img src={lightLogo} alt="Elsewise" className={cn('w-auto dark:hidden', className)} />
      <img src={darkLogo} alt="Elsewise" className={cn('hidden w-auto dark:block', className)} />
    </>
  );
}
