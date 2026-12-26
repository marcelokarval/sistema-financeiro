declare const civilDayBrand: unique symbol;
export type CivilDay = string & { readonly [civilDayBrand]: true };

export type RecurringFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export interface RecurringSchedule {
  active: boolean;
  cursor: CivilDay;
  anchor: CivilDay;
  frequency: RecurringFrequency;
  pauseWindows: readonly { from: CivilDay; until: CivilDay | null }[];
}

const DAY_MS = 86_400_000;
const CIVIL_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?$/;
const bahiaCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bahia', calendar: 'gregory', numberingSystem: 'latn',
  era: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
});

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseCivilDay(raw: unknown): CivilDay | null {
  if (typeof raw !== 'string' || !CIVIL_DAY.test(raw) || raw.length !== 10) return null;
  const [year, month, day] = raw.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return raw as CivilDay;
}

function bahiaDayNumber(ms: number): number {
  let year = 0;
  let month = 0;
  let day = 0;
  let beforeCommonEra = false;
  for (const { type, value } of bahiaCalendar.formatToParts(ms)) {
    if (type === 'year') year = Number(value);
    if (type === 'month') month = Number(value);
    if (type === 'day') day = Number(value);
    if (type === 'era') beforeCommonEra = value === 'BC';
  }
  return (beforeCommonEra ? 1 - year : year) * 10_000 + month * 100 + day;
}

function bahiaDayAt(ms: number): CivilDay | null {
  if (!Number.isFinite(ms)) return null;
  const number = bahiaDayNumber(ms);
  if (number < 0 || number > 99_991_231) return null;
  const digits = String(number).padStart(8, '0');
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}` as CivilDay;
}

export function normalizeRecurringDay(value: Date, representation: 'legacy' | 'bahia'): CivilDay | null {
  const ms = value.getTime();
  if (representation === 'legacy' && ms % DAY_MS === 0) {
    return parseCivilDay(value.toISOString().split('T')[0]);
  }
  return bahiaDayAt(ms);
}

export function parseRecurringInputDay(raw: unknown): CivilDay | null {
  if (typeof raw !== 'string') return null;
  const literal = parseCivilDay(raw);
  if (literal) return literal;

  const match = ISO_TIME.exec(raw);
  if (!match || match[0] !== raw) return null;
  const [, date, hour, minute, second = '00', fraction = '', zone] = match;
  const day = parseCivilDay(date);
  if (!day || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  if (!zone) return day;

  if (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(-2)) > 59)) return null;
  const ms = fraction.padEnd(3, '0').slice(0, 3);
  const instant = new Date(`${day}T${hour}:${minute}:${second}.${ms}${zone}`);
  // Só um instante exatamente à meia-noite UTC usa a representação legada.
  const representation = /[1-9]/.test(fraction.slice(3)) ? 'bahia' : 'legacy';
  return normalizeRecurringDay(instant, representation);
}

export function bahiaToday(instant: Date): CivilDay {
  const day = normalizeRecurringDay(instant, 'bahia');
  if (day === null) throw new RangeError('Instante fora do calendário civil de Bahia');
  return day;
}

function utcMidnight(day: CivilDay): number {
  return Date.parse(`${day}T00:00:00.000Z`);
}

export function recurringPostingDate(day: CivilDay): Date | null {
  if (!parseCivilDay(day)) return null;
  const target = Number(day.replaceAll('-', ''));
  const utc = utcMidnight(day);
  let low = utc - DAY_MS;
  let high = utc + DAY_MS;

  // Busque a virada civil em Bahia, inclusive quando não existe 00:00 local.
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (bahiaDayNumber(mid) < target) low = mid + 1;
    else high = mid;
  }
  return bahiaDayAt(low) === day ? new Date(low) : null;
}

function monthIndex(day: CivilDay): number {
  return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
}

function clampedDay(index: number, anchor: CivilDay): CivilDay | null {
  const year = Math.floor(index / 12);
  if (year > 9999) return null;
  const month = index % 12 + 1;
  const date = Math.min(Number(anchor.slice(8, 10)), daysInMonth(year, month));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}` as CivilDay;
}

function advanceOnOrAfter(
  cursor: CivilDay,
  anchor: CivilDay,
  frequency: RecurringFrequency,
  minimum: CivilDay,
): CivilDay | null {
  if (frequency === 'WEEKLY' || frequency === 'BIWEEKLY') {
    const step = (frequency === 'WEEKLY' ? 7 : 14) * DAY_MS;
    const start = utcMidnight(cursor);
    const count = Math.max(1, Math.ceil((utcMidnight(minimum) - start) / step));
    return parseCivilDay(new Date(start + count * step).toISOString().split('T')[0]);
  }

  const currentMonth = monthIndex(cursor);
  let firstMonth: number;
  let step: number;
  switch (frequency) {
    case 'MONTHLY': step = 1; firstMonth = currentMonth + step; break;
    case 'QUARTERLY': step = 3; firstMonth = currentMonth + step; break;
    case 'YEARLY': step = 12; firstMonth = (Math.floor(currentMonth / 12) + 1) * 12 + monthIndex(anchor) % 12; break;
    default: return null;
  }

  // Pule intervalos sem trocar a fase nem promover um dia limitado a dia-base.
  const count = Math.max(0, Math.floor((monthIndex(minimum) - firstMonth) / step));
  const targetMonth = firstMonth + count * step;
  const candidate = clampedDay(targetMonth, anchor);
  return candidate !== null && candidate < minimum ? clampedDay(targetMonth + step, anchor) : candidate;
}

export function nextScheduledDay(cursor: CivilDay, anchor: CivilDay, frequency: RecurringFrequency): CivilDay | null {
  if (!parseCivilDay(cursor) || !parseCivilDay(anchor)) return null;
  return advanceOnOrAfter(cursor, anchor, frequency, cursor);
}

export function scheduledDays(
  schedule: RecurringSchedule,
  toInclusive: CivilDay,
  options: { fromInclusive?: CivilDay; consumed?: ReadonlySet<CivilDay>; limit: number },
): CivilDay[] {
  const { cursor, anchor, frequency, pauseWindows } = schedule;
  const { fromInclusive, consumed, limit } = options;
  if (!schedule.active || !Number.isInteger(limit) || limit <= 0 ||
      !parseCivilDay(cursor) || !parseCivilDay(anchor) || !parseCivilDay(toInclusive) ||
      (fromInclusive !== undefined && !parseCivilDay(fromInclusive))) return [];
  if (!['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'].includes(frequency)) return [];

  const days: CivilDay[] = [];
  let current = fromInclusive && cursor < fromInclusive
    ? advanceOnOrAfter(cursor, anchor, frequency, fromInclusive) : cursor;
  while (current !== null && current <= toInclusive) {
    const day = current;
    const pause = pauseWindows.find(({ from, until }) => from <= day && (until === null || day < until));
    if (pause?.until === null) break;
    if (!pause && !consumed?.has(day)) {
      days.push(day);
      if (days.length === limit) break;
    }
    current = advanceOnOrAfter(day, anchor, frequency, pause?.until ?? day);
  }
  return days;
}
