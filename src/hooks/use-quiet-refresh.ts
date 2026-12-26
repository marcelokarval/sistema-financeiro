'use client';

import { useEffect, useState } from 'react';
import { useSafeLocale } from '@/i18n/provider';

/** Uma leitura por recurso. O cancelamento também cobre o parse assíncrono. */
export function useQuietRefresh<T>(url: string, refreshCounter: number) {
  const locale = useSafeLocale();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    url: string; locale: string; refreshCounter: number; attempt: number; data: T | null;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      let data: T | null = null;
      try {
        const response = await fetch(url, { signal });
        if (response.ok) data = await response.json();
      } catch {
        // Erros de transporte e de JSON usam o mesmo estado recuperável do painel.
      }
      if (!signal.aborted) setSettled({ url, locale, refreshCounter, attempt, data });
    }
    void read();
    return () => controller.abort();
  }, [url, locale, refreshCounter, attempt]);

  const current = settled?.url === url && settled.locale === locale
    && settled.refreshCounter === refreshCounter && settled.attempt === attempt;
  const data = current ? settled.data : null;
  return { data, loading: !current, error: current && data === null, retry: () => setAttempt(n => n + 1) };
}
