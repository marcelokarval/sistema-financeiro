'use client';

import { Progress } from '@/components/ui/progress';
import { useSafeLocale } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { cn } from '@/lib/utils';
import { useQuietPrivacy } from './quiet-feedback';

export interface FinanceProgressProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  valueText?: string;
  displayValue?: string;
  description?: string;
  ariaLabel?: string;
  showHeader?: boolean;
  showRange?: boolean;
  showValues?: boolean;
  tone?: 'primary' | 'positive' | 'warning' | 'danger';
  className?: string;
  trackClassName?: string;
}

/** Accessible determinate progress bar built on the app Progress primitive. */
export function FinanceProgress({
  label,
  value,
  min = 0,
  max = 100,
  unit,
  valueText,
  displayValue,
  description,
  ariaLabel,
  showHeader = true,
  showRange = false,
  showValues = true,
  tone = 'primary',
  className,
  trackClassName,
}: FinanceProgressProps) {
  const locale = useSafeLocale();
  const privacy = useQuietPrivacy();
  if (!showValues || !privacy.showValues) return null;
  const formatBound = (bound: number) => numberFmt(bound, locale) + (unit ? (unit === '%' ? '%' : ` ${unit}`) : '');
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 100;
  const clamped = Math.min(safeMax, Math.max(safeMin, Number.isFinite(value) ? value : safeMin));
  const span = safeMax - safeMin;
  const percent = span > 0 ? ((clamped - safeMin) / span) * 100 : 0;
  const resolvedValueText = valueText ?? formatBound(Number.isFinite(value) ? value : safeMin);
  const resolvedDisplayValue = displayValue ?? resolvedValueText;

  return (
    <div className={cn('quiet-progress min-w-0 space-y-1.5 wrap-anywhere', className)} data-tone={tone}>
      {showHeader && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
          <span className="min-w-0 break-words">{label}</span>
          <span className="font-mono tabular-nums">{resolvedDisplayValue}</span>
        </div>
      )}
      {description && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}
      <Progress
        value={percent}
        aria-label={ariaLabel ?? label}
        aria-valuemin={safeMin}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-valuetext={resolvedValueText}
        className={cn('h-1.5 bg-[var(--ds-track)]', trackClassName)}
      />
      {showRange && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">{formatBound(safeMin)}</span>
          <span className="font-mono tabular-nums">{formatBound(safeMax)}</span>
        </div>
      )}
    </div>
  );
}
