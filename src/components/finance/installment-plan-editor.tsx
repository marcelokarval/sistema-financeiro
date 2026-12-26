'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, useQuietPrivacy, type QuietAction } from '@/components/shared/quiet-feedback';
import type { QuietFilterChip, QuietFiltersProps } from '@/components/shared/quiet-filters';
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { dateFmt, rateFmt } from '@/lib/helpers';
import { scheduleEnd } from '@/lib/installment-selection';
import { parseQuietAmount } from '@/lib/quiet-format';
import { locked, useDetailFeedback } from './consortium-installment-payment';

export const defaultFilters = { tab: '', search: '', sort: '', type: '' };
export type PortfolioFilters = typeof defaultFilters;

const sources = { '/api/cards': 'cards', '/api/accounts': 'accounts', '/api/categories': 'categories' } as const;
type Option = { id: string; name: string };
type Options = {
  cards: Option & { color: string };
  accounts: Option;
  categories: Option & { color: string; type: string };
};

// As traduções usam a união concreta das fontes; apenas a linha depende do endpoint genérico.
function portfolioSource(url: keyof typeof sources): keyof Options {
  return sources[url];
}

/** Cada vínculo tem sua própria leitura; repetir uma fonte não interfere nas demais nem no rascunho. */
export function usePortfolioOptions<K extends keyof typeof sources>(url: K, expensesOnly = false) {
  type Row = Options[typeof sources[K]];
  const t = useSafeTranslations('installments');
  const shared = useSafeTranslations('shared');
  const source = portfolioSource(url);
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState<Row[] | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const options = await response.json();
        if (!Array.isArray(options) || options.some(row => !row?.id || typeof row.name !== 'string')) throw new Error();
        if (!controller.signal.aborted) setRows(expensesOnly ? options.filter(row => row.type === 'EXPENSE') : options);
      } catch {
        if (!controller.signal.aborted) setRows(null);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, expensesOnly, url]);
  const notice = rows === null ? (
    <div role="alert" className="quiet-feedback text-sm text-destructive">
      {t(`quiet.sources.${source}.error`)}
      <Button type="button" variant="link" aria-label={t(`quiet.sources.${source}.retry`)}
        onClick={() => { setRows(undefined); setAttempt(n => n + 1); }}>{t('actions.retry')}</Button>
    </div>
  ) : !rows?.length ? (
    <p role="status" className="mt-1 text-xs text-muted-foreground">
      {rows === undefined ? shared('queryPanel.loading') : t(`quiet.sources.${source}.empty`)}
    </p>
  ) : null;
  return { rows: rows ?? [], notice };
}

/** A máscara é só uma projeção. Aplicar a edição no intervalo original, mesmo entre dois dígitos iguais. */
export function usePrivateQuery(value: string, change: (text: string) => void) {
  const { showValues } = useQuietPrivacy();
  const selection = useRef<{ input: HTMLInputElement; caret: number } | null>(null);
  const search = showValues ? value : value.replace(/\d/g, '•');
  useLayoutEffect(() => {
    const edit = selection.current;
    if (edit && !showValues) edit.input.setSelectionRange(edit.caret, edit.caret);
    selection.current = null;
  }, [value, showValues]);
  return {
    capture(event: React.FormEvent<HTMLElement>) {
      const input = event.target;
      if (!showValues && input instanceof HTMLInputElement && input.type === 'search') {
        selection.current = { input, caret: input.selectionStart ?? input.value.length };
      }
    },
    search,
    onSearchChange(next: string) {
      if (showValues) return change(next);
      const caret = selection.current?.caret;
      let start = 0, end = next.length;
      const offset = value.length - next.length;
      while (start < (caret ?? end) && next[start] === search[start]) start++;
      while (end > (caret ?? start) && end + offset > start && next[end - 1] === search[end + offset - 1]) end--;
      change(value.slice(0, start) + next.slice(start, end) + value.slice(end + offset));
    },
  };
}

