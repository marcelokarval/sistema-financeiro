'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { enUS, es, ptBR, type Locale } from 'date-fns/locale';
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeftRight,
  ShoppingBag,
  Bell,
  BookOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { QueryPanel } from '@/components/shared/query-panel';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import type { CanonicalLocale } from '@/i18n/config';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';

const DATE_FNS_LOCALE: Record<CanonicalLocale, Locale> = {
  pt: ptBR,
  es,
  en: enUS,
};

const relativeTime = (d: string, locale: CanonicalLocale) => {
  try {
    return formatDistanceToNow(parseISO(d), { addSuffix: true, locale: DATE_FNS_LOCALE[locale] });
  } catch {
    return d;
  }
};

type NotificationKind = 'income' | 'expense' | 'purchase' | 'transfer';

interface NotificationItem {
  id: string;
  kind: NotificationKind;
  description: string;
  amount: number;
  date: string;
  createdAt?: string;
  target?: QuietTarget;
}

const kindConfig: Record<NotificationKind, { icon: typeof ArrowUpRight; textClass: string }> = {
  transfer: { icon: ArrowLeftRight, textClass: 'text-muted-foreground' },
  income: {
    icon: ArrowUpRight,
    textClass: 'text-(--ds-accent-positive)',
  },
  expense: {
    icon: ArrowDownRight,
    textClass: 'text-(--ds-accent-danger)',
  },
  purchase: {
    icon: ShoppingBag,
    textClass: 'text-muted-foreground',
  },
};

