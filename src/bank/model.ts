// Kitty Bank's data and every rule it follows, with no screen and no storage: money coming in and going out, each entry
// filed under a type, a category and a sub-category, and the sums the charts are drawn from. ./data.ts keeps it on the
// device, ./app.ts draws it, ./charts.ts draws the charts.
//
//   type          what kind of money: Salary, Gift, Side gig (income); Residuals, Rent, Daily expenses, Saving (expenses)
//   category      inside a type: Daily expenses has Hobby, Food, Nerd ...
//   sub-category  inside a category: Food has Restaurant, Groceries, Desserts. It wears its category's colour.
// All of them can be added, renamed, recoloured and deleted. An entry's amount is whole cents, always positive: its kind
// (income or expense) says which way the money went.
import { isDay, dayKey, parseDay, todayNum } from '../litterbox/model.ts';
import { newId } from '../shared/id.ts';
import { PALETTE } from '../shared/palette.ts';
export { dayKey, isDay, newId, parseDay, todayNum };

export type Kind = 'income' | 'expense';

// The colours a type or category can wear, all from the palette (see shared/palette.ts).
export const COLORS = {
  sky: PALETTE.blue300, yellow: PALETTE.sun300, gold: PALETTE.gold500, red: PALETTE.red, green: PALETTE.green500,
  ultramarine: PALETTE.indigo, teal: PALETTE.teal, orange: PALETTE.orange, lime: PALETTE.lime, purple: PALETTE.violet,
  pink: PALETTE.pink400, mint: PALETTE.mint400, brown: PALETTE.brown, grey: PALETTE.grey400,
} as const;
export type ColorName = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[];
export const COLOR_LABEL: Record<ColorName, string> = {
  sky: 'Sky blue', yellow: 'Yellow', gold: 'Gold', red: 'Red', green: 'Green', ultramarine: 'Ultramarine', teal: 'Teal', orange: 'Orange',
  lime: 'Lime', purple: 'Purple', pink: 'Pink', mint: 'Mint', brown: 'Brown', grey: 'Grey',
};
export const colorOf = (c: string): string => COLORS[(COLOR_NAMES as string[]).includes(c) ? (c as ColorName) : 'grey'];
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'SGD', 'JPY', 'VND'] as const;

// spend: counts as spending in the monthly line chart (expense types)
// icon: the name of a Kitty Gallery sticker (shared/stickers.ts) drawn beside the entries of a type, category or sub-category
// trip: business trips and what comes back for them. They count in the balance and the list, but are kept out of the charts (see withoutTrips)
export interface Type { id: string; name: string; kind: Kind; color: ColorName; spend: boolean; icon: string; trip: boolean }
export interface Cat { id: string; type: string; name: string; color: ColorName; icon: string }
export interface Sub { id: string; cat: string; name: string; icon: string }
// event: a trip or an occasion the entry belongs to ("Seoul 25"), '' for none
export interface Entry { id: string; kind: Kind; day: string; cents: number; type: string; cat: string; sub: string; note: string; event: string }
export interface BankData { v: 1; currency: string; types: Type[]; cats: Cat[]; subs: Sub[]; entries: Entry[] }

export const LIMITS = { entries: 50_000, types: 30, cats: 100, subs: 400, name: 40, note: 200, cents: 99_999_999_999 };

