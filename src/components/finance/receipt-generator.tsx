'use client';

import React, { useState, useCallback, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { FileText, Printer, Download, Copy, Check, AlertCircle } from 'lucide-react';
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
import { toast } from 'sonner';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import {
  buildReceiptFields,
  buildReceiptPlainText,
  buildReceiptPrintHtml,
  resolveReceiptFieldLabels,
  type BuildReceiptPrintOptions,
  type ReceiptData,
  type ReceiptPrintTexts,
} from './receipt-fields';
import { ReceiptPreview } from './receipt-preview';

export { buildReceiptPrintHtml, type BuildReceiptPrintOptions, type ReceiptPrintTexts };

const focusClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ds-focus)] motion-reduce:transition-none';

// --- Main Component ---
export function ReceiptGenerator({ showValues = true, target, onResolved, refreshCounter = 0 }: {
  showValues?: boolean; target?: QuietTarget; onResolved?: () => void; refreshCounter?: number;
} = {}) {
  const locale = useSafeLocale();
  const translator = useSafeTranslations('receipts');
  const t = React.useMemo(() => createFallbackTranslator(translator, PT_OPERATIONS_MESSAGES.receipts), [translator]);
  const [receiptType, setReceiptType] = useState<string>(target?.receiptType ?? 'transaction');
  const [receiptId, setReceiptId] = useState(target?.id ?? '');
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const receiptRef = useRef<HTMLDivElement>(null);
  const current = useRef<AbortController | null>(null);
  const auto = useRef<'open' | 'refresh' | null>(target?.id?.trim() && target.receiptType ? 'open' : null);
  const opening = useRef({ locale, refreshCounter });
  const focusOrigin = useRef<Element | null>(null);
  const resolved = useRef(onResolved);
  const output = useRef(0);
  const invalidate = useCallback(() => {
    current.current?.abort();
    focusOrigin.current = null;
    output.current++;
  }, []);
  const reset = () => {
    invalidate();
    auto.current = null;
    setReceiptData(null);
    setIsLoading(false);
    setCopied(false);
    setError(null);
    resolved.current?.();
  };

  const generateReceipt = useCallback(async (reason: 'open' | 'manual' | 'refresh') => {
    if (!showValues || !useAppStore.getState().showValues) return;
    if (!receiptId.trim()) {
      setError(t('errors.idRequired'));
      return;
    }

    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    focusOrigin.current = reason !== 'refresh' && typeof document !== 'undefined' ? document.activeElement : null;
    if (reason === 'manual') auto.current = 'refresh';
    output.current++;
    setIsLoading(true);
    setError(null);
    setReceiptData(null);
    setCopied(false);

    try {
      const id = receiptId.trim();
      const params = new URLSearchParams({ type: receiptType, id });
      const res = await fetch(`/api/receipt?${params}`, { signal: request.signal });
      if (request.signal.aborted) return;
      if (res.status === 404) {
        setError(t('errors.notFound'));
        resolved.current?.();
        return;
      }
      if (!res.ok) throw new Error();
      const data: ReceiptData = await res.json();
      if (request.signal.aborted) return;
      if (data.receiptType !== receiptType || data.data?.id !== id) throw new Error();
      setReceiptData(data);
      resolved.current?.();
    } catch {
      if (!request.signal.aborted) setError(t('errors.generateFailed'));
    } finally {
      if (!request.signal.aborted) {
        auto.current = 'refresh';
        setIsLoading(false);
      }
    }
  }, [receiptType, receiptId, showValues, t]);

  useEffect(() => {
    if (auto.current && showValues) {
      const sameOpening = opening.current.locale === locale && opening.current.refreshCounter === refreshCounter;
      void generateReceipt(sameOpening ? auto.current : 'refresh');
    }
    return invalidate;
  }, [generateReceipt, showValues, refreshCounter, locale, invalidate]);

  useEffect(() => {
    const origin = focusOrigin.current;
    if (!showValues || !receiptData || !origin) return;
    focusOrigin.current = null;
    // A resposta não deve interromper quem já passou a outro controle.
    if (document.activeElement === origin || document.activeElement === document.body) receiptRef.current?.focus();
  }, [showValues, receiptData]);

  const handlePrint = useCallback(() => {
    if (!receiptData || !showValues || !useAppStore.getState().showValues) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error(t('errors.printBlocked'));
      return;
    }
    const labels = resolveReceiptFieldLabels(t);
    printWindow.document.write(buildReceiptPrintHtml(receiptData, {
      locale,
      labels,
      unavailableAmount: t('document.unavailableAmount'),
      texts: {
        brandName: t('document.brandName'),
        brandSubtitle: t('document.brandSubtitle'),
        printWindowTitle: t('document.printWindowTitle'),
        receiptHeading: t('document.receiptHeading'),
        itemsHeading: (count) => t('document.itemsHeading', { count }),
        notes: t('document.notes'),
        totalUpper: t('document.totalUpper'),
        thankYou: t('document.thankYou'),
        autoGeneratedPrint: t('document.autoGeneratedPrint'),
      },
    }));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 500);
  }, [receiptData, locale, showValues, t]);

  const handleDownload = useCallback(() => {
    if (!receiptData || !showValues || !useAppStore.getState().showValues) return;
    const text = buildReceiptPlainText(receiptData, locale, t);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t('document.filePrefix')}-${receiptData.receiptNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(t('toasts.downloaded'));
  }, [receiptData, locale, showValues, t]);

  const handleCopy = useCallback(async () => {
    if (!receiptData || !showValues || !useAppStore.getState().showValues) return;
    const version = ++output.current;
    const text = buildReceiptPlainText(receiptData, locale, t);
    try {
      await navigator.clipboard.writeText(text);
      if (version !== output.current) return;
      setCopied(true);
      toast.success(t('toasts.copied'));
      setTimeout(() => { if (version === output.current) setCopied(false); }, 2000);
    } catch {
      if (version !== output.current) return;
      setCopied(false);
      toast.error(t('errors.copyFailed'));
    }
  }, [receiptData, locale, showValues, t]);

  return (
    <ReceiptWorkspace
      receiptType={receiptType}
      setReceiptType={type => { reset(); setReceiptType(type); setReceiptId(''); }}
      receiptId={receiptId}
      setReceiptId={id => { reset(); setReceiptId(id); }}
      refreshCounter={refreshCounter}
      receiptData={receiptData}
      isLoading={isLoading}
      error={error}
      copied={copied}
      showValues={showValues}
      receiptRef={receiptRef}
      generateReceipt={() => generateReceipt('manual')}
      handlePrint={handlePrint}
      handleDownload={handleDownload}
      handleCopy={handleCopy}
    />
  );
}

