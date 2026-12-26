import { expect, test } from 'bun:test';
import { recurringMonthlyCases } from '@/test-utils/recurring-calendar-cases';
import {
  bahiaToday,
  nextScheduledDay,
  normalizeRecurringDay,
  parseCivilDay,
  parseRecurringInputDay,
  recurringPostingDate,
  scheduledDays,
  type CivilDay,
  type RecurringFrequency,
  type RecurringSchedule,
} from './recurring-calendar';

function civil(value: string): CivilDay {
  const day = parseCivilDay(value);
  if (day === null) throw new Error(`Data de fixture inválida: ${value}`);
  return day;
}

for (const { anchor, nextDays } of recurringMonthlyCases) {
  test(`mantém o dia-base mensal de ${anchor} em dois avanços`, () => {
    const start = civil(anchor);
    const first = nextScheduledDay(start, start, 'MONTHLY');
    const second = first && nextScheduledDay(first, start, 'MONTHLY');
    // Compare a saída pela representação textual, sem derivar o oráculo pelo parser.
    expect<(string | null)[]>([first, second]).toEqual([...nextDays]);
  });
}

test('trimestre retorna ao dia 30 depois de limitar fevereiro', () => {
  const anchor = civil('2025-11-30');
  const schedule: RecurringSchedule = { active: true, cursor: anchor, anchor, frequency: 'QUARTERLY', pauseWindows: [] };
  expect<string[]>(scheduledDays(schedule, civil('2026-05-30'), { limit: 3 }))
    .toEqual(['2025-11-30', '2026-02-28', '2026-05-30']);
});

test('anual ancorada em 29 de fevereiro volta ao dia 29 no ano bissexto', () => {
  const anchor = civil('2024-02-29');
  const schedule: RecurringSchedule = { active: true, cursor: anchor, anchor, frequency: 'YEARLY', pauseWindows: [] };
  expect<string[]>(scheduledDays(schedule, civil('2028-02-29'), { limit: 10 }))
    .toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});

test('semanal e quinzenal avançam 7 e 14 dias civis', () => {
  const start = civil('2026-12-28');
  expect<string | null>(nextScheduledDay(start, start, 'WEEKLY')).toBe('2027-01-04');
  expect<string | null>(nextScheduledDay(start, start, 'BIWEEKLY')).toBe('2027-01-11');
  const beforeDst = civil('2011-10-15');
  expect<string | null>(nextScheduledDay(beforeDst, beforeDst, 'WEEKLY')).toBe('2011-10-22');
});

test('valida datas gregorianas estritamente e recusa avanços impossíveis', () => {
  for (const invalid of [null, 20260131, '2026-02-29', '1900-02-29', '2026-04-31', '2026-1-31', '2026-01-31\n', '2026-01-31T00:00Z', '10000-01-01']) {
    expect(parseCivilDay(invalid)).toBeNull();
  }
  expect<string | null>(parseCivilDay('2000-02-29')).toBe('2000-02-29');
  expect<string | null>(parseCivilDay('0001-01-01')).toBe('0001-01-01');
  const last = civil('9999-12-31');
  const prior = civil('9999-12-24');
  expect(nextScheduledDay(prior, prior, 'WEEKLY')).toBe(last);
  expect(nextScheduledDay(last, prior, 'WEEKLY')).toBeNull();
  expect(nextScheduledDay(last, last, 'MONTHLY')).toBeNull();
  expect(nextScheduledDay(prior, prior, 'UNKNOWN' as RecurringFrequency)).toBeNull();
  expect(nextScheduledDay('2026-02-30' as CivilDay, prior, 'MONTHLY')).toBeNull();
  expect(scheduledDays({ active: true, cursor: last, anchor: last, frequency: 'WEEKLY', pauseWindows: [] }, last, { limit: 1 }))
    .toEqual([last]);
});

test('pausa exclui o início e preserva atraso anterior e dia de retomada', () => {
  const fourth = civil('2027-01-04');
  const eleventh = civil('2027-01-11');
  const twentyFifth = civil('2027-01-25');
  const schedule: RecurringSchedule = {
    active: true, cursor: fourth, anchor: fourth, frequency: 'WEEKLY',
    pauseWindows: [{ from: eleventh, until: twentyFifth }],
  };
  expect(scheduledDays(schedule, twentyFifth, { limit: 2 })).toEqual([fourth, twentyFifth]);
  expect(scheduledDays(schedule, twentyFifth, { limit: 1 })).toEqual([fourth]);
  expect(scheduledDays(schedule, twentyFifth, { consumed: new Set([fourth]), limit: 1 })).toEqual([twentyFifth]);
  expect(scheduledDays({ ...schedule, cursor: eleventh }, twentyFifth, { limit: 1 })).toEqual([twentyFifth]);
  expect(scheduledDays({ ...schedule, active: false }, twentyFifth, { limit: 2 })).toEqual([]);
  expect(scheduledDays({ ...schedule, pauseWindows: [{ from: eleventh, until: null }] }, twentyFifth, { limit: 2 }))
    .toEqual([fourth]);
  expect(scheduledDays({ ...schedule, pauseWindows: [{ from: eleventh, until: eleventh }] }, twentyFifth, { limit: 2 }))
    .toEqual([fourth, eleventh]);
});

