// Kitty Clockwork's data and every rule it follows, with no screen and no storage: numbers you note down each day (what you ate, your
// steps, the weight you lifted, the hours you slept), each with a range you want to stay in. ./data.ts keeps it on the device,
// ./app.ts draws it, ./charts.ts draws the line plot.
//
//   group    a shelf of things that belong together: Nutrients, Activity, Body & sleep
//   thing    one number to track: Protein (g), Steps, Sleep (h). Its day is the total, the average, the highest or the latest of that
//            day's entries, and it may have an ideal value, a minimum and a maximum: outside the minimum and the maximum the day is red.
//   entry    a value on a day (a meal's protein, a walk's steps), with an optional note
import { dayKey, isDay, parseDay, todayNum } from '../litterbox/model.ts';
import { COLORS, COLOR_NAMES as ALL_COLORS, colorOf, type ColorName } from '../bank/model.ts';
import { newId } from '../shared/id.ts';
// A thing's own colour is never red: red is what the plot turns outside the range.
export const COLOR_NAMES = ALL_COLORS.filter((c) => c !== 'red');
const colorName = (v: unknown): ColorName => ((COLOR_NAMES as string[]).includes(v as string) ? (v as ColorName) : v === 'red' ? 'orange' : 'grey');
export { dayKey, isDay, newId, parseDay, todayNum, COLORS, colorOf };
export type { ColorName };

// How a day's entries become the day's number.
export type How = 'sum' | 'avg' | 'max' | 'last';
export const HOWS: [How, string][] = [['sum', 'Total of the day'], ['avg', 'Average of the day'], ['max', 'Highest of the day'], ['last', 'Latest of the day']];

export interface Group { id: string; name: string }
// ideal, min and max are each optional (null): a thing with only a minimum is only red below it
export interface Metric { id: string; group: string; name: string; unit: string; how: How; color: ColorName; ideal: number | null; min: number | null; max: number | null }
export interface Entry { id: string; metric: string; day: string; value: number; note: string }
export interface TrackData { v: 1; groups: Group[]; metrics: Metric[]; entries: Entry[] }

export const LIMITS = { groups: 12, metrics: 60, entries: 100_000, name: 40, unit: 12, note: 120, value: 1_000_000_000 };

// ---- what a new Kitty Clockwork starts with: nutrients first, no ranges (they are yours to set) ----
const M = (id: string, group: string, name: string, unit: string, how: How, color: ColorName): Metric => ({ id, group, name, unit, how, color, ideal: null, min: null, max: null });
const DEFAULT_GROUPS: Group[] = [{ id: 'g-nutrients', name: 'Nutrients' }, { id: 'g-activity', name: 'Activity' }, { id: 'g-body', name: 'Body & sleep' }];
const DEFAULT_METRICS: Metric[] = [
  M('m-kcal', 'g-nutrients', 'Calories', 'kcal', 'sum', 'orange'), M('m-protein', 'g-nutrients', 'Protein', 'g', 'sum', 'purple'),
  M('m-carbs', 'g-nutrients', 'Carbs', 'g', 'sum', 'yellow'), M('m-fat', 'g-nutrients', 'Fat', 'g', 'sum', 'gold'),
  M('m-fibre', 'g-nutrients', 'Fibre', 'g', 'sum', 'green'), M('m-water', 'g-nutrients', 'Water', 'L', 'sum', 'sky'),
  M('m-steps', 'g-activity', 'Steps', 'steps', 'sum', 'teal'), M('m-lifted', 'g-activity', 'Weight lifted', 'kg', 'sum', 'brown'),
  M('m-sleep', 'g-body', 'Sleep', 'h', 'last', 'ultramarine'), M('m-weight', 'g-body', 'Body weight', 'kg', 'last', 'pink'),
];
export const emptyData = (): TrackData => ({ v: 1, groups: DEFAULT_GROUPS.map((g) => ({ ...g })), metrics: DEFAULT_METRICS.map((m) => ({ ...m })), entries: [] });
export const clone = (d: TrackData): TrackData => structuredClone(d);
export const cleanName = (s: string, max = LIMITS.name) => s.replace(/\s+/g, ' ').trim().slice(0, max);
const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

