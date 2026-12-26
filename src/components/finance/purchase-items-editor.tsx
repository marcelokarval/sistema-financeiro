'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { parseQuietAmount } from '@/lib/quiet-format';

export interface PurchaseItemDraft {
  id?: string;
  name: string;
  quantity: number | string;
  unitPrice: number | string;
  totalPrice?: number;
  original?: { name: string; quantity: number; unitPrice: number; totalPrice: number };
}

export type ItemField = 'name' | 'quantity' | 'price';
export type ItemError = { index: number; field: ItemField };

/** Alinha os decimais do JSON, inclusive em notação científica, e só converte ao Float no fim. */
function sumWithHistory(cents: number, history: readonly number[]) {
  if (!history.length) return cents / 100;
  let units = BigInt(cents);
  let scale = 2;
  for (const amount of history) {
    const [coefficient, exponent = '0'] = String(amount).split('e');
    const [whole, fraction = ''] = coefficient.split('.');
    const places = fraction.length - Number(exponent);
    if (places > scale) {
      units *= BigInt(10) ** BigInt(places - scale);
      scale = places;
    }
    units += BigInt(whole + fraction) * BigInt(10) ** BigInt(scale - places);
  }
  return Number(`${units}e-${scale}`);
}

/** Só valores editados passam pela conversão em centavos. Uma linha histórica pode conter frações de centavo. */
export function projectItems(rows: readonly PurchaseItemDraft[], locale: string) {
  let cents = 0;
  const preserved: number[] = [];
  const errors: ItemError[] = [];
  const items = rows.map((row, index) => {
    const name = row.name === row.original?.name ? row.name : row.name.trim();
    const quantity = /^\d+$/.test(String(row.quantity)) ? Number(row.quantity) : 0;
    if (row.original && row.unitPrice === row.original.unitPrice && quantity === row.original.quantity && name) {
      preserved.push(row.original.totalPrice);
      return { name, quantity, unitPrice: row.original.unitPrice, totalPrice: row.original.totalPrice };
    }
    const price = typeof row.unitPrice === 'number' ? parseQuietAmount(String(row.unitPrice), 'en') : parseQuietAmount(row.unitPrice, locale);
    const subtotal = Math.round((price ?? 0) * 100) * quantity;
    const field = !name ? 'name' : quantity < 1 || quantity > 2147483647 ? 'quantity'
      : price === null || price < 0 || !Number.isSafeInteger(subtotal + cents) ? 'price' : null;
    if (field) errors.push({ index, field });
    else cents += subtotal;
    return { name, quantity, unitPrice: price ?? 0, totalPrice: field ? 0 : subtotal / 100 };
  });
  return { items, errors, total: sumWithHistory(cents, preserved) };
}

export interface PurchaseItemsEditorProps {
  items: readonly PurchaseItemDraft[];
  onItemChange: (index: number, field: keyof PurchaseItemDraft, value: string | number) => void;
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
  errors?: ItemError[];
  inputLocale?: string;
}

export function PurchaseItemsEditor({ items, onItemChange, onAddItem, onRemoveItem, errors, inputLocale }: PurchaseItemsEditorProps) {
  const t = useSafeTranslations('purchases');
  const locale = useSafeLocale();
  const projected = projectItems(items, inputLocale ?? locale);
  const focusLine = (index: number) => {
    if (typeof window !== 'undefined') window.requestAnimationFrame(() => document.getElementById(`purchase-item-name-${index}`)?.focus());
  };
  return <fieldset className="min-w-0 space-y-3">
    <legend className="sr-only">{t('itemsEditor.legend')}</legend>
    <div className="quiet-actions justify-between">
      <strong className="text-sm">{t('itemsEditor.title')}</strong>
      <Button type="button" variant="secondary" onClick={() => { onAddItem(); focusLine(items.length); }}>
        <Plus aria-hidden="true" />{t('itemsEditor.addItem')}
      </Button>
    </div>
    {items.map((item, index) => {
      const row = projected.items[index];
      const error = errors?.find(e => e.index === index);
      const errorId = `item-error-${index}`;
      const attrs = (field: ItemField) => ({ id: `purchase-item-${field}-${index}`,
        'aria-invalid': error?.field === field, 'aria-describedby': error?.field === field ? errorId : undefined });
      return <div key={item.id ?? index} role="group" aria-label={t('itemsEditor.itemGroupAria', { index: index + 1 })}
        className="grid min-w-0 grid-cols-2 gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <Label htmlFor={`purchase-item-name-${index}`}>{t('itemsEditor.itemNameLabel')}</Label>
          <Input {...attrs('name')} value={item.name} onChange={e => onItemChange(index, 'name', e.target.value)} />
        </div>
        <div className="min-w-0">
          <Label htmlFor={`purchase-item-quantity-${index}`}>{t('itemsEditor.quantityLabel')}</Label>
          <Input {...attrs('quantity')} inputMode="numeric" value={item.quantity} onChange={e => onItemChange(index, 'quantity', e.target.value)} />
        </div>
        <div className="min-w-0">
          <Label htmlFor={`purchase-item-price-${index}`}>{t('itemsEditor.unitPriceLabel')}</Label>
          <Input {...attrs('price')} inputMode="decimal"
            value={typeof item.unitPrice === 'number' ? numberFmt(item.unitPrice, inputLocale ?? locale, { useGrouping: false, maximumFractionDigits: 20 }) : item.unitPrice}
            placeholder={numberFmt(0, inputLocale ?? locale, { minimumFractionDigits: 2 })}
            onChange={e => onItemChange(index, 'unitPrice', e.target.value)} />
        </div>
        {error && <p className="col-span-full text-sm text-destructive" id={errorId} role="alert">
          {error.field === 'name' ? t('itemsEditor.nameRequired') : t('errors.invalidItems')}</p>}
        <div className="col-span-full flex flex-wrap items-center justify-between gap-1">
          <p className="text-xs text-muted-foreground">{index + 1} · {numberFmt(row.quantity, locale)} × <QuietAmount value={row.unitPrice} /> = <QuietAmount value={row.totalPrice} /></p>
          <Button type="button" variant="ghost" size="icon" className="size-11 text-destructive" disabled={items.length === 1}
            aria-label={t('itemsEditor.removeItemAria', { index: index + 1 })}
            onClick={() => { onRemoveItem(index); focusLine(Math.min(index, items.length - 2)); }}><Trash2 aria-hidden="true" /></Button>
        </div>
      </div>;
    })}
  </fieldset>;
}
