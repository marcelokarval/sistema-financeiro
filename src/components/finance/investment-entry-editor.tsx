'use client';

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
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { parseQuietAmount } from '@/lib/quiet-format';
import { INVESTMENT_TX_TYPE_KEYS } from './portfolio-i18n';

export interface InvestmentEntryDraft {
  type: string;
  amount: string;
  quantity: string;
  unitPrice: string;
  date: string;
  description: string;
  notes: string;
}

type Position = { currentBalance: number; investedAmount: number };
type Movement = { type: string; amount: number };

// Mesmo delta de /api/investments/transactions. O PUT desfaz o delta anterior primeiro.
export function afterMovement(position: Position, next?: Movement, previous?: Movement): Position {
  let { currentBalance, investedAmount } = position;
  function apply(entry: Movement, sign: number) {
    const amount = sign * entry.amount;
    switch (entry.type) {
      case 'APORTE': case 'REINVESTIMENTO':
        investedAmount += amount;
        currentBalance += amount;
        break;
      case 'DIVIDENDO': case 'BONUS': currentBalance += amount; break;
      case 'VENDA': case 'TAXA': currentBalance -= amount; break;
    }
  }
  if (previous) apply(previous, -1);
  if (next) apply(next, 1);
  return { currentBalance, investedAmount };
}

export function PositionPreview({ position }: { position: Position }) {
  const t = useSafeTranslations('investments');
  return <span className="block rounded-lg bg-muted p-3 text-sm text-foreground" aria-live="polite">
    <strong>{t('entryEditor.preview')}</strong>
    <span className="mt-2 flex flex-wrap justify-between gap-1">{t('summary.currentValue')} <QuietAmount value={position.currentBalance} /></span>
    <span className="mt-1 flex flex-wrap justify-between gap-1">{t('summary.totalInvested')} <QuietAmount value={position.investedAmount} /></span>
    <span className="mt-2 block text-xs text-muted-foreground">{t('entryEditor.noAccount')}</span>
  </span>;
}

interface InvestmentEntryEditorProps {
  mode: 'create' | 'edit';
  open: boolean;
  saving: boolean;
  blocked?: boolean;
  rejected?: boolean;
  feedback?: React.ReactNode;
  position?: Position;
  previous?: Movement;
  effectiveAmount?: number | null;
  investmentName: string;
  form: InvestmentEntryDraft;
  onFieldChange: (field: keyof InvestmentEntryDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSave: () => Promise<void>;
}

/** Modal editor for creating or editing a single investment transaction. */
export function InvestmentEntryEditor({
  mode,
  open,
  saving,
  blocked = false, rejected, feedback, position, previous, effectiveAmount,
  investmentName,
  form,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onSave,
}: InvestmentEntryEditorProps) {
  const t = useSafeTranslations('investments');
  const locale = useSafeLocale();
  const amount = effectiveAmount === undefined ? parseQuietAmount(form.amount, locale) : effectiveAmount;
  const isEditing = mode === 'edit';

  return (
    <FinanceFormDialogShell
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('entryEditor.closeLabel')}
      contentClassName="motion-reduce:animate-none"
      pending={saving}
      rejected={rejected}
      title={isEditing ? t('entryEditor.editTitle') : t('entryEditor.createTitle')}
      description={
        isEditing
          ? t('entryEditor.editDescription', { name: investmentName })
          : t('entryEditor.createDescription', { name: investmentName })
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('entryEditor.cancel')}
          </Button>
          <Button disabled={saving || blocked} onClick={onSave}>
            {saving ? t('entryEditor.saving') : isEditing ? t('entryEditor.save') : t('entryEditor.register')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="investment-tx-type">{t('entryEditor.typeLabel')}</Label>
          <Select value={form.type} onValueChange={(v) => onFieldChange('type', v)}>
            <SelectTrigger id="investment-tx-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INVESTMENT_TX_TYPE_KEYS.map((key) => (
                <SelectItem key={key} value={key}>{t(`transactionTypes.${key}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="investment-tx-amount">{t('entryEditor.amountLabel')}</Label>
            <Input
              id="investment-tx-amount"
              inputMode="decimal"
              value={form.amount}
              onChange={(e) => onFieldChange('amount', e.target.value)}
              placeholder={t('entryEditor.amountPlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="investment-tx-date">{t('entryEditor.dateLabel')}</Label>
            <Input
              id="investment-tx-date"
              type="date"
              value={form.date}
              onChange={(e) => onFieldChange('date', e.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="investment-tx-quantity">{t('entryEditor.quantityLabel')}</Label>
            <Input
              id="investment-tx-quantity"
              inputMode="decimal"
              value={form.quantity}
              onChange={(e) => onFieldChange('quantity', e.target.value)}
              placeholder={t('entryEditor.optionalPlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="investment-tx-unitPrice">{t('entryEditor.unitPriceLabel')}</Label>
            <Input
              id="investment-tx-unitPrice"
              inputMode="decimal"
              value={form.unitPrice}
              onChange={(e) => onFieldChange('unitPrice', e.target.value)}
              placeholder={t('entryEditor.optionalPlaceholder')}
            />
          </div>
        </div>
        {position && amount !== null && amount > 0 && <PositionPreview position={afterMovement(position, { type: form.type, amount }, previous)} />}
        <p className="text-xs text-muted-foreground">{t('summary.formula')}</p>
        <div>
          <Label htmlFor="investment-tx-description">{t('entryEditor.descriptionLabel')}</Label>
          <Input
            id="investment-tx-description"
            value={form.description}
            onChange={(e) => onFieldChange('description', e.target.value)}
            placeholder={t('entryEditor.descriptionPlaceholder')}
          />
        </div>
        <div>
          <Label htmlFor="investment-tx-notes">{t('entryEditor.notesLabel')}</Label>
          <Input
            id="investment-tx-notes"
            value={form.notes}
            onChange={(e) => onFieldChange('notes', e.target.value)}
            placeholder={t('entryEditor.notesPlaceholder')}
          />
        </div>
        {feedback}
      </div>
    </FinanceFormDialogShell>
  );
}