export const groupOf = (d: TrackData, id: string) => d.groups.find((g) => g.id === id);
export const metricOf = (d: TrackData, id: string) => d.metrics.find((m) => m.id === id);
export const entryOf = (d: TrackData, id: string) => d.entries.find((e) => e.id === id);
export const metricsOf = (d: TrackData, group: string) => d.metrics.filter((m) => m.group === group);

// ---- numbers ----
// What a person typed ("12,5", "1.250", "8") as a number; null when it is not a number above or at zero.
export function parseValue(text: string): number | null {
  const s = text.trim().replace(/\s/g, '');
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')), after = s.length - last - 1, seps = (s.match(/[.,]/g) ?? []).length;
  const clean = last < 0 ? s : after === 3 && seps === 1 && !/^0[.,]/.test(s) ? s.replace(/[.,]/g, '') : `${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 && n <= LIMITS.value ? Math.round(n * 100) / 100 : null;
}
export const fmt = (n: number): string => (Math.round(n * 100) / 100).toLocaleString('en', { maximumFractionDigits: 2 });
export const withUnit = (m: Pick<Metric, 'unit'>, n: number) => `${fmt(n)}${m.unit ? ` ${m.unit}` : ''}`;

// ---- the range ----
export type Status = 'none' | 'ok' | 'low' | 'high';
// Where a number is against the thing's minimum and maximum. `partial`: the day is not over (today's total is still growing), so
// being under the minimum is not a miss yet.
export function statusOf(m: Pick<Metric, 'min' | 'max'>, value: number | null, partial = false): Status {
  if (value === null || (m.min === null && m.max === null)) return 'none';
  if (m.max !== null && value > m.max) return 'high';
  if (m.min !== null && value < m.min && !partial) return 'low';
  return 'ok';
}
// null when the ideal, minimum and maximum can be, else why not.
export function rangeProblem(r: { ideal: number | null; min: number | null; max: number | null }): string | null {
  if (r.min !== null && r.max !== null && r.min > r.max) return 'The minimum is above the maximum.';
  if (r.ideal !== null && r.min !== null && r.ideal < r.min) return 'The ideal is below the minimum.';
  if (r.ideal !== null && r.max !== null && r.ideal > r.max) return 'The ideal is above the maximum.';
  return null;
}
export const rangeText = (m: Metric): string => {
  const parts = [m.min !== null && `min ${withUnit(m, m.min)}`, m.ideal !== null && `ideal ${withUnit(m, m.ideal)}`, m.max !== null && `max ${withUnit(m, m.max)}`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'no range';
};

// ---- the days ----
export function dayValue(m: Pick<Metric, 'how'>, values: { value: number }[]): number | null {
  if (!values.length) return null;
  const v = values.map((x) => x.value);
  switch (m.how) {
    case 'avg': return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100;
    case 'max': return Math.max(...v);
    case 'last': return v[v.length - 1];
    default: return Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100;
  }
}
// The entries of a thing on a day, in the order they were added.
export const entriesOn = (d: TrackData, metric: string, day: string) => d.entries.filter((e) => e.metric === metric && e.day === day);
export const totalOn = (d: TrackData, m: Metric, day: string): number | null => dayValue(m, entriesOn(d, m.id, day));
export interface Point { day: string; n: number; value: number }
// A thing's days with entries from `from` to `to` (day numbers), oldest first.
export function series(d: TrackData, metric: string, from = -Infinity, to = Infinity): Point[] {
  const m = metricOf(d, metric);
  if (!m) return [];
  const by = new Map<string, Entry[]>();
  for (const e of d.entries) if (e.metric === metric) { const l = by.get(e.day); if (l) l.push(e); else by.set(e.day, [e]); }
  return [...by.entries()].map(([day, list]) => ({ day, n: parseDay(day), value: dayValue(m, list)! })).filter((p) => p.n >= from && p.n <= to).sort((a, b) => a.n - b.n);
}
export interface Stats { days: number; average: number | null; latest: number | null; inRange: number; ranged: boolean }
export function statsOf(m: Metric, points: Point[], today = todayNum()): Stats {
  const ranged = m.min !== null || m.max !== null;
  const inRange = points.filter((p) => statusOf(m, p.value, p.n === today) === 'ok').length;
  return { days: points.length, average: points.length ? Math.round((points.reduce((s, p) => s + p.value, 0) / points.length) * 100) / 100 : null, latest: points.length ? points[points.length - 1].value : null, inRange, ranged };
}

// =================== changes (each returns new data; what it is given is never changed) ===================
const fit = (day: string, value: number, note: string) => (isDay(day) && value >= 0 && value <= LIMITS.value ? { day, value: Math.round(value * 100) / 100, note: cleanName(note, LIMITS.note) } : null);
// Adds one entry for each value (a meal: protein, carbs and fat at once), all with the note.
export function addEntries(d: TrackData, day: string, note: string, values: { metric: string; value: number }[]): { data: TrackData; ids: string[] } | null {
  const made: Entry[] = [];
  for (const v of values) {
    const f = fit(day, v.value, note);
    if (!f || !metricOf(d, v.metric)) return null;
    made.push({ id: newId(), metric: v.metric, ...f });
  }
  if (!made.length || d.entries.length + made.length > LIMITS.entries) return null;
  return { data: { ...d, entries: [...d.entries, ...made] }, ids: made.map((e) => e.id) };
}
export function editEntry(d: TrackData, id: string, input: { day: string; value: number; note: string }): TrackData | null {
  const f = fit(input.day, input.value, input.note);
  if (!f || !entryOf(d, id)) return null;
  return { ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, ...f } : e)) };
}
export const removeEntry = (d: TrackData, id: string): TrackData => ({ ...d, entries: d.entries.filter((e) => e.id !== id) });

export interface MetricEdit { group: string; name: string; unit: string; how: string; color: string; ideal: number | null; min: number | null; max: number | null }
const num = (v: number | null) => (v !== null && Number.isFinite(v) && v >= 0 && v <= LIMITS.value ? Math.round(v * 100) / 100 : null);
// Adds a thing (id null) or changes one. null when the name is empty or taken in its group, the range makes no sense, or there are too many.
export function saveMetric(d: TrackData, id: string | null, e: MetricEdit): { data: TrackData; id: string } | null {
  const name = cleanName(e.name), old = id ? metricOf(d, id) : undefined;
  if (!name || (id && !old) || !groupOf(d, e.group)) return null;
  if (d.metrics.some((m) => m.id !== id && m.group === e.group && sameName(m.name, name))) return null;
  if (!old && d.metrics.length >= LIMITS.metrics) return null;
  const range = { ideal: num(e.ideal), min: num(e.min), max: num(e.max) };
  if (rangeProblem(range)) return null;
  const metric: Metric = {
    id: old?.id ?? newId(), group: e.group, name, unit: cleanName(e.unit, LIMITS.unit), how: HOWS.some(([h]) => h === e.how) ? (e.how as How) : 'sum',
    color: colorName(e.color), ...range,
  };
  return { data: { ...d, metrics: old ? d.metrics.map((m) => (m.id === metric.id ? metric : m)) : [...d.metrics, metric] }, id: metric.id };
}
export const deleteMetric = (d: TrackData, id: string): TrackData => ({ ...d, metrics: d.metrics.filter((m) => m.id !== id), entries: d.entries.filter((e) => e.metric !== id) });
export function saveGroup(d: TrackData, id: string | null, nameIn: string): { data: TrackData; id: string } | null {
  const name = cleanName(nameIn), old = id ? groupOf(d, id) : undefined;
  if (!name || (id && !old) || d.groups.some((g) => g.id !== id && sameName(g.name, name))) return null;
  if (old) return { data: { ...d, groups: d.groups.map((g) => (g.id === old.id ? { ...g, name } : g)) }, id: old.id };
  if (d.groups.length >= LIMITS.groups) return null;
  const g: Group = { id: newId(), name };
  return { data: { ...d, groups: [...d.groups, g] }, id: g.id };
}
// Deletes a group with its things and their entries. null for the last group.
export function deleteGroup(d: TrackData, id: string): TrackData | null {
  if (!groupOf(d, id) || d.groups.length < 2) return null;
  const gone = new Set(metricsOf(d, id).map((m) => m.id));
  return { ...d, groups: d.groups.filter((g) => g.id !== id), metrics: d.metrics.filter((m) => m.group !== id), entries: d.entries.filter((e) => !gone.has(e.metric)) };
}

// =================== the line plot's pieces ===================
export interface Piece { x0: number; y0: number; x1: number; y1: number; bad: boolean }
// A line from one day to the next, cut where it crosses the minimum or the maximum, so each part is red or not for what it is. Points
// are (day number, value). `partial`: a point is today's, still growing (see statusOf).
export function pieces(m: Pick<Metric, 'min' | 'max'>, a: { n: number; value: number }, b: { n: number; value: number }): Piece[] {
  const cuts = [0, 1];
  for (const edge of [m.min, m.max]) {
    if (edge === null || a.value === b.value) continue;
    const t = (edge - a.value) / (b.value - a.value);
    if (t > 0 && t < 1) cuts.push(t);
  }
  cuts.sort((x, y) => x - y);
  const at = (t: number) => ({ x: a.n + (b.n - a.n) * t, y: a.value + (b.value - a.value) * t });
  const out: Piece[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const p = at(cuts[i]), q = at(cuts[i + 1]), mid = (p.y + q.y) / 2;
    out.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y, bad: (m.max !== null && mid > m.max) || (m.min !== null && mid < m.min) });
  }
  return out;
}
export const isOut = (m: Pick<Metric, 'min' | 'max'>, v: number) => (m.max !== null && v > m.max) || (m.min !== null && v < m.min);

// =================== reading a saved file ===================
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = LIMITS.name) => (typeof v === 'string' ? v.slice(0, max) : '');
const safeId = (v: unknown) => (typeof v === 'string' && v.length <= 40 && /^[A-Za-z0-9_-]+$/.test(v) ? v : '');
const nul = (v: unknown) => (typeof v === 'number' ? num(v) : null);

export function sanitize(raw: unknown): TrackData {
  const r = obj(raw), out: TrackData = { v: 1, groups: [], metrics: [], entries: [] };
  const gids = new Set<string>(), mids = new Set<string>();
  for (const g of arr(r.groups).slice(0, LIMITS.groups).map(obj)) {
    const id = safeId(g.id), name = cleanName(str(g.name));
    if (!id || !name || gids.has(id)) continue;
    gids.add(id); out.groups.push({ id, name });
  }
  if (!out.groups.length) return emptyData();
  for (const m of arr(r.metrics).slice(0, LIMITS.metrics).map(obj)) {
    const id = safeId(m.id), name = cleanName(str(m.name)), group = str(m.group, 40);
    if (!id || !name || mids.has(id) || !gids.has(group)) continue;
    const range = { ideal: nul(m.ideal), min: nul(m.min), max: nul(m.max) };
    mids.add(id);
    out.metrics.push({
      id, group, name, unit: cleanName(str(m.unit, LIMITS.unit), LIMITS.unit), how: HOWS.some(([h]) => h === m.how) ? (m.how as How) : 'sum',
      color: colorName(m.color),
      // a range that makes no sense (hand-edited, or two devices that disagree) is dropped
      ...(rangeProblem(range) ? { ideal: null, min: null, max: null } : range),
    });
  }
  const seen = new Set<string>();
  for (const e of arr(r.entries).slice(0, LIMITS.entries).map(obj)) {
    const id = safeId(e.id), value = typeof e.value === 'number' && e.value >= 0 && e.value <= LIMITS.value ? Math.round(e.value * 100) / 100 : -1;
    if (!id || seen.has(id) || value < 0 || !isDay(e.day) || !mids.has(str(e.metric, 40))) continue;   // an entry of a thing that is gone (deleted on another device) goes too
    seen.add(id);
    out.entries.push({ id, metric: e.metric as string, day: e.day as string, value, note: cleanName(str(e.note, LIMITS.note), LIMITS.note) });
  }
  return out;
}
