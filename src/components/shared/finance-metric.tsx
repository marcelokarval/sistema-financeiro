'use client';

import type { ReactNode } from 'react';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { maskQuietText } from '@/lib/quiet-format';
import { cn } from '@/lib/utils';
import { QuietSensitive } from './quiet-feedback';

export type FinanceMetricVariant = 'cell' | 'strip' | 'compact';
export type FinanceMetricTone = 'default' | 'positive' | 'danger' | 'warning';

export interface FinanceMetricProps {
  label: ReactNode;
  value: ReactNode;
  /** count (inteiro) e date (data civil formatada) são metadados públicos, sem valores monetários. */
  kind?: 'currency' | 'count' | 'date' | 'percent';
  caption?: ReactNode;
  variant?: FinanceMetricVariant;
  tone?: FinanceMetricTone;
  showValues?: boolean;
  maskedValue?: string;
  ariaLabel?: string;
  className?: string;
  valueClassName?: string;
}

const containerVariants: Record<FinanceMetricVariant, string> = {
  cell: 'min-w-0 p-3 sm:p-4',
  strip: 'min-w-0 border-b border-border p-3 even:border-l nth-[n+3]:border-b-0 sm:border-b-0 sm:p-4 sm:[&:not(:first-child)]:border-l',
  compact: 'min-w-0',
};

const labelVariants: Record<FinanceMetricVariant, string> = {
  cell: 'text-xs font-medium text-muted-foreground',
  strip: 'text-xs font-medium text-muted-foreground',
  compact: 'text-muted-foreground',
};

const valueVariants: Record<FinanceMetricVariant, string> = {
  cell: 'mt-1 wrap-anywhere font-mono text-base font-semibold tabular-nums sm:text-lg',
  strip: 'mt-1 wrap-anywhere font-mono text-base font-semibold tabular-nums sm:text-lg',
  compact: 'wrap-anywhere font-mono font-semibold tabular-nums',
};

const toneClasses: Record<FinanceMetricTone, string> = {
  default: '',
  positive: 'text-[var(--ds-accent-positive)]',
  danger: 'text-[var(--ds-accent-danger)]',
  warning: 'text-[var(--ds-accent-warning)]',
};

/** Shared definition-list metric item preserving <dt>/<dd> semantics, variants, and privacy masking. */
export function FinanceMetric({
  label,
  value,
  kind,
  caption,
  variant = 'cell',
  tone = 'default',
  showValues = true,
  maskedValue,
  ariaLabel,
  className,
  valueClassName,
}: FinanceMetricProps) {
  const t = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const isCount = kind === 'count' && typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  const isDate = kind === 'date' && typeof value === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value);
  const displayValue = isCount ? numberFmt(value, locale) : value;
  // Chamadas anteriores já fornecem moeda formatada. Não inferir BRL de um número sem unidade.
  const currency = kind === 'currency' || (kind == null && typeof value === 'string' && /R\$|\bBRL\b/.test(value));
  const defaultMask = currency ? t('maskedValue') : kind === 'percent' ? '•••%' : '••••••';
  const resolvedMaskedValue = maskedValue && !/\d/.test(maskedValue) ? maskedValue : defaultMask;
  const maskedLabel = typeof label === 'string' ? maskQuietText(label) : t('privacy.title');
  const renderMetric = (visible: boolean) => (
    <div aria-label={visible ? ariaLabel : undefined} className={cn('quiet-metric', containerVariants[variant], className)}>
      <dt className={labelVariants[variant]}>{visible ? label : maskedLabel}</dt>
      <dd className={cn(valueVariants[variant], visible && toneClasses[tone], valueClassName)}>
        {visible || isCount || isDate ? displayValue : resolvedMaskedValue}
      </dd>
      {caption != null && caption !== '' && (visible || (typeof caption === 'string' && !/\d/.test(caption))) && (
        <dd className="mt-1 text-xs text-muted-foreground">{caption}</dd>
      )}
    </div>
  );
  return <QuietSensitive>{visible => renderMetric(visible && showValues)}</QuietSensitive>;
}