test('preserva a grade ao saltar defasagens e pausas sucessivas', () => {
  const anchor = civil('1900-01-31');
  const schedule: RecurringSchedule = {
    active: true, cursor: anchor, anchor, frequency: 'MONTHLY',
    pauseWindows: [
      { from: civil('2026-04-01'), until: civil('2026-05-31') },
      { from: civil('1900-02-01'), until: civil('2026-03-30') },
    ],
  };
  const toInclusive = civil('2026-06-30');
  expect<string[]>(scheduledDays(schedule, toInclusive, { limit: 3 }))
    .toEqual(['1900-01-31', '2026-03-31', '2026-05-31']);
  expect<string[]>(scheduledDays(schedule, toInclusive, { fromInclusive: civil('2026-03-31'), limit: 3 }))
    .toEqual(['2026-03-31', '2026-05-31', '2026-06-30']);
  expect(scheduledDays(schedule, toInclusive, { limit: 0 })).toEqual([]);
  expect(scheduledDays(schedule, toInclusive, { fromInclusive: civil('2026-07-01'), limit: 1 })).toEqual([]);
});

test('entrada de recorrência distingue rótulos e instantes, com meia-noite UTC legada', () => {
  expect<string | null>(parseRecurringInputDay('2026-01-31')).toBe('2026-01-31');
  expect<string | null>(parseRecurringInputDay('2026-01-31T01:00:00')).toBe('2026-01-31');
  expect<string | null>(parseRecurringInputDay('2011-10-16T00:30')).toBe('2011-10-16');
  expect<string | null>(parseRecurringInputDay('2026-01-31T01:00:00Z')).toBe('2026-01-30');
  expect<string | null>(parseRecurringInputDay('2026-01-31T00:00:00Z')).toBe('2026-01-31');
  expect<string | null>(parseRecurringInputDay('2026-01-30T21:00:00-03:00')).toBe('2026-01-31');
  expect<string | null>(parseRecurringInputDay('2026-01-31T09:00:00+09:00')).toBe('2026-01-31');
  expect<string | null>(parseRecurringInputDay('2026-01-31T00:00:00.0001Z')).toBe('2026-01-30');
});

test('entrada não normaliza datas, relógios ou offsets inválidos', () => {
  for (const invalid of [
    undefined, '', '31/01/2026', '2026-02-30T01:00:00', '2026-02-30T01:00:00Z',
    '2026-01-31T24:00:00', '2026-01-31T15:60', '2026-01-31T15:30:60Z',
    '2026-01-31T15:30+24:00', '2026-01-31T15:30-03:60', '2026-01-31T15:30:00Z\n',
  ]) {
    expect(parseRecurringInputDay(invalid)).toBeNull();
  }
});

test('cursor canônico e relógio Bahia não herdam a heurística do cursor legado', () => {
  const midnightUtc = new Date('2026-01-31T00:00:00.000Z');
  expect<string | null>(normalizeRecurringDay(midnightUtc, 'legacy')).toBe('2026-01-31');
  expect<string | null>(normalizeRecurringDay(midnightUtc, 'bahia')).toBe('2026-01-30');
  expect<string>(bahiaToday(new Date('2026-01-31T02:59:59.999Z'))).toBe('2026-01-30');
  expect<string>(bahiaToday(new Date('2026-01-31T03:00:00.000Z'))).toBe('2026-01-31');
  expect(normalizeRecurringDay(new Date(NaN), 'legacy')).toBeNull();
  expect(normalizeRecurringDay(new Date(NaN), 'bahia')).toBeNull();
});

test('data contábil usa o primeiro instante real, mesmo na virada de horário de verão', () => {
  for (const [key, postingIso, previousDay] of [
    ['2011-10-16', '2011-10-16T03:00:00.000Z', '2011-10-15'],
    ['2026-02-04', '2026-02-04T03:00:00.000Z', '2026-02-03'],
    ['1913-12-31', '1913-12-31T02:34:04.000Z', '1913-12-30'],
  ]) {
    const posting = recurringPostingDate(civil(key));
    expect(posting?.toISOString()).toBe(postingIso);
    expect<string | null>(posting && normalizeRecurringDay(posting, 'bahia')).toBe(key);
    expect<string | null>(posting && bahiaToday(new Date(posting.getTime() - 1))).toBe(previousDay);
  }
  expect(recurringPostingDate('2026-02-30' as CivilDay)).toBeNull();
});
