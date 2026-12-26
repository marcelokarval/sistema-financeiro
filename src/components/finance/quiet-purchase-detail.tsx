'use client';

import type { ReactNode } from 'react';
import { Pencil, ReceiptText, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { formatPurchaseDate, purchaseDateForInput } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import type { QuietTarget } from '@/lib/store';
import type { NamespaceTranslate } from './operations-i18n';
import type { PurchaseCardOption, PurchaseCategoryOption } from './purchase-editor';

export interface Purchase {
  id: string;
  merchant: string;
  totalAmount: number;
  date: string;
  cardId?: string | null;
  card?: PurchaseCardOption | null;
  categoryId?: string | null;
  category?: PurchaseCategoryOption | null;
  notes: string;
  updatedAt?: string;
  items: { id: string; name: string; quantity: number; unitPrice: number; totalPrice: number }[];
}

export { privateFilterSearch } from '@/lib/quiet-format';

export function downloadPurchases(rows: readonly Purchase[], locale: string, t: NamespaceTranslate) {
  const quote = (s: string) => `"${s.replace(/^(?=[\s\u0000-\u001f]*[=+@-])/, "'").replaceAll('"', '""')}"`;
  const csv = [[t('editor.dateLabel'), t('editor.merchantLabel'), t('records.type'), t('editor.cardLabel'), t('editor.categoryLabel'), 'BRL'],
    ...rows.map(p => [purchaseDateForInput(p.date), p.merchant, t('records.purchase'), p.card?.name ?? '', p.category?.name ?? '',
      numberFmt(p.totalAmount, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })])]
    .map(row => row.map(quote).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${t('title')}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function QuietPurchaseDetail({ purchase, blocked, retry, onEdit, onDelete, onClose, onCloseAutoFocus }: {
  purchase: Purchase;
  blocked: boolean;
  retry: ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  onClose: (destination?: QuietTarget) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const t = useSafeTranslations('purchases');
  const locale = useSafeLocale();
  const { showValues, guard } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  const merchant = text(purchase.merchant);
  const cardId = purchase.cardId ?? purchase.card?.id;
  return <FinanceFormDialogShell open title={t('records.details')} description={formatPurchaseDate(purchase.date, 'date', locale)}
    onOpenChange={open => { if (!open) onClose(); }} onCloseAutoFocus={onCloseAutoFocus}
    footer={<>
      <Button variant="ghost" className="size-11 text-destructive max-sm:flex-none!" disabled={blocked} onClick={onDelete}
        aria-label={t('records.deleteAria', { merchant })}><Trash2 aria-hidden="true" /></Button>
      <Button variant="ghost" className="mr-auto" disabled={blocked} onClick={onEdit} aria-label={t('records.editAria', { merchant })}>
        <Pencil aria-hidden="true" />{t('actions.edit')}</Button>
      <Button onClick={() => guard(() => onClose({ view: 'dashboard', tool: 'receipts', receiptType: 'purchase', id: purchase.id }))}>
        <ReceiptText aria-hidden="true" />{t('actions.receipt')}</Button>
    </>}>
    <h3 className="mb-4 wrap-anywhere font-semibold">{merchant}</h3>
    {retry}
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm">
      <dt className="text-muted-foreground">{t('editor.cardLabel')}</dt><dd className="text-right">{cardId ?
        <Button variant="link" className="h-auto px-0" onClick={() => onClose({ view: 'cards', id: cardId })}>
          {text(purchase.card?.name ?? t('editor.cardLabel'))}</Button> : t('editor.noCard')}</dd>
      <dt className="text-muted-foreground">{t('editor.categoryLabel')}</dt><dd className="text-right">{text(purchase.category?.name ?? t('filters.none'))}</dd>
    </dl>
    <h3 className="mt-5 text-sm font-semibold">{t('records.itemsHeading', { count: purchase.items.length })}</h3>
    {!purchase.items.length && <p className="my-3 text-sm text-muted-foreground">{t('editor.legacy')}</p>}
    <ul className="divide-y text-sm">{purchase.items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0"><strong>{text(item.name)}</strong>
        <p className="text-xs text-muted-foreground">{numberFmt(item.quantity, locale)} × <QuietAmount value={item.unitPrice} /></p>
      </div><QuietAmount value={item.totalPrice} />
    </li>)}</ul>
    <div className="flex flex-wrap justify-between gap-2 border-t py-3 font-semibold"><span>{t('records.total')}</span><QuietAmount value={purchase.totalAmount} /></div>
    {showValues && purchase.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t('records.notesPrefix', { notes: purchase.notes })}</p>}
  </FinanceFormDialogShell>;
}
