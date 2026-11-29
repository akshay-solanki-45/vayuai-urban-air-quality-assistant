import React from 'react';
import { motion } from 'motion/react';
import { Info } from 'lucide-react';

interface PageHeaderProps {
  kicker?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ kicker, title, subtitle, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[var(--vayu-border)]">
      <div className="space-y-1.5 min-w-0">
        {kicker && (
          <div className="text-xs font-medium text-[var(--vayu-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {kicker}
          </div>
        )}
        <h1 className="font-display text-2xl sm:text-[1.75rem] font-bold tracking-[-0.025em] leading-tight text-[var(--vayu-text)]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-[var(--vayu-muted)] leading-relaxed max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </header>
  );
}

interface SectionSurfaceProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'normal' | 'compact' | 'none';
  as?: 'section' | 'div' | 'article';
  ariaLabel?: string;
  ariaLabelledBy?: string;
}

export function SectionSurface({
  children,
  className = '',
  padding = 'normal',
  as = 'section',
  ariaLabel,
  ariaLabelledBy,
}: SectionSurfaceProps) {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'compact'
        ? 'p-5'
        : 'p-6 sm:p-7';
  const Tag = as;
  return (
    <Tag
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={`vayu-surface rounded-2xl ${padClass} ${className}`}
    >
      {children}
    </Tag>
  );
}

interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutGroupId: string;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutGroupId,
  ariaLabel,
}: SegmentedControlProps<T>) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % options.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + options.length) % options.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = options.length - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      onChange(options[nextIndex].id);
      const container = e.currentTarget.parentElement;
      const nextBtn = container?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex];
      nextBtn?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center p-1 rounded-xl bg-[var(--vayu-subtle)] border border-[var(--vayu-border)] gap-0.5"
    >
      {options.map((opt, idx) => {
        const active = opt.id === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`relative px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active ? 'text-[var(--vayu-text)]' : 'text-[var(--vayu-muted)] hover:text-[var(--vayu-text)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${layoutGroupId}`}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 rounded-lg bg-[var(--vayu-surface)] border border-[var(--vayu-border)] shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface NoticeBarProps {
  icon?: React.ComponentType<{ className?: string }>;
  title?: string;
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'warning';
}

export function NoticeBar({
  icon: Icon = Info,
  title,
  children,
  tone = 'neutral',
}: NoticeBarProps) {
  const iconColor =
    tone === 'warning'
      ? 'text-[#F97316]'
      : tone === 'accent'
        ? 'text-[var(--vayu-accent)]'
        : 'text-[var(--vayu-muted)]';

  return (
    <div className="rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] px-4 py-3.5 flex items-start gap-3 text-xs leading-relaxed text-[var(--vayu-muted)]">
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
      <div className="min-w-0">
        {title && <strong className="text-[var(--vayu-text)] font-semibold mr-1.5">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="vayu-surface rounded-2xl px-6 py-12 text-center flex flex-col items-center justify-center">
      <div className="w-11 h-11 rounded-xl bg-[var(--vayu-elevated)] text-[var(--vayu-muted)] flex items-center justify-center">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="mt-4 font-display font-semibold text-base text-[var(--vayu-text)]">{title}</h3>
      <p className="mt-1.5 text-xs sm:text-sm text-[var(--vayu-muted)] max-w-md leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PrimaryButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`vayu-pressable h-10 px-4 rounded-xl bg-[#16865B] dark:bg-[#20B879] text-white dark:text-[#071B17] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#126F4B] dark:hover:bg-[#27C986] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`vayu-pressable h-10 px-4 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-surface)] hover:bg-[var(--vayu-elevated)] text-[var(--vayu-text)] text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}
