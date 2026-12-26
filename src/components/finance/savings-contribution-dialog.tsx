'use client';

import { ArrowRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, type QuietStatus } from '@/components/shared/quiet-feedback';
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { parseQuietAmount } from '@/lib/quiet-format';

export interface SavingsContributionDraft {
  amount: string;
  description: string;
}

export interface SavingsContributionTarget {
  id: string;
  name: string;
  currentAmount: number;
  accountId: string | null;
  account?: { id: string; name: string } | null;
}

export interface SavingsContributionDialogProps {
  open: boolean;
  submitting: boolean;
  status?: QuietStatus;
  invalid?: boolean;
  loading?: boolean;
  loadError?: boolean;
  retry?: () => void;
  inputLocale?: string;
  onReadback?: () => void;
  goal: SavingsContributionTarget | null;
  form: SavingsContributionDraft;
  onFieldChange: (field: keyof SavingsContributionDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSubmit: () => Promise<void> | void;
}

export function referenceName(goal: Pick<SavingsContributionTarget, 'account' | 'accountId'>,
  fallback: string, none: string) {
  return goal.account?.name ?? (goal.accountId ? fallback : none);
}

export function SavingsContributionDialog({
  open,
  submitting,
  status = 'idle', invalid, inputLocale, onReadback, loading, loadError, retry,
  goal,
  form,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
}: SavingsContributionDialogProps) {
  const t = useSafeTranslations('savings');
  const locale = useSafeLocale();
  const amount = parseQuietAmount(form.amount, inputLocale ?? locale);
  const check = status === 'uncertain' || status === 'checking';

  return (
    <FinanceFormDialogShell
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('contribution.closeLabel')}
      pending={submitting}
      rejected={status === 'rejected'}
      contentClassName="sm:max-w-md"
      title={t('contribution.title')}
      description={goal?.name ?? t('contribution.descriptionFallback')}
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            {t('contribution.cancel')}
          </Button>
          {!check && goal && <Button onClick={onSubmit} disabled={submitting || loading || loadError} className="gap-1.5">
            {submitting ? (
              t('contribution.submitting')
            ) : (
              <>
                <Plus aria-hidden="true" />
                {t('contribution.submit')}
              </>
            )}
          </Button>}
        </>
      }
    >
      <div className="space-y-4 py-2">
        {!check && loading && <p role="status">{t('loading')}</p>}
        {!check && loadError && !loading && <div role="alert" className="text-sm">
          {t('list.loadError')} <Button variant="link" onClick={retry}>{t('actions.retry')}</Button>
        </div>}
        {goal && (
          <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
            {t('contribution.linkedAccountLabel', {
              account:
                referenceName(goal, t('contribution.linkedAccountFallback'), t('contribution.accountNone')),
            })}
          </p>
        )}
        <div className="space-y-2">
          <Label htmlFor="deposit-amount">{t('contribution.amountLabel')}</Label>
          <Input
            id="deposit-amount"
            inputMode="decimal"
            disabled={check || !goal}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'deposit-error' : undefined}
            placeholder={t('contribution.amountPlaceholder')}
            value={form.amount}
            onChange={(e) => onFieldChange('amount', e.target.value)}
            autoFocus
          />
          {invalid && <p id="deposit-error" role="alert" className="text-sm text-destructive">{t('errors.depositAmountInvalid')}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="deposit-desc">{t('contribution.descriptionLabel')}</Label>
          <Input
            id="deposit-desc"
            disabled={check || !goal}
            placeholder={t('contribution.descriptionPlaceholder')}
            value={form.description}
            onChange={(e) => onFieldChange('description', e.target.value)}
          />
        </div>
        {goal && !loadError && !loading && <div className="space-y-2 border-t pt-4 text-sm">
          <p className="text-muted-foreground">{t('row.accumulated')}</p>
          <div className="flex flex-wrap items-center gap-2 font-semibold" aria-live="polite">
            <QuietAmount value={goal.currentAmount} />
            {amount != null && amount > 0 && <>
              <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="sr-only">{t('contribution.after')}</span>
              <QuietAmount value={goal.currentAmount + amount} />
            </>}
          </div>
          <p className="rounded-lg bg-secondary p-3">{t('contribution.effect')}</p>
        </div>}
        {!goal && !loading && !loadError && <p role="alert">{t('errors.unavailable')}</p>}
        {check && <QuietFeedback status={status} onReadback={onReadback} />}
      </div>
    </FinanceFormDialogShell>
  );
}