interface ReceiptRecordOption {
  id: string;
  label: string;
}

interface FetchedReceiptRecord {
  id: string;
  labelBase: string;
  amount: number | null;
}

interface ReceiptWorkspaceProps {
  refreshCounter?: number;
  receiptType: string;
  setReceiptType: (type: string) => void;
  receiptId: string;
  setReceiptId: (id: string) => void;
  receiptData: ReceiptData | null;
  isLoading: boolean;
  error: string | null;
  copied: boolean;
  showValues?: boolean;
  records?: ReceiptRecordOption[];
  receiptRef?: React.Ref<HTMLDivElement>;
  generateReceipt: () => void;
  handlePrint: () => void;
  handleDownload: () => void;
  handleCopy: () => void;
}

export function ReceiptWorkspace({
  receiptType, setReceiptType, receiptId, setReceiptId, receiptData, isLoading, error, copied,
  showValues = true, records, receiptRef, generateReceipt, handlePrint, handleDownload, handleCopy, refreshCounter,
}: ReceiptWorkspaceProps) {
  const id = useId();
  const locale = useSafeLocale();
  const t = createFallbackTranslator(useSafeTranslations('receipts'), PT_OPERATIONS_MESSAGES.receipts);
  const tShared = useSafeTranslations('shared');
  const maskedValue = tShared.has('maskedValue') ? tShared('maskedValue') : 'R$ ••••••';
  const [list, setList] = useState<{ source: string; key: string; rows: FetchedReceiptRecord[] | null } | null>(null);
  const [picker, setPicker] = useState<{ source: string; focused?: string; order: Map<string, number> } | null>(null);
  const pickerContent = useRef<HTMLDivElement>(null);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [retry, setRetry] = useState(0);
  const key = `${receiptType}:${locale}:${retry}:${refreshCounter}`;
  const listStatus = list?.key !== key ? 'loading' : list.rows ? 'ready' : 'error';
  // A geração identifica a consulta, não a coleção: conservar os nós por ID
  // durante a releitura, mas descartar a coleção ao mudar de origem ou ocultar.
  const sameSource = list !== null && list.source === receiptType && records === undefined && showValues;
  if (list && !sameSource) setList(null);
  const fetchedRecords = sameSource && list.rows ? list.rows : [];
  useEffect(() => {
    if (records !== undefined || !showValues) return;
    let active = true;
    const endpoint = receiptType === 'purchase' ? '/api/purchases' : '/api/transactions';
    void fetch(endpoint)
      .then((res) => { if (!res.ok) throw new Error(); return res.json(); })
      .then((rows: Array<Record<string, unknown>>) => {
        if (!active) return;
        if (!Array.isArray(rows)) throw new Error();
        const mapped = rows.slice(0, 20).flatMap((row) => {
          const itemId = typeof row.id === 'string' ? row.id : '';
          if (!itemId) return [];
          const labelBase = receiptType === 'purchase'
            ? (typeof row.merchant === 'string' ? row.merchant : itemId)
            : (typeof row.description === 'string' ? row.description : itemId);
          const rawAmount = receiptType === 'purchase' ? row.totalAmount : row.amount;
          return [{ id: itemId, labelBase, amount: typeof rawAmount === 'number' ? rawAmount : null }];
        });
        setList({ source: receiptType, key, rows: mapped });
      })
      .catch(() => {
        if (active) setList({ source: receiptType, key, rows: null });
      });
    return () => { active = false; };
  }, [key, receiptType, records, showValues]);

  const availableRecords: ReceiptRecordOption[] = records !== undefined
    ? records
    : fetchedRecords.map((rec) => ({
        id: rec.id,
        label: rec.amount !== null
          ? `${rec.labelBase} · ${currencyFmt(rec.amount, locale)}`
          : rec.labelBase,
      }));
  // Se o item em foco sumir, fechar o portal: o Radix devolve o foco ao
  // acionador ainda montado. Nunca transferir a seleção para outra posição.
  const pickerOpen = showValues && picker !== null && picker.source === receiptType &&
    (!picker.focused || availableRecords.some(record => record.id === picker.focused));
  if (picker && !pickerOpen) setPicker(null);
  // Ao remover ou remontar a seleção, o Radix volta a focar a seleção ou o
  // listbox. Capturar o item destacado por ID antes desse efeito e restaurá-lo
  // após a reconciliação, sem tocar em outro controle nem em um portal fechado.
  useLayoutEffect(() => {
    const content = pickerContent.current;
    if (!pickerOpen || !content) return;
    const option = content.querySelector<HTMLElement>('[data-receipt-focus]');
    if (!option) return;
    const frame = requestAnimationFrame(() => {
      if (!option.isConnected || pickerContent.current !== content) return;
      const { activeElement, body } = content.ownerDocument;
      // O FocusScope externo também pode receber o foco ao sair o nó renomeado.
      if (activeElement === content || activeElement === body || activeElement === pickerTrigger.current?.closest('[role="dialog"]') ||
        (activeElement && activeElement !== option && content.contains(activeElement) && activeElement.matches('[role=option][data-state=checked]'))) {
        // Ao remontar a seleção, o Radix também rola a lista até ela.
        option.scrollIntoView({ block: 'nearest' });
        option.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pickerOpen, list, records, locale]);
  if (!showValues) return <p>{maskedValue}</p>;

  // Não mover o nó em foco se a mesma coleção voltar em outra ordem.
  const order = picker?.order;
  const orderedRecords = order ? [...availableRecords].sort((a, b) =>
    (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size)) : availableRecords;
  const previewFields = receiptData
    ? buildReceiptFields(receiptData, {
        locale,
        labels: resolveReceiptFieldLabels(t),
        unavailableAmount: t('document.unavailableAmount'),
      })
    : null;
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 space-y-4" data-testid="quiet-receipts">
      <header>
        <h3 id={`${id}-heading`} className="text-lg font-semibold tracking-tight">{t('title')}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
      </header>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-labelledby={`${id}-source`} className="min-w-0 rounded-lg border border-border bg-card p-4 [&_div]:min-w-0">
          <h4 id={`${id}-source`} className="text-sm font-semibold">{t('sourceTitle')}</h4>
          <div className="mt-4 grid gap-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-receipt-type`}>{t('typeLabel')}</Label>
              <Select value={receiptType} onValueChange={setReceiptType}>
                <SelectTrigger id={`${id}-receipt-type`} className={`w-full ${focusClass}`}>
                  <SelectValue placeholder={t('typePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="transaction">{t('types.transaction')}</SelectItem>
                  <SelectItem value="purchase">{t('types.purchase')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-receipt-picker`}>{t('recentLabel')}</Label>
              <Select
                open={pickerOpen}
                onOpenChange={open => setPicker(open ? {
                  source: receiptType, order: new Map(availableRecords.map((record, index) => [record.id, index])),
                } : null)}
                value={availableRecords.some((r) => r.id === receiptId) ? receiptId : ''}
                onValueChange={value => { if (availableRecords.some(record => record.id === value)) setReceiptId(value); }}
              >
                <SelectTrigger ref={pickerTrigger} id={`${id}-receipt-picker`} aria-busy={!records && listStatus === 'loading'} className={`w-full ${focusClass}`}>
                  <SelectValue placeholder={t('recentPlaceholder')} />
                </SelectTrigger>
                <SelectContent ref={pickerContent}>
                  {availableRecords.length === 0 ? (
                    <SelectItem value="__empty__" disabled>{!records && listStatus !== 'ready'
                      ? t(listStatus === 'loading' ? 'loadingRecent' : 'errors.recent') : t('noRecords')}</SelectItem>
                  ) : (
                    // O Radix 2.2.6 inicializa textValue apenas na montagem.
                    orderedRecords.map((rec) => (
                      <SelectItem key={JSON.stringify([rec.id, rec.label])} value={rec.id} textValue={rec.label}
                        data-receipt-focus={picker?.focused === rec.id ? '' : undefined}
                        onFocus={() => setPicker(current => current && { ...current, focused: rec.id })}>{rec.label}</SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              {!records && listStatus === 'error' && <div role="alert" className="text-sm">{t('errors.recent')}
                <Button variant="link" onClick={() => setRetry(n => n + 1)}>{t('retry')}</Button></div>}
              {!records && listStatus === 'loading' && <p role="status" className="text-xs">{t('loadingRecent')}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-receipt-id`}>{t('idLabel')}</Label>
              <Input
                id={`${id}-receipt-id`}
                type="text"
                value={receiptId}
                onChange={(event) => setReceiptId(event.target.value)}
                placeholder={t('idPlaceholder')}
                className={focusClass}
                onKeyDown={(event) => { if (event.key === 'Enter') generateReceipt(); }}
              />
            </div>
            <Button onClick={generateReceipt} disabled={isLoading || !receiptId.trim()} className={`justify-self-start ${focusClass}`}>
              <FileText aria-hidden="true" /> {t('generate')}
            </Button>
          </div>
        </section>

        <section aria-labelledby={`${id}-preview`} className="min-w-0 rounded-xl border border-border bg-card">
          <header className="border-b border-border px-4 py-3">
            <h4 id={`${id}-preview`} className="text-sm font-semibold">{t('previewTitle')}</h4>
          </header>
          <div className="min-w-0 space-y-4 p-4">
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]">
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
                <p>{error}</p>
              </div>
            )}
            {isLoading ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">{t('loading')}</p>
            ) : previewFields ? (
              <>
                <div ref={receiptRef} tabIndex={-1} aria-label={t('previewTitle')} role="region" className="min-w-0 rounded-lg border border-border bg-background p-3 sm:p-4">
                  <ReceiptPreview fields={previewFields} showValues={showValues} />
                </div>
                <p className="text-xs text-muted-foreground">{t('outputNotice')}</p>
                <div role="group" aria-label={t('actionsAria')} className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={handlePrint} className={focusClass}>
                    <Printer aria-hidden="true" /> {t('print')}
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleDownload} className={focusClass}>
                    <Download aria-hidden="true" /> {t('downloadTxt')}
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleCopy} className={focusClass}>
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    {copied ? t('copied') : t('copy')}
                  </Button>
                </div>
              </>
            ) : !error && (
              <p className="py-4 text-sm text-muted-foreground">{t('emptyPreview')}</p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