export function usePortfolioPanel(filters: PortfolioFilters, change: (value: PortfolioFilters) => void,
  types?: InstallmentPlanEditorProps['planTypes']): Pick<QuietFiltersProps, 'panel' | 'onApply' | 'onPanelOpen' | 'chips'> {
  const t = useSafeTranslations('installments');
  const [draft, setDraft] = useState(filters);
  const sorts: Record<string, string> = { '': t('quiet.nextDue'), name: t('quiet.name'), amount: t('quiet.largest') };
  const chips: QuietFilterChip[] = [];
  if (filters.sort) chips.push({ key: 'sort', label: sorts[filters.sort], onRemove: () => change({ ...filters, sort: '' }) });
  if (types && filters.type) chips.push({ key: 'type', label: types[filters.type].label, onRemove: () => change({ ...filters, type: '' }) });
  return { chips, onPanelOpen: () => setDraft(filters), onApply: () => change(draft), panel: <>
    {types && <label className="grid gap-2 text-sm">{t('editor.typeLabel')}
      <select className="rounded-md border bg-background px-2" value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value })}>
        <option value="">{t('filters.ALL')}</option>
        {Object.entries(types).map(([key, type]) => <option key={key} value={key}>{type.label}</option>)}
      </select></label>}
    <label className="grid gap-2 text-sm">{t('quiet.order')}
      <select className="rounded-md border bg-background px-2" value={draft.sort} onChange={event => setDraft({ ...draft, sort: event.target.value })}>
        {Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
  </> };
}

export function SchedulePreview({ totalAmount, installmentCount, monthly, startDate, interestRate, consortium, inputLocale }: {
  totalAmount: string; installmentCount: string; monthly: string; startDate: string; interestRate?: string;
  consortium?: boolean; inputLocale?: string;
}) {
  const t = useSafeTranslations('installments');
  const group = useSafeTranslations('consortiums');
  const locale = useSafeLocale();
  const count = Number(installmentCount);
  const principal = parseQuietAmount(totalAmount, inputLocale ?? locale);
  const amount = parseQuietAmount(monthly, inputLocale ?? locale);
  const rate = interestRate ? parseQuietAmount(interestRate, inputLocale ?? locale) : 0;
  const end = scheduleEnd(startDate, count, consortium);
  const scheduledCents = Math.round((amount ?? 0) * 100) * count;
  return <div aria-live="polite" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
    {principal && amount && end ? <>
      <p>{consortium ? group('quiet.value') : t('quiet.principal')}: <QuietAmount value={principal} /></p>
      <p>{t('quiet.total')}: {count} × <QuietAmount value={amount} /> = <QuietAmount value={scheduledCents / 100} /></p>
      <p>{t('quiet.difference')}: <QuietAmount value={(scheduledCents - Math.round(principal * 100)) / 100} /></p>
      <p>{consortium ? group('quiet.estimatedRange') : t('quiet.range')}: {dateFmt(startDate, locale)} → {dateFmt(end, locale)}</p>
      {!consortium && rate !== null && <p>{t('quiet.rate')}: {rateFmt(rate, locale)}%</p>}
    </> : null}
    <p>{consortium ? group('quiet.schedule') : t('quiet.schedule')}</p>
  </div>;
}

export interface InstallmentPlanDraft {
  description: string;
  totalAmount: string;
  installmentCount: string;
  monthlyValue: string;
  interestRate: string;
  type: string;
  startDate: string;
  cardId: string;
  categoryId: string;
}

