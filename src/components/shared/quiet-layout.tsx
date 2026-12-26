'use client';

import type { ComponentPropsWithRef, Key, ReactNode, Ref } from 'react';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { cn } from '@/lib/utils';
import { useQuietPrivacy } from './quiet-feedback';

export interface QuietHeadingProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  id?: string;
  ref?: Ref<HTMLHeadingElement>;
  className?: string;
}

export function QuietHeading({ title, description, actions, id, ref, className }: QuietHeadingProps) {
  return (
    <header className={cn('quiet-heading', className)}>
      <div className="min-w-0">
        <h1 id={id} ref={ref} tabIndex={-1}>{title}</h1>
        {description && <div className="mt-1.5 text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="quiet-actions">{actions}</div>}
    </header>
  );
}

export interface QuietStripProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/** Itens FinanceMetric mantêm os pares dt/dd e a legenda da base de cálculo. */
export function QuietStrip({ label, children, className }: QuietStripProps) {
  return <dl aria-label={label} className={cn('quiet-strip', className)}>{children}</dl>;
}

export interface QuietAmountProps {
  value: number;
  className?: string;
  signed?: boolean;
}

export function QuietAmount({ value, className, signed }: QuietAmountProps) {
  const { showValues } = useQuietPrivacy();
  const locale = useSafeLocale();
  const t = useSafeTranslations('shared');
  const amount = showValues ? `${signed && value > 0 ? '+' : ''}${currencyFmt(value, locale)}` : t('maskedValue');
  return <span className={cn('quiet-amount', className)}>{amount}</span>;
}

export interface QuietColumn<T> {
  key: string;
  label: string;
  render: (item: T) => ReactNode;
  align?: 'start' | 'end';
  /** Não invocar o renderizador nem montar seu conteúdo quando os valores estão ocultos. */
  sensitive?: boolean;
  className?: string;
}

export interface QuietTableProps<T> {
  label: string;
  rows: readonly T[];
  rowKey: (item: T) => Key;
  columns: readonly QuietColumn<T>[];
  rowProps?: (item: T) => ComponentPropsWithRef<'tr'>;
  className?: string;
}

export function QuietTable<T>({ label, rows, rowKey, columns, rowProps, className }: QuietTableProps<T>) {
  const { showValues } = useQuietPrivacy();
  const t = useSafeTranslations('shared');
  return (
    <div className={cn('quiet-ledger', className)}>
      <table aria-label={label} className="quiet-records" role="table">
        <thead role="rowgroup">
          <tr role="row">
            {columns.map(column => (
              <th key={column.key} scope="col" role="columnheader" data-align={column.align}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(item => (
            <tr {...rowProps?.(item)} key={rowKey(item)} role="row">
              {columns.map(column => (
                <td key={column.key} role="cell" data-align={column.align}>
                  <span aria-hidden="true" className="quiet-cell-label">{column.label}</span>
                  <div className={cn('quiet-cell', column.className)}>
                    {column.sensitive && !showValues ? t('maskedValue') : column.render(item)}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
