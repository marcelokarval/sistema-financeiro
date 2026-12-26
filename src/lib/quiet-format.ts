import { normalizeLocale } from '@/i18n/config';
import { purchaseDateForInput } from '@/lib/purchase-date';

/** Cada marcador ocupa a posição de um dígito. Apenas o trecho editado substitui a busca privada. */
export function privateFilterSearch(value: string, visible: boolean, update: (next: string) => void) {
  const search = visible ? value : value.replace(/\d/g, '•');
  const onSearchChange = (next: string) => {
    if (visible) return update(next);
    const input = typeof document === 'undefined' ? null : document.activeElement;
    const caret = input && 'selectionStart' in input && typeof input.selectionStart === 'number' ? input.selectionStart : next.length;
    let prefix = 0, suffix = 0;
    while (prefix < Math.min(search.length, caret) && next[prefix] === search[prefix]) prefix++;
    while (suffix < Math.min(search.length, next.length) - prefix && search.at(-suffix - 1) === next.at(-suffix - 1)) suffix++;
    update(value.slice(0, prefix) + next.slice(prefix, next.length - suffix) + value.slice(value.length - suffix));
  };
  return { search, onSearchChange };
}

/** O GET projeta o calendário do servidor. O fallback atende respostas antigas sem essa chave. */
export function statementDay(tx: { type: string; date: string; civilDay?: string }): string {
  if (tx.civilDay !== undefined) return tx.civilDay;
  if (tx.type !== 'TRANSFER' || /^\d{4}-\d{2}-\d{2}$/.test(tx.date)) return purchaseDateForInput(tx.date);
  const date = new Date(tx.date);
  if (!Number.isFinite(date.getTime())) return '';
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

/** Nos rótulos de texto livre, conservar datas civis e ocultar números isolados. */
export function maskQuietText(text: string): string {
  return text.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\d+(?:[.,]\d+)*/g,
    part => part.includes('/') ? part : '••••••');
}

/** Campo monetário (sem sinal ou símbolo). Regras de saldo e de zero pertencem ao domínio. */
export function parseQuietAmount(value: string, locale: string): number | null {
  const text = value.trim();
  const english = normalizeLocale(locale) === 'en';
  const pattern = english
    ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
    : /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
  if (!pattern.test(text)) return null;
  const amount = Number(english ? text.replaceAll(',', '') : text.replaceAll('.', '').replace(',', '.'));
  return amount <= 999_999_999 ? amount : null;
}