// ---- what a new Kitty Bank starts with ----
const T = (id: string, name: string, kind: Kind, color: ColorName, spend = false): Omit<Type, 'icon' | 'trip'> => ({ id, name, kind, color, spend });
const DEFAULT_TYPES: Omit<Type, 'icon' | 'trip'>[] = [
  T('t-salary', 'Salary', 'income', 'ultramarine'), T('t-gift', 'Gift', 'income', 'ultramarine'), T('t-side', 'Side gig', 'income', 'ultramarine'),
  T('t-residual', 'Residuals', 'expense', 'sky'), T('t-rent', 'Rent', 'expense', 'yellow', true),
  T('t-daily', 'Daily expenses', 'expense', 'red', true), T('t-saving', 'Saving', 'expense', 'green'),
];
const DEFAULT_CATS: [string, string, ColorName, string[]][] = [
  ['hobby', 'Hobby', 'teal', ['Going out', 'Fashion', 'Bookstore']],
  ['education', 'Education', 'orange', []],
  ['food', 'Food', 'red', ['Restaurant', 'Groceries', 'Desserts']],
  ['nerd', 'Nerd', 'gold', ['Merchandise', 'Tech', 'Game']],
  ['vacation', 'Vacation', 'lime', ['Vacation expense', 'Flight', 'Hotel']],
  ['gift', 'Gift', 'ultramarine', []],
  ['bills', 'Bills', 'sky', ['Transport', 'Admin']],
  ['household', 'Haushaltwaren', 'purple', []],
];
export const defaultTypes = (): Type[] => DEFAULT_TYPES.map((t) => ({ ...t, icon: guessIcon(t.name), trip: false }));
export const defaultCats = (): Cat[] => DEFAULT_CATS.map(([id, name, color]) => ({ id: `c-${id}`, type: 't-daily', name, color, icon: guessIcon(name) }));
export const defaultSubs = (): Sub[] => DEFAULT_CATS.flatMap(([id, , , subs]) => subs.map((name) => ({ id: `s-${id}-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, cat: `c-${id}`, name, icon: guessIcon(name) })));
export const emptyData = (): BankData => ({ v: 1, currency: 'EUR', types: defaultTypes(), cats: defaultCats(), subs: defaultSubs(), entries: [] });
export const clone = (d: BankData): BankData => structuredClone(d);
export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);

// ---- pictures: a sticker for each category and sub-category (changeable in the category's dialog) ----
// What a new one starts with (a type, a category, a sub-category), guessed from its name (the first pattern that fits), the star when none does. Every name is a sticker
// of Kitty Gallery; one that is gone shows as a heart (see pickable in shared/stickers.ts).
const GUESS: [RegExp, string][] = [
  [/restaurant|dinner|lunch|eating out|takeaway|fast food/i, 'burger'], [/grocer|supermarket|market/i, 'carrot'], [/dessert|sweet|cake|bakery/i, 'cake'],
  [/coffee|cafe|café|tea|drink|bar/i, 'coffee'], [/food|meal|eat/i, 'food'], [/going out|party|night|club/i, 'cheers'], [/fashion|cloth|shoe|shopping/i, 'cap'],
  [/book|library|read/i, 'book'], [/hobby|music|concert/i, 'music'], [/educat|school|course|study|tuition|uni/i, 'bulb'],
  [/merch/i, 'gift'], [/tech|phone|computer|laptop|electronic/i, 'laptop'], [/game|gaming/i, 'game'], [/nerd/i, 'game'],
  [/flight|plane|airline/i, 'plane'], [/hotel|hostel|stay|airbnb|lodg/i, 'tent'], [/vacation|holiday|trip|travel/i, 'sun'],
  [/transport|train|bus|metro|mrt|taxi|grab|uber|ticket/i, 'train'], [/car|fuel|petrol|parking/i, 'car'], [/admin|visa|fee|tax|insurance|bank/i, 'flag'], [/bill|utilit|phone plan|internet/i, 'key'],
  [/gift|present/i, 'gift'], [/house|home|rent|furnitur|haushalt/i, 'home'], [/health|doctor|medic|pharm|gym|sport|fitness/i, 'dumbbell'],
  [/pet|cat|kitty|vet/i, 'cat'], [/salary|wage|pay|income|work/i, 'gem'], [/saving|invest/i, 'trophy'], [/side gig|freelance/i, 'rocket'],
];
export const guessIcon = (name: string): string => GUESS.find(([re]) => re.test(name))?.[1] ?? 'star';
const cleanIcon = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : '');
// The sticker an entry wears: its sub-category's, else its category's, else one for its type.
export const iconOfEntry = (d: BankData, e: Pick<Entry, 'type' | 'cat' | 'sub'>): string =>
  subOf(d, e.sub)?.icon || catOf(d, e.cat)?.icon || typeOf(d, e.type)?.icon || guessIcon(typeOf(d, e.type)?.name ?? '');
const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

// ---- lookups ----
export const typeOf = (d: BankData, id: string) => d.types.find((t) => t.id === id);
export const catOf = (d: BankData, id: string) => d.cats.find((c) => c.id === id);
export const subOf = (d: BankData, id: string) => d.subs.find((s) => s.id === id);
export const entryOf = (d: BankData, id: string) => d.entries.find((e) => e.id === id);
export const typesOf = (d: BankData, kind: Kind) => d.types.filter((t) => t.kind === kind);
export const catsOf = (d: BankData, type: string) => d.cats.filter((c) => c.type === type);
export const subsOf = (d: BankData, cat: string) => d.subs.filter((s) => s.cat === cat);
// The events entries belong to, A to Z.
export const eventsOf = (d: BankData) => [...new Set(d.entries.map((e) => e.event).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// ---- money ----
// What a person typed ("12,50", "12.5", "1.234,56", "€ 40") as whole cents; null when it is not an amount above zero.
export function parseAmount(text: string): number | null {
  const s = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const last = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  let whole = s, frac = '';
  if (last >= 0) {
    const after = s.length - last - 1, seps = (s.match(/[.,]/g) ?? []).length;
    if (after === 3 && seps === 1) whole = s.replace(/[.,]/g, '');         // "1.234": a thousands mark
    else if (after > 3) return null;
    else { whole = s.slice(0, last).replace(/[.,]/g, ''); frac = s.slice(last + 1); }
  }
  const cents = Math.round((Number(whole || '0') + Number(`0.${frac || '0'}`)) * 100);
  return Number.isFinite(cents) && cents > 0 && cents <= LIMITS.cents ? cents : null;
}
const formatters = new Map<string, Intl.NumberFormat>();
const fmt = (cur: string, compact: boolean | 'whole') => {
  const key = `${cur}/${compact}`;
  let f = formatters.get(key);
  if (!f) { f = new Intl.NumberFormat('en', compact === 'whole' ? { style: 'currency', currency: cur, maximumFractionDigits: 0 } : compact ? { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 } : { style: 'currency', currency: cur }); formatters.set(key, f); }
  return f;
};
export const money = (cents: number, cur = 'EUR') => fmt(cur, false).format(cents / 100);
// "€243", "€1.2K": no decimals under a thousand
export const moneyShort = (cents: number, cur = 'EUR') => (Math.abs(cents) < 100_000 ? fmt(cur, 'whole') : fmt(cur, true)).format(cents / 100);
// "+€430.00" for income, "−€12.50" for an expense
export const signed = (e: { kind: Kind; cents: number }, cur: string) => `${e.kind === 'income' ? '+' : '−'}${money(e.cents, cur)}`;

// ---- months ----
export const monthKey = (day: string) => day.slice(0, 7);
export const nowMonth = (t = todayNum()) => dayKey(t).slice(0, 7);
export const monthNum = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
export const monthFrom = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
export const monthLabel = (m: string, long = false) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).toLocaleDateString('en', { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });

// =================== changes (each returns new data; what it is given is never changed) ===================
export interface EntryInput { kind: Kind; day: string; cents: number; type: string; cat: string; sub: string; note: string; event?: string }
// The type, category and sub-category an entry may have: the category must belong to the type, the sub-category to the category.
function fit(d: BankData, e: EntryInput): Omit<Entry, 'id'> | null {
  if (!isDay(e.day) || !Number.isInteger(e.cents) || e.cents <= 0 || e.cents > LIMITS.cents) return null;
  const t = typeOf(d, e.type);
  if (!t || t.kind !== e.kind) return null;
  const cat = catOf(d, e.cat)?.type === t.id ? e.cat : '';
  const sub = cat && subOf(d, e.sub)?.cat === cat ? e.sub : '';
  return { ...e, cat, sub, note: e.note.replace(/\s+/g, ' ').trim().slice(0, LIMITS.note), event: cleanName(e.event ?? '') };
}
export function addEntry(d: BankData, input: EntryInput): { data: BankData; entry: Entry } | null {
  const e = fit(d, input);
  if (!e || d.entries.length >= LIMITS.entries) return null;
  const entry: Entry = { id: newId(), ...e };
  return { data: { ...d, entries: [...d.entries, entry] }, entry };
}
export function editEntry(d: BankData, id: string, input: EntryInput): BankData | null {
  const e = fit(d, input);
  if (!e || !entryOf(d, id)) return null;
  return { ...d, entries: d.entries.map((x) => (x.id === id ? { id, ...e } : x)) };
}
// What to change in several entries at once: a field left out (undefined) stays as each entry has it. cat and sub: '' is none. A category or
// sub-category that no longer fits the entry's type (or category) is dropped, as when one entry is changed. An entry whose kind the type does
// not fit is left as it was.
export interface EntryPatch { note?: string; type?: string; cat?: string; sub?: string; event?: string }
export function editEntries(d: BankData, ids: Iterable<string>, p: EntryPatch): { data: BankData; changed: number } {
  const want = new Set(ids);
  let changed = 0;
  const entries = d.entries.map((x) => {
    if (!want.has(x.id)) return x;
    const { id, ...rest } = x;
    const e = fit(d, { ...rest, ...(p.note !== undefined && { note: p.note }), ...(p.type !== undefined && { type: p.type }), ...(p.cat !== undefined && { cat: p.cat }),
      ...(p.sub !== undefined && { sub: p.sub }), ...(p.event !== undefined && { event: p.event }) });
    if (!e) return x;
    changed++;
    return { id, ...e };
  });
  return { data: changed ? { ...d, entries } : d, changed };
}
export const removeEntry = (d: BankData, id: string): BankData => ({ ...d, entries: d.entries.filter((e) => e.id !== id) });
export const setCurrency = (d: BankData, cur: string): BankData => ((CURRENCIES as readonly string[]).includes(cur) ? { ...d, currency: cur } : d);

export interface TypeEdit { name: string; kind: Kind; color: string; spend: boolean; icon?: string; trip?: boolean }
// Adds a type (id null; fixedId: the id it is to have) or changes one (its kind stays). null when the name is empty or taken, or there are too many.
export function saveType(d: BankData, id: string | null, e: TypeEdit, fixedId?: string): { data: BankData; id: string } | null {
  const name = cleanName(e.name), old = id ? typeOf(d, id) : undefined;
  if (!name || (id && !old) || d.types.some((t) => t.id !== id && t.kind === (old?.kind ?? e.kind) && sameName(t.name, name))) return null;
  const color = (COLOR_NAMES as string[]).includes(e.color) ? (e.color as ColorName) : 'grey';
  if (old) return { data: { ...d, types: d.types.map((t) => (t.id === old.id ? { ...t, name, color, spend: old.kind === 'expense' && e.spend, icon: cleanIcon(e.icon) || old.icon || guessIcon(name), trip: e.trip ?? old.trip } : t)) }, id: old.id };
  if (d.types.length >= LIMITS.types) return null;
  const type: Type = { id: fixedId || newId(), name, kind: e.kind, color, spend: e.kind === 'expense' && e.spend, icon: cleanIcon(e.icon) || guessIcon(name), trip: e.trip === true };
  return { data: { ...d, types: [...d.types, type] }, id: type.id };
}
// Deletes a type with its categories; its entries move to the first other type of the same kind. null for the last type of a kind.
export function deleteType(d: BankData, id: string): BankData | null {
  const t = typeOf(d, id), home = t && d.types.find((x) => x.kind === t.kind && x.id !== id);
  if (!t || !home) return null;
  const gone = new Set(catsOf(d, id).map((c) => c.id));
  return {
    ...d, types: d.types.filter((x) => x.id !== id), cats: d.cats.filter((c) => c.type !== id), subs: d.subs.filter((s) => !gone.has(s.cat)),
    entries: d.entries.map((e) => (e.type === id ? { ...e, type: home.id, cat: '', sub: '' } : e)),
  };
}

export interface CatEdit { name: string; color: string; icon?: string; subs: { id?: string; add?: string; name: string; icon?: string }[] }
// Adds a category to a type (id null) or changes one, with its sub-categories as they are now: one without an id is new, one that is
// left out is deleted (its entries keep the category and lose the sub-category).
export function saveCat(d: BankData, type: string, id: string | null, e: CatEdit, fixedId?: string): { data: BankData; id: string } | null {
  const name = cleanName(e.name), old = id ? catOf(d, id) : undefined;
  if (!name || !typeOf(d, type) || (id && (!old || old.type !== type))) return null;
  if (d.cats.some((c) => c.id !== id && c.type === type && sameName(c.name, name))) return null;
  if (!old && d.cats.length >= LIMITS.cats) return null;
  const color = (COLOR_NAMES as string[]).includes(e.color) ? (e.color as ColorName) : 'grey';
  const cid = old?.id ?? (fixedId || newId());
  const had = new Set(subsOf(d, cid).map((s) => s.id)), seen = new Set<string>(), subs: Sub[] = [];
  for (const s of e.subs) {
    const n = cleanName(s.name);
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    const sid = (s.id && had.has(s.id) ? s.id : s.add) || newId();   // add: the id a new sub-category is to have
    subs.push({ id: sid, cat: cid, name: n, icon: cleanIcon(s.icon) || d.subs.find((x) => x.id === sid)?.icon || guessIcon(n) });
  }
  const others = d.subs.filter((s) => s.cat !== cid);
  if (others.length + subs.length > LIMITS.subs) return null;
  const kept = new Set(subs.map((s) => s.id));
  const cat: Cat = { id: cid, type, name, color, icon: cleanIcon(e.icon) || old?.icon || guessIcon(name) };
  return {
    data: {
      ...d, cats: old ? d.cats.map((c) => (c.id === cid ? cat : c)) : [...d.cats, cat], subs: [...others, ...subs],
      entries: d.entries.map((x) => (x.sub && had.has(x.sub) && !kept.has(x.sub) ? { ...x, sub: '' } : x)),
    },
    id: cid,
  };
}
export const deleteCat = (d: BankData, id: string): BankData => ({
  ...d, cats: d.cats.filter((c) => c.id !== id), subs: d.subs.filter((s) => s.cat !== id),
  entries: d.entries.map((e) => (e.cat === id ? { ...e, cat: '', sub: '' } : e)),
});

// =================== sums ===================
// The ledger as the charts see it: without the business trips (types ticked as such), which only count in the balance and in tripTotals.
export const withoutTrips = (d: BankData): BankData => (d.types.some((t) => t.trip) ? { ...d, entries: d.entries.filter((e) => !typeOf(d, e.type)?.trip) } : d);
// What the business trips cost and what came back for them. More back than spent is a surplus.
export function tripTotals(d: BankData): { count: number; spent: number; back: number; net: number } {
  let count = 0, spent = 0, back = 0;
  for (const e of d.entries) {
    if (!typeOf(d, e.type)?.trip) continue;
    count++;
    if (e.kind === 'income') back += e.cents; else spent += e.cents;
  }
  return { count, spent, back, net: back - spent };
}
export interface Slice { key: string; label: string; color: string; value: number }
export type Level = 'type' | 'cat' | 'sub';
export const sum = (list: { cents: number }[]) => list.reduce((s, e) => s + e.cents, 0);
export const ofKind = (d: BankData, kind: Kind) => d.entries.filter((e) => e.kind === kind);

// The expenses split into slices, biggest first: by type, or (Category) with each category of a type that has them its own slice, or
// (Detail) by sub-category too. An entry that has no category (or no sub-category) stays in the level above it.
export function breakdown(d: BankData, entries: Entry[], level: Level, divide = 1): Slice[] {
  const by = new Map<string, Slice>();
  for (const e of entries) {
    if (e.kind !== 'expense') continue;
    const t = typeOf(d, e.type), c = level !== 'type' ? catOf(d, e.cat) : undefined, s = level === 'sub' ? subOf(d, e.sub) : undefined;
    const pick = s && c ? { key: s.id, label: `${c.name}: ${s.name}`, color: colorOf(c.color) }
      : c ? { key: c.id, label: c.name, color: colorOf(c.color) }
      : { key: e.type, label: t?.name ?? 'Other', color: colorOf(t?.color ?? 'grey') };
    const slice = by.get(pick.key) ?? { ...pick, value: 0 };
    slice.value += e.cents / divide;
    by.set(pick.key, slice);
  }
  return [...by.values()].filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
}

// The expenses an average month is shown for: Daily expenses only (rent, saving and the rest are not part of it). A ledger whose
// Daily expenses type is gone takes the types that count as spending.
export const DAILY = 't-daily';
export function dailyEntries(d: BankData, entries: Entry[]): Entry[] {
  const ids = typeOf(d, DAILY) ? new Set([DAILY]) : new Set(d.types.filter((t) => t.spend).map((t) => t.id));
  return entries.filter((e) => e.kind === 'expense' && ids.has(e.type));
}

// The months from the first entry to the last one (just this month, when there are none): a ledger that stopped being kept
// stops there, instead of running on to today as months of nothing.
export function monthSpan(d: BankData, now = nowMonth()): string[] {
  if (!d.entries.length) return [now];
  let lo = Infinity, hi = -Infinity;
  for (const e of d.entries) { const n = monthNum(monthKey(e.day)); lo = Math.min(lo, n); hi = Math.max(hi, n); }
  return Array.from({ length: hi - lo + 1 }, (_, i) => monthFrom(lo + i));
}
export interface MonthRow { month: string; income: number; spend: number }
// Each month's income, and its spending: the expense types that count as spending (Daily expenses and Rent to begin with).
export function monthly(d: BankData, now = nowMonth()): MonthRow[] {
  const spends = new Set(d.types.filter((t) => t.spend).map((t) => t.id));
  const rows = new Map(monthSpan(d, now).map((m): [string, MonthRow] => [m, { month: m, income: 0, spend: 0 }]));
  for (const e of d.entries) {
    const r = rows.get(monthKey(e.day));
    if (!r) continue;
    if (e.kind === 'income') r.income += e.cents; else if (spends.has(e.type)) r.spend += e.cents;
  }
  return [...rows.values()];
}
// How many full months an average month is taken over: those from the first entry to the last, but not this one, which is not over yet
// (this one, while it is the only one).
export function averageMonths(d: BankData, now = nowMonth()): number {
  if (!d.entries.length) return 1;
  const months = d.entries.map((e) => monthNum(monthKey(e.day)));
  return Math.max(1, Math.min(Math.max(...months), monthNum(now) - 1) - Math.min(...months) + 1);
}

// ---- the Sankey: where the money came from and where it went ----
// Five columns, any of which can be left out (the screen lets a person choose): the income types, Income (which joins what came in to what
// went out), the expense types, the categories and the sub-categories. Columns that are shown are joined to the next one that is shown.
export type Layer = 'in' | 'hub' | 'type' | 'cat' | 'sub';
export const LAYERS: readonly Layer[] = ['in', 'hub', 'type', 'cat', 'sub'];
export const LAYER_LABEL: Record<Layer, string> = { in: 'Income type', hub: 'Income', type: 'Expense type', cat: 'Category', sub: 'Sub-category' };
export interface FlowNode { id: string; label: string; color: string; col: number; value: number }
export interface FlowLink { from: string; to: string; value: number; color: string }
export interface Flow { nodes: FlowNode[]; links: FlowLink[]; layers: Layer[] }   // layers: the columns drawn, left to right
export const LEFT_OVER = 'left-over', SHORTFALL = 'shortfall';
// What is left over after the expenses is a node of its own; when more went out than came in, the difference comes in as a "Shortfall", so
// every node adds up. An entry without a category (or sub-category) ends at the last column it has, unless that column is the first one
// shown: then it is a "No category" node of its own, so nothing is missing. Without the Income column, money in and money out are not joined.
export function flow(d: BankData, entries = d.entries, show: readonly Layer[] = LAYERS): Flow {
  const layers = LAYERS.filter((l) => show.includes(l)), col = (l: Layer) => layers.indexOf(l);
  const nodes = new Map<string, FlowNode>(), links = new Map<string, FlowLink>();
  const grey = colorOf('grey');
  const node = (id: string, label: string, color: string, l: Layer, value: number) => {
    const n = nodes.get(id);
    if (n) n.value += value; else nodes.set(id, { id, label, color, col: col(l), value });
  };
  const link = (from: string, to: string, value: number, color: string) => {
    if (!(value > 0)) return;
    const k = `${from}>${to}`, l = links.get(k);
    if (l) l.value += value; else links.set(k, { from, to, value, color });
  };
  const inc = entries.filter((e) => e.kind === 'income'), exp = entries.filter((e) => e.kind === 'expense');
  const I = sum(inc), E = sum(exp);
  const spend = (['type', 'cat', 'sub'] as const).filter((l) => layers.includes(l));   // the expense columns shown
  const hub = layers.includes('hub') ? (spend.length ? Math.max(I, E) : I) : 0;
  // the node an expense belongs to in a column (null: it has none there)
  const at = (l: 'type' | 'cat' | 'sub', e: Entry, first: boolean): { id: string; label: string; color: string } | null => {
    const t = typeOf(d, e.type), c = catOf(d, e.cat), s = subOf(d, e.sub);
    if (l === 'type') return { id: `e:${e.type}`, label: t?.name ?? 'Other', color: colorOf(t?.color ?? 'grey') };
    if (l === 'cat') return c ? { id: `c:${c.id}`, label: c.name, color: colorOf(c.color) } : first ? { id: 'c:none', label: 'No category', color: grey } : null;
    return s && c ? { id: `s:${s.id}`, label: s.name, color: colorOf(c.color) } : first ? { id: 's:none', label: 'No sub-category', color: grey } : null;
  };
  if (layers.includes('in')) {
    for (const e of inc) {
      const t = typeOf(d, e.type), color = colorOf(t?.color ?? 'grey');
      node(`i:${e.type}`, t?.name ?? 'Other', color, 'in', e.cents);
      if (hub) link(`i:${e.type}`, 'hub', e.cents, color);
    }
    if (hub && spend.length && E > I) { node(SHORTFALL, 'Shortfall', grey, 'in', E - I); link(SHORTFALL, 'hub', E - I, grey); }
  }
  if (hub) node('hub', 'Income', colorOf('ultramarine'), 'hub', hub);
  spend.forEach((l, i) => {
    const prev = spend[i - 1];
    for (const e of exp) {
      const me = at(l, e, i === 0);
      if (!me) continue;
      node(me.id, me.label, me.color, l, e.cents);
      if (prev) { const from = at(prev, e, false); if (from) link(from.id, me.id, e.cents, me.color); }
      else if (hub) link('hub', me.id, e.cents, me.color);
    }
  });
  if (hub && spend.length && I > E) { node(LEFT_OVER, 'Left over', grey, spend[0], I - E); link('hub', LEFT_OVER, I - E, grey); }
  return { nodes: [...nodes.values()], links: [...links.values()], layers };
}

// =================== reading a saved file ===================
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = LIMITS.name) => (typeof v === 'string' ? v.slice(0, max) : '');
const safeId = (v: unknown) => (typeof v === 'string' && v.length <= 40 && /^[A-Za-z0-9_-]+$/.test(v) ? v : '');
const color = (v: unknown): ColorName => ((COLOR_NAMES as string[]).includes(v as string) ? (v as ColorName) : 'grey');

export function sanitize(raw: unknown): BankData {
  const r = obj(raw), out: BankData = { v: 1, currency: (CURRENCIES as readonly string[]).includes(r.currency as string) ? (r.currency as string) : 'EUR', types: [], cats: [], subs: [], entries: [] };
  const ids = new Set<string>();
  for (const t of arr(r.types).slice(0, LIMITS.types).map(obj)) {
    const id = safeId(t.id), name = cleanName(str(t.name)), kind = t.kind === 'income' ? 'income' : t.kind === 'expense' ? 'expense' : null;
    if (!id || !name || !kind || ids.has(id)) continue;
    ids.add(id);
    out.types.push({ id, name, kind, color: color(t.color), spend: kind === 'expense' && t.spend === true, icon: cleanIcon(t.icon) || guessIcon(name), trip: t.trip === true });
  }
  if (!out.types.length) return emptyData();
  for (const kind of ['income', 'expense'] as const) {   // each kind keeps at least one type
    if (!out.types.some((t) => t.kind === kind)) out.types.push(...defaultTypes().filter((t) => t.kind === kind && !ids.has(t.id)));
  }
  const catIds = new Set<string>();
  for (const c of arr(r.cats).slice(0, LIMITS.cats).map(obj)) {
    const id = safeId(c.id), name = cleanName(str(c.name)), type = str(c.type, 40);
    if (!id || !name || catIds.has(id) || !out.types.some((t) => t.id === type)) continue;
    catIds.add(id);
    out.cats.push({ id, type, name, color: color(c.color), icon: cleanIcon(c.icon) || guessIcon(name) });
  }
  const subIds = new Set<string>();
  for (const s of arr(r.subs).slice(0, LIMITS.subs).map(obj)) {
    const id = safeId(s.id), name = cleanName(str(s.name)), cat = str(s.cat, 40);
    if (!id || !name || subIds.has(id) || !catIds.has(cat)) continue;
    subIds.add(id);
    out.subs.push({ id, cat, name, icon: cleanIcon(s.icon) || guessIcon(name) });
  }
  const seen = new Set<string>();
  for (const e of arr(r.entries).slice(0, LIMITS.entries).map(obj)) {
    const id = safeId(e.id), kind = e.kind === 'income' ? 'income' : e.kind === 'expense' ? 'expense' : null;
    const cents = typeof e.cents === 'number' && Number.isInteger(e.cents) && e.cents > 0 && e.cents <= LIMITS.cents ? e.cents : 0;
    if (!id || !kind || !cents || !isDay(e.day) || seen.has(id)) continue;
    seen.add(id);
    // an entry whose type is gone (deleted on another device) goes to the first type of its kind
    const type = out.types.find((t) => t.id === e.type && t.kind === kind) ?? out.types.find((t) => t.kind === kind)!;
    const cat = out.cats.find((c) => c.id === e.cat && c.type === type.id)?.id ?? '';
    const sub = cat ? out.subs.find((s) => s.id === e.sub && s.cat === cat)?.id ?? '' : '';
    out.entries.push({ id, kind, day: e.day as string, cents, type: type.id, cat, sub, note: str(e.note, LIMITS.note), event: cleanName(str(e.event)) });
  }
  return out;
}
