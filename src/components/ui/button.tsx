import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'ghost';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-paper hover:bg-accent/90 disabled:bg-paper-sunken',
  secondary: 'border border-rule bg-paper-raised text-ink hover:border-accent',
  ghost: 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'md' | 'sm';
};

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'touch-area inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors duration-150',
        'disabled:pointer-events-none disabled:border-transparent disabled:text-ink-faint',
        size === 'md' ? 'h-10 px-4 text-sm' : 'h-8 px-3 text-sm',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> & {
  /** Accessible name, also shown as a tooltip. Required: icon-only buttons have no visible text. */
  label: string;
  icon: ReactNode;
  size?: 'lg' | 'md' | 'sm';
  /** `accent`: a ghost button whose icon is in `--accent`, for the action a toolbar leads with. */
  variant?: 'ghost' | 'primary' | 'accent';
};

const iconSizes = { lg: 'size-14', md: 'size-10', sm: 'size-9' };
const iconVariants = {
  primary: 'bg-accent text-paper hover:bg-accent/90',
  ghost: 'text-ink-muted hover:bg-paper-sunken hover:text-ink aria-pressed:text-accent',
  accent: 'text-accent hover:bg-paper-sunken',
};

export function IconButton({
  label,
  icon,
  size = 'md',
  variant = 'ghost',
  type = 'button',
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        'touch-area inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-150',
        'disabled:pointer-events-none disabled:text-ink-faint',
        iconSizes[size],
        iconVariants[variant],
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  );
}
