'use client';

import { useState } from 'react';
import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import { QuietFilters, type QuietFilterChip } from '@/components/shared/quiet-filters';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { maskQuietText, parseQuietAmount, statementDay } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { ACCOUNT_TYPE_KEYS, createFallbackTranslator, PT_OPERATIONS_MESSAGES, type NamespaceTranslate } from './operations-i18n';
import { useQuietHistoryState } from './sidebar';

export interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  color: string;
  icon: string;
  isActive: boolean;
  _count?: Record<string, number>;
}

export interface Transaction {
  id: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount: number;
  description: string;
  date: string;
  civilDay?: string;
  accountId?: string | null;
  account?: { id: string; name: string } | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  notes?: string | null;
}

export interface Category { id: string; name: string; type: string }

export function useAccountsText() {
  return createFallbackTranslator(useSafeTranslations('accounts'), PT_OPERATIONS_MESSAGES.accounts);
}

export function accountAmount(text: string, locale: string) {
  // Mantém também a entrada decimal sem agrupamento dos antigos campos numéricos.
  return parseQuietAmount(text, locale) ?? (/^\d+\.\d{1,2}$/.test(text) ? parseQuietAmount(text, 'en') : null);
}

export function movement(tx: Pick<Transaction, 'type' | 'amount'>) {
  return tx.type === 'TRANSFER' ? 0 : tx.type === 'INCOME' ? tx.amount : -tx.amount;
}

export function txLabel(t: NamespaceTranslate, type: string) {
  return t(type === 'TRANSFER' ? 'statement.recorded' : type === 'INCOME' ? 'detail.incomeType' : 'detail.expenseType');
}

export function statementCSV(rows: Transaction[], locale: string, t: NamespaceTranslate) {
  const quote = (s: string) => `"${s.replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""')}"`;
  return [[t('transactionFields.dateLabel'), t('transactionFields.descriptionLabel'), t('transactionFields.typeLabel'),
    t('statement.account'), t('transactionFields.categoryLabel'), 'BRL'], ...rows.map(tx => [
    statementDay(tx), tx.description, txLabel(t, tx.type), tx.account?.name ?? t('statement.noAccount'),
    tx.category?.name ?? t('statement.none'), currencyFmt(tx.amount, locale),
  ])].map(row => row.map(quote).join(';')).join('\r\n');
}

