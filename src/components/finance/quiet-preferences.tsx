'use client';

import { Eye, EyeOff, Moon, Rows3, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { LanguageSwitcher } from './language-switcher';

interface QuietPreferencesProps {
  open: boolean;
  dark: boolean;
  onTheme: (theme: 'dark' | 'light') => void;
  onClose: () => void;
  onRestoreFocus: () => void;
}

export function QuietPreferences({ open, dark, onTheme, onClose, onRestoreFocus }: QuietPreferencesProps) {
  const t = useSafeTranslations('shell.preferences');
  const nav = useSafeTranslations('shell.navigation');
  const header = useSafeTranslations('shell.header');
  const compact = useAppStore(state => state.compact);
  const setCompact = useAppStore(state => state.setCompact);
  const show = useAppStore(state => state.showValues);
  const toggle = useAppStore(state => state.toggleShowValues);
  const row = 'flex flex-wrap items-center justify-between gap-2 text-sm font-medium';
  return (
    <FinanceFormDialogShell open={open} onOpenChange={next => { if (!next) onClose(); }}
      onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }}
      title={nav('preferences')} description={t('description')} closeLabel={t('close')}
      bodyClassName="grid gap-5" footer={<Button onClick={onClose}>{t('done')}</Button>}>
      <div className="grid gap-2 text-sm font-medium">{nav('languageSection')}<LanguageSwitcher variant="full" /></div>
      <div className={row}>{t('theme')}
        <div className="quiet-tabs">
          <Button variant="ghost" aria-pressed={dark} onClick={() => onTheme('dark')}><Moon aria-hidden="true" />{t('dark')}</Button>
          <Button variant="ghost" aria-pressed={!dark} onClick={() => onTheme('light')}><Sun aria-hidden="true" />{t('light')}</Button>
        </div>
      </div>
      <div className={row}>{t('density')}
        <Button variant="secondary" aria-pressed={compact} onClick={() => setCompact(!compact)}>
          <Rows3 aria-hidden="true" />{compact ? t('compact') : t('comfortable')}
        </Button>
      </div>
      <div className={row}>{t('privacy')}
        <Button variant="secondary" onClick={toggle}>
          {show ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{show ? header('hideValues') : header('showValues')}
        </Button>
      </div>
    </FinanceFormDialogShell>
  );
}
