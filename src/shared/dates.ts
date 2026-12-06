// Date helpers every app uses. Nothing here knows about the day-start hour (that is rules.ts's dayIndex).

export const two = (n: number) => String(n).padStart(2, '0');

// The local calendar day of a moment, as "YYYY-MM-DD".
export const localDateKey = (t: Date | number = new Date()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

// Day indices count local calendar days since 1970-01-01, so UTC getters recover the date.
export const dateOf = (day: number) => new Date(day * 86_400_000);
export const dayOf = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m, d) / 86_400_000);
// Today (or the day of a moment) as a day index; a day index as "YYYY-MM-DD"; and back. isDay accepts only real dates.
export const todayNum = (now: number | Date = Date.now()): number => { const d = new Date(now); return dayOf(d.getFullYear(), d.getMonth(), d.getDate()); };
export const dayKey = (n: number) => { const d = dateOf(n); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`; };
export const parseDay = (k: string) => dayOf(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(parseDay(s)) === s;
export const weekdayOf = (n: number) => (((n + 3) % 7) + 7) % 7;   // 1 Jan 1970 was a Thursday