export function NotificationList({ notifications, onClose }: { notifications: NotificationItem[]; onClose?: () => void }) {
  const t = useSafeTranslations('notifications');
  const { showValues } = useQuietPrivacy();
  const navigateTo = useAppStore(state => state.navigateTo);
  const locale = useSafeLocale();

  return (
    <ul aria-label={t('listAriaLabel')} className="divide-y divide-border px-4">
      {notifications.map((notif) => {
        const config = kindConfig[notif.kind];
        const Icon = config.icon;
        return (
          <li key={notif.id}>
            <button type="button" disabled={!notif.target} onClick={() => {
              if (!notif.target) return;
              onClose?.();
              navigateTo(notif.target);
            }} className="flex min-h-11 w-full flex-wrap items-start gap-2.5 py-3 text-left wrap-anywhere enabled:hover:bg-muted">
              <Icon aria-hidden="true" className={cn('mt-0.5 size-4', config.textClass)} />
              <span className="min-w-0 flex-[1_1_8rem]">
                <span className="block text-sm font-medium">{showValues ? notif.description : maskQuietText(notif.description)}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {t(`kinds.${notif.kind}`)} · <time dateTime={notif.date}>{notif.kind === 'purchase' ? formatPurchaseDate(notif.date, 'date', locale) : relativeTime(notif.date, locale)}</time>
                </span>
              </span>
              <span className="ml-auto min-w-0 font-mono text-xs font-medium tabular-nums sm:text-sm">
                {showValues ? currencyFmt(notif.amount, locale) : '••••••'}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const READ_AT_STORAGE_KEY = 'finance-notifications-read-at';

interface NotificationPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationPanel({ isOpen, onClose }: NotificationPanelProps) {
  const t = useSafeTranslations('notifications');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [readAt, setReadAt] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const refreshVersion = useAppStore(state => state.refreshVersion);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(READ_AT_STORAGE_KEY);
      if (saved) setReadAt(saved);
    } catch {
      // Ignore storage access failures in restricted contexts.
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    setError(false);
    try {
      const [txRes, purchaseRes] = await Promise.all([
        fetch('/api/transactions', { signal }),
        fetch('/api/purchases', { signal }),
      ]);
      if (signal.aborted) return;

      if (!txRes.ok || !purchaseRes.ok) {
        setError(true);
        return;
      }

      const transactions: any[] = await txRes.json();
      const purchases: any[] = await purchaseRes.json();
      if (signal.aborted) return;

      const txItems: NotificationItem[] = transactions
        .filter((t) => t.type === 'INCOME' || t.type === 'EXPENSE' || t.type === 'TRANSFER')
        .map((t) => ({
          id: `tx-${t.id}`,
          kind: t.type === 'TRANSFER' ? 'transfer' : t.type === 'INCOME' ? 'income' : 'expense',
          target: t.accountId ? { view: 'accounts', id: t.accountId, childId: t.id } : undefined,
          description: [t.description, t.account?.name].filter(Boolean).join(' · '),
          amount: t.amount,
          date: t.date,
          createdAt: t.createdAt,
        }));

      const purchaseItems: NotificationItem[] = purchases.map((p) => ({
        id: `purchase-${p.id}`,
        kind: 'purchase' as NotificationKind,
        target: { view: 'purchases', id: p.id },
        description: p.merchant,
        amount: p.totalAmount,
        date: p.date,
        createdAt: p.createdAt,
      }));

      const combined = [...txItems, ...purchaseItems]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10);

      setNotifications(combined);
    } catch {
      if (!signal.aborted) setError(true);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useLayoutEffect(() => {
    if (isOpen) {
      void fetchNotifications();
      return () => request.current?.abort();
    }
  }, [isOpen, fetchNotifications, refreshVersion]);

  const unreadCount = readAt
    ? notifications.filter(item => Date.parse(item.createdAt || item.date) > Date.parse(readAt)).length
    : notifications.length;

  const markAllRead = () => {
    const now = new Date().toISOString();
    setReadAt(now);
    try {
      window.localStorage.setItem(READ_AT_STORAGE_KEY, now);
    } catch {
      // Ignore storage access failures.
    }
    onClose();
  };

  if (!isOpen) return null;

  const status = loading ? 'loading' : error ? 'error' : notifications.length === 0 ? 'empty' : 'success';

  return (
    <div
      data-quiet-notifications
      className="quiet-panel absolute top-full right-(--ds-shell-pad) z-50 mt-2 max-h-[calc(100dvh-9rem)] w-[400px] max-w-[calc(100vw-2*var(--ds-shell-pad))] overflow-y-auto rounded-(--ds-radius-overlay) border border-border bg-card text-card-foreground shadow-lg"
    >
      <QueryPanel
        titleId="notifications-panel-title"
        title={
          <span className="flex items-center gap-2">
            <Bell aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            {t('title')}
          </span>
        }
        subtitle={
          <>
            {t('subtitle')}
            {!loading && !error && notifications.length > 0 && (
              <span className="font-mono tabular-nums">
                {' · '}
                {unreadCount > 0 ? t('unreadCount', { count: unreadCount }) : t('allRead')}
              </span>
            )}
          </>
        }
        controls={
          <Button variant="ghost" size="sm" className="text-xs text-muted-foreground" onClick={onClose}>
            {t('close')}
          </Button>
        }
        status={status}
        loadingMessage={t('loading')}
        errorMessage={t('error')}
        retryLabel={t('retry')}
        onRetry={() => void fetchNotifications()}
        emptyContent={
          <div role="status" className="py-3">
            <p className="text-sm font-medium">{t('emptyTitle')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('emptySubtitle')}</p>
          </div>
        }
        className="rounded-none border-0"
        contentClassName="space-y-0 px-0 py-0 sm:px-0"
      >
        <ScrollArea className="[&_[data-slot=scroll-area-viewport]]:max-h-[min(340px,50dvh)]">
          <NotificationList notifications={notifications} onClose={onClose} />
        </ScrollArea>
        <footer className="border-t border-border bg-muted/40 px-3 py-2">
          <Button variant="ghost" size="sm" className="w-full text-xs" onClick={markAllRead}>
            <BookOpen aria-hidden="true" className="size-3.5" />
            {t('markAllRead')}
          </Button>
        </footer>
      </QueryPanel>
    </div>
  );
}
