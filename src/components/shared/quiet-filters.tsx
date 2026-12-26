'use client';

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { FinanceFormDialogShell } from './finance-dialog-shell';

const narrowToolbar = '(max-width: 540px)';
const isNarrow = () => typeof window !== 'undefined' && window.matchMedia(narrowToolbar).matches;
function observeToolbar(notify: () => void) {
  const media = window.matchMedia(narrowToolbar);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

export interface QuietFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface QuietFiltersProps {
  label: string;
  placeholder?: string;
  search: string;
  onSearchChange: (value: string) => void;
  tabs?: readonly { value: string; label: string }[];
  /** A aba sem recorte usa o valor vazio. */
  tab?: string;
  onTabChange?: (value: string) => void;
  chips?: readonly QuietFilterChip[];
  onClear: () => void;
  /** Omitir ambos se não houver leitura válida; null durante a atualização. */
  count?: number | null;
  total?: number;
  /** Campos do rascunho controlado pelo domínio; false em onApply mantém o erro no diálogo. */
  panel?: ReactNode;
  onPanelOpen?: () => void;
  onApply?: () => boolean | void;
}

export function QuietFilters({
  label, placeholder, search, onSearchChange, tabs, tab = '', onTabChange, chips = [],
  onClear, count, total, panel, onPanelOpen, onApply,
}: QuietFiltersProps) {
  const t = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const compact = useSyncExternalStore(observeToolbar, isNarrow, () => false);
  const [open, setOpen] = useState(false);
  const formId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restore = () => (trigger.current ?? input.current)?.focus();
  const active = Boolean(search || tab || chips.length);
  const clear = () => {
    onClear();
    if (open) setOpen(false);
    else restore();
  };
  return (
    <div className="quiet-filters" role="search" aria-label={label}>
      <div className="quiet-toolbar">
        <div className="quiet-search">
          <Search size={18} aria-hidden="true" />
          <Input ref={input} type="search" aria-label={label} placeholder={compact ? t('filters.search') : placeholder ?? label}
            value={search} onChange={event => onSearchChange(event.currentTarget.value)} />
        </div>
        {panel && <Button type="button" ref={trigger} variant="secondary" aria-haspopup="dialog"
          aria-expanded={open} onClick={() => { onPanelOpen?.(); setOpen(true); }}>
          <SlidersHorizontal aria-hidden="true" />
          {t('filters.title')}{chips.length > 0 && ` (${numberFmt(chips.length, locale)})`}
        </Button>}
        {tabs && onTabChange && <div role="group" aria-label={t('filters.title')} className="quiet-tabs">
          {tabs.map(({ value, label: title }) => (
            <Button key={value} type="button" variant="ghost" aria-pressed={tab === value}
              onClick={() => onTabChange(value)}>{title}</Button>
          ))}
        </div>}
      </div>
      {active && <div className="quiet-actions">
        {chips.map(chip => (
          <Button key={chip.key} type="button" variant="ghost" className="quiet-chip"
            aria-label={t('filters.remove', { label: chip.label })} onClick={() => { chip.onRemove(); restore(); }}>
            {chip.label}<X aria-hidden="true" />
          </Button>
        ))}
        <Button type="button" variant="link" onClick={clear}>{t('filters.clear')}</Button>
      </div>}
      {count !== undefined && <p role="status" className="text-xs text-muted-foreground">
        {count === null ? t('queryPanel.loading') : total === undefined ? numberFmt(count, locale)
          : t('filters.count', { count: numberFmt(count, locale), total: numberFmt(total, locale) })}
      </p>}
      {panel && <FinanceFormDialogShell
        open={open} onOpenChange={setOpen} onCloseAutoFocus={event => { event.preventDefault(); restore(); }}
        title={t('filters.title')} description={label} closeLabel={t('filters.close')}
        footer={<>
          <Button type="button" variant="link" onClick={clear}>{t('filters.clear')}</Button>
          <Button type="submit" form={formId}><Check aria-hidden="true" />{t('filters.apply')}</Button>
        </>}
      >
        <form className="quiet-filter-fields" id={formId} onSubmit={event => {
          event.preventDefault();
          if (onApply?.() !== false) setOpen(false);
        }}>{panel}</form>
      </FinanceFormDialogShell>}
    </div>
  );
}