export interface InstallmentPlanEditorProps {
  editing?: boolean;
  refreshing?: boolean;
  retryDetail?: () => void;
  inputLocale?: string;
  action?: QuietAction;
  open: boolean;
  creating: boolean;
  form: InstallmentPlanDraft;
  cards: readonly Options['cards'][];
  categories: readonly Options['categories'][];
  cardNotice?: ReactNode;
  categoryNotice?: ReactNode;
  planTypes: Readonly<Record<string, { label: string; icon: ElementType }>>;
  onFieldChange: (field: keyof InstallmentPlanDraft, value: string) => void;
  onAmountChange: (amount: string) => void;
  onCountChange: (count: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSubmit: () => Promise<void> | void;
}

/** Form dialog for creating a new installment plan. */
export function InstallmentPlanEditor({
  editing, inputLocale, action, refreshing, retryDetail,
  open,
  creating,
  form,
  cards,
  categories,
  cardNotice,
  categoryNotice,
  planTypes,
  onFieldChange,
  onAmountChange,
  onCountChange,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
}: InstallmentPlanEditorProps) {
  const t = useSafeTranslations('installments');
  const tShared = useSafeTranslations('shared');
  const detailFeedback = useDetailFeedback(refreshing, retryDetail, action);

  return (
    <FinanceFormDialogShell
      open={open}
      pending={creating}
      rejected={action?.status === 'rejected'}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      contentClassName="motion-reduce:animate-none sm:max-w-lg"
      title={editing ? t('quiet.edit') : t('editor.title')}
      description={editing ? t('quiet.editHint') : t('editor.description')}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('editor.cancel')}
          </Button>
          <Button
            onClick={onSubmit}
            disabled={refreshing || creating || locked(action) || !form.description || (!editing && (!form.totalAmount || !form.installmentCount))}
          >
            {editing ? t('quiet.save') : creating ? t('editor.creating') : t('editor.create')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {detailFeedback}
        {action && !creating && <QuietFeedback {...action} />}
        <div>
          <Label htmlFor="plan-form-description">{t('editor.descriptionLabel')}</Label>
          <Input
            id="plan-form-description"
            value={form.description}
            onChange={(e) => onFieldChange('description', e.target.value)}
            placeholder={t('editor.descriptionPlaceholder')}
          />
        </div>

        {!editing && <><div>
          <Label htmlFor="plan-form-type">{t('editor.typeLabel')}</Label>
          <Select
            value={form.type}
            onValueChange={(v) => onFieldChange('type', v)}
          >
            <SelectTrigger id="plan-form-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(planTypes).map(([key, cfg]) => (
                <SelectItem key={key} value={key}>
                  <div className="flex items-center gap-2">
                    <cfg.icon className="w-4 h-4" />
                    {cfg.label}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="plan-form-totalAmount">{t('editor.totalAmountLabel')}</Label>
            <Input
              id="plan-form-totalAmount"
              inputMode="decimal"
              value={form.totalAmount}
              onChange={(e) => onAmountChange(e.target.value)}
              placeholder={t('editor.decimalPlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="plan-form-installmentCount">{t('editor.countLabel')}</Label>
            <Input
              id="plan-form-installmentCount"
              type="number"
              min="1"
              value={form.installmentCount}
              onChange={(e) => onCountChange(e.target.value)}
              placeholder={t('editor.countPlaceholder')}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="plan-form-monthlyValue">{t('editor.monthlyValueLabel')}</Label>
          <Input
            id="plan-form-monthlyValue"
            inputMode="decimal"
            value={form.monthlyValue}
            onChange={(e) => onFieldChange('monthlyValue', e.target.value)}
            placeholder={t('editor.monthlyValuePlaceholder')}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            {t('editor.monthlyValueHint')}
          </p>
        </div>

        </>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="plan-form-interestRate">{t('editor.interestRateLabel')}</Label>
            <Input
              id="plan-form-interestRate"
              inputMode="decimal"
              value={form.interestRate}
              onChange={(e) => onFieldChange('interestRate', e.target.value)}
              placeholder={t('editor.decimalPlaceholder')}
            />
          </div>
          {!editing && <div>
            <Label htmlFor="plan-form-startDate">{t('editor.startDateLabel')}</Label>
            <Input
              id="plan-form-startDate"
              type="date"
              value={form.startDate}
              onChange={(e) => onFieldChange('startDate', e.target.value)}
            />
          </div>}
        </div>

        {!editing && <><div>
          <Label htmlFor="plan-form-cardId">{t('editor.cardLabel')}</Label>
          <Select
            value={form.cardId || 'none'}
            disabled={!cards.length}
            onValueChange={(v) => onFieldChange('cardId', v === 'none' ? '' : v)}
          >
            <SelectTrigger id="plan-form-cardId">
              <SelectValue placeholder={t('editor.cardPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{tShared('noneOption')}</SelectItem>
              {cards.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: c.color }}
                    />
                    {c.name}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {cardNotice}
        </div>

        <div>
          <Label htmlFor="plan-form-categoryId">{t('editor.categoryLabel')}</Label>
          <Select
            value={form.categoryId || 'none'}
            disabled={!categories.length}
            onValueChange={(v) => onFieldChange('categoryId', v === 'none' ? '' : v)}
          >
            <SelectTrigger id="plan-form-categoryId">
              <SelectValue placeholder={t('editor.categoryPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{tShared('noneOption')}</SelectItem>
              {categories
                .filter((c) => c.type === 'EXPENSE')
                .map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </div>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {categoryNotice}
        </div>
        <SchedulePreview {...form} monthly={form.monthlyValue} inputLocale={inputLocale} />
        </>}
      </div>
    </FinanceFormDialogShell>
  );
}