export function downloadStatement(rows: Transaction[], locale: string, t: NamespaceTranslate) {
  const url = URL.createObjectURL(new Blob(['\ufeff', statementCSV(rows, locale, t)], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${t('statement.file')}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const empty = { search: '', status: '', type: '', sort: '', from: '', to: '', category: '' };
const noCategory = '__none__';
const match = (query: string, ...texts: Array<string | null | undefined>) =>
  normalizeSearchText(texts.join(' ')).includes(normalizeSearchText(query.trim()));

// Um marcador por dígito mantém os índices do campo. Só o trecho editado vem
// do controle mascarado; prefixo e sufixo permanecem no estado privado.
const privateSearch = (value: string) => value.replace(/\d/g, '•');

function editPrivateSearch(previous: string, next: string) {
  const display = privateSearch(previous);
  const input = typeof document === 'undefined' ? null : document.activeElement;
  const caret = input instanceof Object && 'selectionStart' in input && typeof input.selectionStart === 'number'
    ? input.selectionStart : next.length;
  let start = 0;
  while (start < caret && start < display.length && display[start] === next[start]) start++;
  let suffix = 0;
  while (suffix < Math.min(display.length, next.length) - start && display.at(-1 - suffix) === next.at(-1 - suffix)) suffix++;
  return previous.slice(0, start) + next.slice(start, next.length - suffix) + previous.slice(previous.length - suffix);
}

/** null: coleção de contas; string vazia: extrato de todas, inclusive lançamentos sem conta. */
export function useStatement(accounts: Account[], transactions: Transaction[], categories: Category[],
  scope: string | null, setScope: (value: string | null) => void, loading: boolean, failed: boolean) {
  const t = useAccountsText();
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  const [list, setList] = useQuietHistoryState('accounts.list', empty);
  const [statement, setStatement] = useQuietHistoryState('accounts.statement', empty);
  const detail = scope !== null;
  const f = detail ? statement : list;
  const set = detail ? setStatement : setList;
  const [draft, setDraft] = useState({ ...empty, account: '' });
  const [invalid, setInvalid] = useState(false);
  const accountType = (type: string) => ACCOUNT_TYPE_KEYS.some(k => k === type) ? t(`accountTypes.${type}`) : text(type);
  const visible = accounts.filter(a => (!list.status || (a.isActive ? 'active' : 'inactive') === list.status)
    && (!list.type || a.type === list.type) && match(list.search, a.name, accountType(a.type)));
  if (list.sort === 'name') visible.sort((a, b) => a.name.localeCompare(b.name, locale));
  if (list.sort === 'amount') visible.sort((a, b) => b.balance - a.balance);
  const rows = transactions.filter(tx => {
    const day = statementDay(tx);
    const category = tx.category?.id ?? tx.categoryId ?? noCategory;
    return (!statement.type || tx.type === statement.type) && (!statement.category || category === statement.category)
      && (!statement.from || day >= statement.from) && (!statement.to || day <= statement.to)
      && match(statement.search, tx.description, tx.notes, tx.category?.name, tx.account?.name, txLabel(t, tx.type));
  });
  if (statement.sort === 'name') rows.sort((a, b) => a.description.localeCompare(b.description, locale));
  if (statement.sort === 'amount') rows.sort((a, b) => b.amount - a.amount);
  const types = detail ? ['INCOME', 'EXPENSE', 'TRANSFER'].map(value => ({ value, label: txLabel(t, value) }))
    : ACCOUNT_TYPE_KEYS.map(value => ({ value, label: accountType(value) }));
  const sorts = ['name', 'amount'].map(value => ({ value, label: t(`statement.${value}`) }));
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  for (const tx of transactions) if (tx.category && !categoryNames.has(tx.category.id)) categoryNames.set(tx.category.id, tx.category.name);
  const categoryOptions = [{ value: noCategory, label: t('statement.none') },
    ...Array.from(categoryNames, ([value, name]) => ({ value, label: text(name) }))];
  const accountOptions = accounts.map(a => ({ value: a.id, label: text(a.name) }));
  const chips: QuietFilterChip[] = [];
  const add = (key: 'type' | 'sort' | 'category' | 'from' | 'to', label: string, value?: string) => {
    if (f[key]) chips.push({ key, label: `${label}: ${value ?? t('statement.unavailable')}`, onRemove: () => set({ ...f, [key]: '' }) });
  };
  if (scope) chips.push({ key: 'account', label: `${t('statement.account')}: ${text(accounts.find(a => a.id === scope)?.name ?? t('statement.unavailable'))}`,
    onRemove: () => setScope('') });
  add('category', t('transactionFields.categoryLabel'), categoryOptions.find(c => c.value === f.category)?.label);
  add('type', t('transactionFields.typeLabel'), types.find(c => c.value === f.type)?.label);
  add('sort', t('statement.sort'), sorts.find(s => s.value === f.sort)?.label);
  if (f.from) add('from', t('statement.from'), formatPurchaseDate(f.from, 'date', locale));
  if (f.to) add('to', t('statement.to'), formatPurchaseDate(f.to, 'date', locale));
  function select(key: 'account' | 'category' | 'type' | 'sort', label: string, options: { value: string; label: string }[]) {
    return <label className="grid min-w-0 gap-2 text-sm">{label}
      <select name={key} className="min-h-11 w-full rounded-lg border px-2" value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}>
        <option value="">{t(key === 'sort' ? 'statement.default' : 'statement.all')}</option>
        {draft[key] && !options.some(item => item.value === draft[key]) && <option value={draft[key]} disabled>{t('statement.unavailable')}</option>}
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>;
  }
  const filters = <QuietFilters label={t(detail ? 'statement.search' : 'statement.searchAccounts')}
    search={showValues ? f.search : privateSearch(f.search)}
    onSearchChange={search => set({ ...f, search: showValues ? search : editPrivateSearch(f.search, search) })}
    tabs={[{ value: '', label: t('statement.all') }, ...(detail ? types : ['active', 'inactive'].map(value => ({ value, label: t(`statement.${value}`) })))]}
    tab={detail ? f.type : f.status} onTabChange={value => set({ ...f, [detail ? 'type' : 'status']: value })}
    chips={chips} count={!detail ? visible.length : loading ? null : failed ? undefined : rows.length} total={detail ? transactions.length : accounts.length}
    onClear={() => { set(empty); if (detail) setScope(''); }}
    onPanelOpen={() => { setDraft({ ...f, account: scope ?? '' }); setInvalid(false); }}
    onApply={() => {
      if (draft.from && draft.to && draft.from > draft.to) { setInvalid(true); return false; }
      const { account, ...fields } = draft;
      set(fields);
      if (detail) setScope(account);
    }}
    panel={<>
      {detail && <>
        <div className="quiet-actions col-span-full">
          {[0, 1, 2].map(n => <Button key={n} type="button" variant="secondary" onClick={() => {
            const now = new Date();
            const start = subMonths(now, n);
            setDraft({ ...draft, from: format(startOfMonth(start), 'yyyy-MM-dd'), to: format(endOfMonth(n === 1 ? start : now), 'yyyy-MM-dd') });
            setInvalid(false);
          }}>{t(`statement.period${n}`)}</Button>)}
        </div>
        {(['from', 'to'] as const).map(key => <label key={key} className="grid gap-2 text-sm">{t(`statement.${key}`)}
          <Input type="date" name={key} value={draft[key]} aria-invalid={invalid} aria-describedby={invalid ? 'statement-date-error' : undefined}
            onChange={e => { setInvalid(false); setDraft({ ...draft, [key]: e.target.value }); }} />
        </label>)}
        {invalid && <p id="statement-date-error" role="alert" className="col-span-full text-sm text-destructive">{t('statement.range')}</p>}
        {select('category', t('transactionFields.categoryLabel'), categoryOptions)}
        {select('account', t('statement.account'), accountOptions)}
      </>}
      {select('type', t('transactionFields.typeLabel'), types)}
      {select('sort', t('statement.sort'), sorts)}
    </>} />;
  return { filters, visible, rows, accountType, text,
    resetStatement(category = '') { setStatement({ ...empty, category }); } };
}
