'use client';

import { Fragment, type ReactNode } from 'react';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { maskQuietText } from '@/lib/quiet-format';
import { cn } from '@/lib/utils';
import { QuietSensitive } from './quiet-feedback';

export type FinanceRowTone = 'positive' | 'negative' | 'neutral';
export type FinanceRowVariant = 'compact' | 'default' | 'timeline';

/** Alternativas públicas: apenas conteúdo sem montantes, inclusive nos atributos e portais.
 * Ações que revelam valores devem usar guard. Slots únicos também aparecem sem máscara. */
export interface FinanceRowSafeSlots {
  description?: string;
  /** Acionador exclusivamente público, com o próprio rótulo protegido por QuietSensitive. */
  publicTrigger?: boolean;
  metadata?: string;
  leading?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

export interface FinanceRowProps {
  description: ReactNode;
  metadata?: ReactNode;
  amount: number;
  tone?: FinanceRowTone;
  variant?: FinanceRowVariant;
  leading?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  safeSlots?: FinanceRowSafeSlots;
  showValues?: boolean;
  maskedValue?: string;
  showSign?: boolean;
  ariaLabel?: string;
  className?: string;
}

const rowVariants: Record<FinanceRowVariant, string> = {
  compact: 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5',
  default: 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3',
  timeline: 'flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/30',
};

const leadingWrapperVariants: Record<FinanceRowVariant, string> = {
  compact: 'flex min-w-0 flex-1 basis-40 items-start gap-2',
  default: 'flex min-w-0 flex-1 basis-32 items-start gap-2.5',
  timeline: 'flex min-w-0 flex-1 items-center gap-2.5',
};

const descriptionVariants: Record<FinanceRowVariant, string> = {
  compact: 'break-words text-sm font-medium',
  default: 'wrap-anywhere text-sm font-medium',
  timeline: 'break-words text-sm font-medium',
};

const metadataVariants: Record<FinanceRowVariant, string> = {
  compact: 'text-xs leading-relaxed text-muted-foreground',
  default: 'wrap-anywhere text-xs text-muted-foreground',
  timeline: 'mt-0.5 text-xs text-muted-foreground',
};

const amountVariants: Record<FinanceRowVariant, string> = {
  compact: 'ml-auto font-mono text-sm font-medium tabular-nums tracking-tight',
  default: 'mr-1 wrap-anywhere font-mono text-sm font-medium tabular-nums',
  timeline: 'ml-2 wrap-anywhere font-mono text-sm font-semibold tabular-nums',
};

const toneClasses: Record<FinanceRowTone, string> = {
  positive: 'text-[var(--ds-accent-positive)]',
  negative: 'text-[var(--ds-accent-danger)]',
  neutral: 'text-foreground',
};

/** Shared financial activity/transaction row with semantic tones, privacy mask, and optional action slots. */
export function FinanceRow({
  description,
  metadata,
  amount,
  tone,
  variant = 'default',
  leading,
  actions,
  children,
  safeSlots,
  showValues: localValues = true,
  maskedValue,
  showSign = true,
  ariaLabel,
  className,
}: FinanceRowProps) {
  const locale = useSafeLocale();
  const t = useSafeTranslations('shared');
  const resolvedMaskedValue = maskedValue && !/\d/.test(maskedValue) ? maskedValue : t('maskedValue');
  const resolvedTone: FinanceRowTone = tone ?? (amount >= 0 ? 'positive' : 'negative');
  const sign = !showSign || resolvedTone === 'neutral' ? '' : resolvedTone === 'positive' ? '+' : '−';

  function renderRow(showValues: boolean) {
    // Não tentar sanitizar uma árvore React opaca: os próprios componentes podem criar portais.
    const publicDescription = safeSlots?.description ?? (typeof description === 'string' ? description : t('privacy.title'));
    const publicMetadata = safeSlots?.metadata ?? (typeof metadata === 'string' ? metadata : '');
    const rowDescription = showValues || safeSlots?.publicTrigger ? description : maskQuietText(publicDescription);
    const rowMetadata = showValues ? metadata ?? safeSlots?.metadata : maskQuietText(publicMetadata);
    // Separar a identidade de cada alternativa evita herdar estado privado, inclusive
    // em portais. Um slot exclusivamente público mantém a mesma identidade.
    function slot(name: 'leading' | 'actions' | 'children', original: ReactNode) {
      const privateSlot = showValues && original != null;
      const content = privateSlot ? original : safeSlots?.[name];
      if (content == null || typeof content === 'boolean') return null;
      return <Fragment key={`${name}:${privateSlot ? 'private' : 'public'}`}>{content}</Fragment>;
    }
    const rowLeading = slot('leading', leading);
    const rowActions = slot('actions', actions);
    const rowChildren = slot('children', children);
    const hasActions = Boolean(rowActions) || Boolean(rowChildren);
    const amountNode = (
      <span className={cn('min-w-0 wrap-anywhere', amountVariants[variant], toneClasses[resolvedTone])}>
        {showValues ? `${sign}${currencyFmt(Math.abs(amount), locale)}` : resolvedMaskedValue}
      </span>
    );

    return (
      <li aria-label={showValues ? ariaLabel : undefined} className={cn('quiet-row min-w-0 wrap-anywhere', rowVariants[variant], className)}>
        <div className={leadingWrapperVariants[variant]}>
          {rowLeading}
          <div className="min-w-0">
            <p className={descriptionVariants[variant]}>{rowDescription}</p>
            {rowMetadata != null && rowMetadata !== '' && (
              <div className={metadataVariants[variant]}>{rowMetadata}</div>
            )}
          </div>
        </div>
        {hasActions ? (
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1">
            {amountNode}
            {rowActions}
            {rowChildren}
          </div>
        ) : amountNode}
      </li>
    );
  }
  return <QuietSensitive>{visible => renderRow(visible && localValues)}</QuietSensitive>;
}
