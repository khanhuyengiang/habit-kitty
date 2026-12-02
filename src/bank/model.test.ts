import { describe, expect, it } from 'vitest';
import {
  addEntry, averageMonths, editEntries, breakdown, deleteCat, deleteType, editEntry, emptyData, flow, monthly, parseAmount, sanitize, saveCat, saveType, subsOf, type BankData, type EntryInput,
} from './model.ts';
import * as m from './model.ts';
import { donutSvg, lineSvg, sankeySvg } from './charts.ts';

const exp = (day: string, cents: number, type: string, cat = '', sub = ''): EntryInput => ({ kind: 'expense', day, cents, type, cat, sub, note: '' });
const inc = (day: string, cents: number, type = 't-salary'): EntryInput => ({ kind: 'income', day, cents, type, cat: '', sub: '', note: '' });
const fill = (inputs: EntryInput[]): BankData => inputs.reduce((d, i) => { const r = addEntry(d, i); if (!r) throw new Error('rejected'); return r.data; }, emptyData());

describe('a new Kitty Bank', () => {
  it('starts with the types, categories and sub-categories asked for', () => {
    const d = emptyData();
    expect(d.types.filter((t) => t.kind === 'income').map((t) => t.name)).toEqual(['Salary', 'Gift', 'Side gig']);
    expect(d.types.filter((t) => t.kind === 'expense').map((t) => t.name)).toEqual(['Residuals', 'Rent', 'Daily expenses', 'Saving']);
    expect(d.cats.map((c) => c.name)).toEqual(['Hobby', 'Education', 'Food', 'Nerd', 'Vacation', 'Gift', 'Bills', 'Haushaltwaren']);
    expect(subsOf(d, 'c-food').map((s) => s.name)).toEqual(['Restaurant', 'Groceries', 'Desserts']);
    expect(subsOf(d, 'c-bills').map((s) => s.name)).toEqual(['Transport', 'Admin']);
  });
  it('survives being read back', () => {
    const d = fill([exp('2026-11-03', 1250, 't-daily', 'c-food', 's-food-groceries')]);
    expect(sanitize(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(sanitize('nonsense')).toEqual(emptyData());
  });
});

describe('amounts', () => {
  it('reads what people type', () => {
    expect(parseAmount('12,50')).toBe(1250);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('€ 40')).toBe(4000);
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1,234.56')).toBe(123456);
    expect(parseAmount('1.234')).toBe(123400);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1.2345')).toBeNull();
  });
});

describe('entries', () => {
  it('keeps a category only inside its type, and a sub-category only inside its category', () => {
    const d = emptyData();
    const a = addEntry(d, exp('2026-11-03', 500, 't-rent', 'c-food', 's-food-groceries'))!.entry;
    expect([a.cat, a.sub]).toEqual(['', '']);
    const b = addEntry(d, exp('2026-11-03', 500, 't-daily', 'c-food', 's-hobby-fashion'))!.entry;
    expect([b.cat, b.sub]).toEqual(['c-food', '']);
  });
  it('refuses a type of the other kind, a bad date and a zero amount', () => {
    const d = emptyData();
    expect(addEntry(d, exp('2026-11-03', 500, 't-salary'))).toBeNull();
    expect(addEntry(d, exp('2026-13-03', 500, 't-rent'))).toBeNull();
    expect(addEntry(d, exp('2026-11-03', 0, 't-rent'))).toBeNull();
  });
  it('changes one without touching the data it was given', () => {
    const r = addEntry(emptyData(), exp('2026-11-03', 500, 't-rent'))!;
    const next = editEntry(r.data, r.entry.id, exp('2026-11-04', 700, 't-daily'))!;
    expect(next.entries[0]).toMatchObject({ day: '2026-11-04', cents: 700, type: 't-daily' });
    expect(r.data.entries[0].cents).toBe(500);
  });
});

describe('types and categories', () => {
  it('adds, renames and refuses a name that is taken', () => {
    const d = emptyData();
    const added = saveType(d, null, { name: 'Pocket money', kind: 'income', color: 'mint', spend: false })!;
    expect(added.data.types.some((t) => t.name === 'Pocket money')).toBe(true);
    expect(saveType(added.data, null, { name: ' salary ', kind: 'income', color: 'mint', spend: false })).toBeNull();
    expect(saveType(added.data, null, { name: 'Salary', kind: 'expense', color: 'mint', spend: true })).not.toBeNull();   // another kind: fine
  });
  it('moves the entries of a deleted type to another of its kind, without their category', () => {
    const d = fill([exp('2026-11-03', 500, 't-daily', 'c-food', 's-food-groceries')]);
    const next = deleteType(d, 't-daily')!;
    expect(next.entries[0]).toMatchObject({ type: 't-residual', cat: '', sub: '' });
    expect(next.cats.some((c) => c.type === 't-daily')).toBe(false);
    expect(next.subs.some((s) => s.cat === 'c-food')).toBe(false);
  });
  it('keeps the last type of a kind', () => {
    let d = emptyData();
    for (const id of ['t-salary', 't-gift']) d = deleteType(d, id)!;
    expect(deleteType(d, 't-side')).toBeNull();
  });
  it('edits sub-categories in one go and keeps the entries of those that stay', () => {
    const d = fill([exp('2026-11-03', 500, 't-daily', 'c-food', 's-food-groceries'), exp('2026-11-03', 700, 't-daily', 'c-food', 's-food-desserts')]);
    const r = saveCat(d, 't-daily', 'c-food', { name: 'Food', color: 'red', subs: [{ id: 's-food-groceries', name: 'Supermarket' }, { name: 'Takeaway' }] })!;
    expect(subsOf(r.data, 'c-food').map((s) => s.name)).toEqual(['Supermarket', 'Takeaway']);
    expect(r.data.entries.map((e) => e.sub)).toEqual(['s-food-groceries', '']);   // Desserts is gone
  });
  it('deletes a category and leaves its entries without one', () => {
    const d = fill([exp('2026-11-03', 500, 't-daily', 'c-food', 's-food-groceries')]);
    expect(deleteCat(d, 'c-food').entries[0]).toMatchObject({ type: 't-daily', cat: '', sub: '' });
  });
  it('puts an entry of a type that is gone into the first of its kind when read', () => {
    const d = fill([inc('2026-11-01', 1000)]);
    d.entries[0].type = 'gone';
    expect(sanitize(d).entries[0].type).toBe('t-salary');
  });
});

describe('the numbers behind the charts', () => {
  const d = fill([
    inc('2026-09-01', 200_000), inc('2026-10-01', 200_000, 't-side'), inc('2026-11-01', 50_000, 't-gift'),
    exp('2026-09-02', 70_000, 't-rent'), exp('2026-10-02', 70_000, 't-rent'), exp('2026-11-02', 70_000, 't-rent'),
    exp('2026-09-05', 10_000, 't-daily', 'c-food', 's-food-groceries'), exp('2026-10-05', 30_000, 't-daily', 'c-food'), exp('2026-11-05', 20_000, 't-daily', 'c-nerd', 's-nerd-game'),
    exp('2026-10-09', 40_000, 't-saving'),
  ]);
  it('breaks the expenses down by type, category and sub-category', () => {
    const all = d.entries;
    expect(breakdown(d, all, 'type').map((s) => [s.label, s.value])).toEqual([['Rent', 210_000], ['Daily expenses', 60_000], ['Saving', 40_000]].map(([l, v]) => [l, v] as [string, number]).sort((a, b) => b[1] - a[1]));
    const cat = breakdown(d, all, 'cat');
    expect(cat.find((s) => s.label === 'Food')!.value).toBe(40_000);
    expect(cat.find((s) => s.label === 'Daily expenses')).toBeUndefined();   // all of it has a category
    const sub = breakdown(d, all, 'sub');
    expect(sub.find((s) => s.label === 'Food: Groceries')!.value).toBe(10_000);
    expect(sub.find((s) => s.label === 'Food')!.value).toBe(30_000);          // the one without a sub-category
    expect(breakdown(d, all, 'type', 2).find((s) => s.label === 'Rent')!.value).toBe(105_000);
  });
  it('totals income and spending by month; Saving is not spending', () => {
    const m = monthly(d, '2026-11');
    expect(m.map((r) => r.month)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(m.map((r) => r.income)).toEqual([200_000, 200_000, 50_000]);
    expect(m.map((r) => r.spend)).toEqual([80_000, 100_000, 90_000]);
  });
  it('fills months with nothing in them', () => {
    const e = fill([inc('2026-06-01', 100), inc('2026-09-01', 100)]);
    expect(monthly(e, '2026-09').map((r) => r.income)).toEqual([100, 0, 0, 100]);
  });
  it('averages over the full months before this one', () => {
    expect(averageMonths(d, '2026-11')).toBe(2);
    expect(averageMonths(fill([inc('2026-11-01', 100)]), '2026-11')).toBe(1);
    expect(averageMonths(emptyData(), '2026-11')).toBe(1);
    expect(averageMonths(fill([inc('2025-06-01', 100), inc('2025-08-19', 100)]), '2026-11')).toBe(3);   // a ledger that stopped in August ends there
  });
  it('stops the months at the last entry', () => {
    const e = fill([inc('2025-06-01', 100), inc('2025-08-19', 100)]);
    expect(monthly(e, '2026-11').map((r) => r.month)).toEqual(['2025-06', '2025-07', '2025-08']);
  });
  it('adds up in the Sankey: every node takes in what it gives out', () => {
    const f = flow(d);
    const into = (id: string) => f.links.filter((l) => l.to === id).reduce((s, l) => s + l.value, 0);
    const out = (id: string) => f.links.filter((l) => l.from === id).reduce((s, l) => s + l.value, 0);
    const hub = f.nodes.find((n) => n.id === 'hub')!;
    expect(hub.value).toBe(450_000);
    expect(into('hub')).toBe(450_000);
    expect(out('hub')).toBe(450_000);                       // 310,000 spent + 140,000 left over
    expect(f.nodes.find((n) => n.id === 'left-over')!.value).toBe(140_000);
    expect(into('e:t-daily')).toBe(60_000);
    expect(out('e:t-daily')).toBe(60_000);                  // categories take it all
    expect(into('c:c-food')).toBe(40_000);
    expect(out('c:c-food')).toBe(10_000);                   // one entry has a sub-category
  });
  it('shows a shortfall when more went out than came in', () => {
    const e = fill([inc('2026-11-01', 1000), exp('2026-11-02', 1500, 't-rent')]);
    const f = flow(e);
    expect(f.nodes.find((n) => n.id === 'shortfall')!.value).toBe(500);
    expect(f.nodes.find((n) => n.id === 'hub')!.value).toBe(1500);
  });
  it('has nothing to flow without entries', () => { expect(flow(emptyData()).nodes).toEqual([]); });
  it('shows only the columns that were chosen', () => {
    const cols = (...l: m.Layer[]) => flow(d, d.entries, l);
    const f = cols('type', 'cat');
    expect(f.layers).toEqual(['type', 'cat']);
    expect(f.nodes.some((n) => n.id === 'hub' || n.id.startsWith('i:') || n.id.startsWith('s:') || n.id === 'left-over')).toBe(false);
    expect(f.nodes.find((n) => n.id === 'e:t-daily')).toMatchObject({ col: 0, value: 60_000 });
    expect(f.nodes.find((n) => n.id === 'c:c-food')).toMatchObject({ col: 1, value: 40_000 });
    expect(f.links.some((l) => l.from === 'e:t-daily' && l.to === 'c:c-food' && l.value === 40_000)).toBe(true);
    const sub = cols('type', 'sub');                          // a column in between is skipped, and still joined
    expect(sub.links.find((l) => l.from === 'e:t-daily' && l.to === 's:s-food-groceries')?.value).toBe(10_000);
    expect(cols('in', 'hub').nodes.find((n) => n.id === 'hub')!.value).toBe(m.sum(m.ofKind(d, 'income')));   // no expense column: no left over
    expect(cols('in', 'hub').nodes.some((n) => n.id === 'left-over' || n.id === 'shortfall')).toBe(false);
    expect(flow(d, d.entries, [...m.LAYERS]).layers).toEqual([...m.LAYERS]);
  });
  it('shows a single column as the things it holds, and what has no category as a node of its own', () => {
    const e = fill([exp('2026-11-02', 700, 't-daily', 'c-food'), exp('2026-11-03', 300, 't-daily')]);
    const f = flow(e, e.entries, ['cat']);
    expect(f.links).toEqual([]);
    expect(f.nodes.map((n) => [n.label, n.value]).sort()).toEqual([['Food', 700], ['No category', 300]]);
    expect(sankeySvg(f, 'EUR')).toContain('<rect');
    expect(flow(e, e.entries, ['type', 'cat']).nodes.some((n) => n.id === 'c:none')).toBe(false);   // under a type it stays at the type
  });  it('draws the charts', () => {
    expect(sankeySvg(flow(d), 'EUR')).toMatch(/^<svg.*<path.*<rect.*<\/svg>$/s);
    expect(sankeySvg(flow(emptyData()), 'EUR')).toBe('');
    expect(lineSvg(monthly(d, '2026-11'), 'EUR')).toContain('<polyline');
    expect(lineSvg(monthly(emptyData(), '2026-11'), 'EUR')).toContain('<svg');
    expect(donutSvg(breakdown(d, d.entries, 'type'), '€3.1k', 'EUR').match(/<path/g)).toHaveLength(3);
    expect(donutSvg(breakdown(fill([exp('2026-11-02', 100, 't-rent')]), [{ ...fill([exp('2026-11-02', 100, 't-rent')]).entries[0] }], 'type'), 'x', 'EUR')).toContain('<circle');
  });
});

describe('pictures', () => {
  it('guesses a sticker from the name, the star when it cannot', () => {
    expect(m.guessIcon('Restaurant')).toBe('burger');
    expect(m.guessIcon('Flight')).toBe('plane');
    expect(m.guessIcon('Zzyzx')).toBe('star');
  });
  it('gives the starting categories and sub-categories a picture', () => {
    const d = m.emptyData();
    expect(d.cats.every((c) => c.icon)).toBe(true);
    expect(d.subs.every((s) => s.icon)).toBe(true);
  });
  it('fills a picture into data saved before pictures', () => {
    const raw = JSON.parse(JSON.stringify(m.emptyData()));
    for (const c of raw.cats) delete c.icon;
    for (const s of raw.subs) delete s.icon;
    const d = m.sanitize(raw);
    expect(d.cats.every((c) => c.icon)).toBe(true);
    expect(d.subs.find((s) => s.name === 'Flight')!.icon).toBe('plane');
  });
  it('lets a type have a picture of its own, and keeps it', () => {
    let d = m.emptyData();
    expect(d.types.every((t) => t.icon)).toBe(true);
    expect(m.typeOf(d, 't-saving')!.icon).toBe('trophy');
    d = m.saveType(d, 't-saving', { name: 'Saving', kind: 'expense', color: 'green', spend: false, icon: 'cake' })!.data;
    expect(m.typeOf(d, 't-saving')!.icon).toBe('cake');
    d = m.saveType(d, 't-saving', { name: 'Saving', kind: 'expense', color: 'green', spend: false })!.data;   // not sent: kept
    expect(m.typeOf(d, 't-saving')!.icon).toBe('cake');
    expect(m.iconOfEntry(d, { type: 't-saving', cat: '', sub: '' })).toBe('cake');                              // an entry with no category wears it
    expect(m.sanitize(JSON.parse(JSON.stringify(d))).types.find((t) => t.id === 't-saving')!.icon).toBe('cake');
    const raw = JSON.parse(JSON.stringify(m.emptyData()));
    for (const t of raw.types) delete t.icon;                                                                    // data saved before type pictures
    expect(m.sanitize(raw).types.find((t) => t.id === 't-rent')!.icon).toBe('home');
  });
  it('shows an entry with its sub-category picture, else its category picture', () => {
    let d = m.emptyData();
    const food = d.cats.find((c) => c.name === 'Food')!, groceries = d.subs.find((s) => s.name === 'Groceries')!;
    expect(m.iconOfEntry(d, { type: 't-daily', cat: food.id, sub: groceries.id })).toBe(groceries.icon);
    expect(m.iconOfEntry(d, { type: 't-daily', cat: food.id, sub: '' })).toBe(food.icon);
    const r = m.saveCat(d, 't-daily', food.id, { name: 'Food', color: 'red', icon: 'cake', subs: [{ id: groceries.id, name: 'Groceries', icon: 'apple' }] })!;
    d = r.data;
    expect(m.catOf(d, food.id)!.icon).toBe('cake');
    expect(m.subOf(d, groceries.id)!.icon).toBe('apple');
  });
  it('keeps a picture when a category is saved without one', () => {
    const d = m.emptyData(), food = d.cats.find((c) => c.name === 'Food')!;
    expect(m.catOf(m.saveCat(d, 't-daily', food.id, { name: 'Food 2', color: 'red', subs: [] })!.data, food.id)!.icon).toBe(food.icon);
  });
});

describe('the average month', () => {
  it('is Daily expenses only', () => {
    let d = m.emptyData();
    for (const [type, cents] of [['t-daily', 1000], ['t-rent', 50000], ['t-saving', 20000]] as const) d = m.addEntry(d, { kind: 'expense', day: '2026-01-05', cents, type, cat: '', sub: '', note: '' })!.data;
    expect(m.dailyEntries(d, d.entries).map((e) => e.cents)).toEqual([1000]);
  });
  it('falls back to the spending types when the ledger has no Daily expenses type', () => {
    let d = m.emptyData();
    d = m.deleteType(d, 't-daily')!;
    d = m.addEntry(d, { kind: 'expense', day: '2026-01-05', cents: 700, type: 't-rent', cat: '', sub: '', note: '' })!.data;
    expect(m.dailyEntries(d, d.entries)).toHaveLength(1);
  });
});

describe('changing several entries at once', () => {
  const d0 = fill([
    { ...exp('2026-11-01', 100, 't-daily', 'c-food', 's-food-groceries'), note: 'A' },
    { ...exp('2026-11-02', 200, 't-daily', 'c-hobby'), note: 'B' },
    { ...inc('2026-11-03', 300), note: 'S' },
  ]);
  const [a, b, s] = d0.entries;
  it('changes only what was given: a new category for both keeps their titles', () => {
    const r = editEntries(d0, [a.id, b.id], { cat: 'c-nerd' });
    expect(r.changed).toBe(2);
    expect(r.data.entries.map((e) => [e.note, e.cat, e.sub])).toEqual([['A', 'c-nerd', ''], ['B', 'c-nerd', ''], ['S', '', '']]);   // A's sub-category no longer fits
  });
  it('a new title for both keeps their categories', () => {
    const r = editEntries(d0, [a.id, b.id], { note: 'C' });
    expect(r.data.entries.map((e) => [e.note, e.cat])).toEqual([['C', 'c-food'], ['C', 'c-hobby'], ['S', '']]);
    expect(r.data.entries[0].sub).toBe('s-food-groceries');
  });
  it('can clear a category, and drops one that does not fit a new type; leaves other entries and the wrong kind alone', () => {
    expect(editEntries(d0, [a.id], { cat: '' }).data.entries[0]).toMatchObject({ cat: '', sub: '' });
    expect(editEntries(d0, [a.id], { type: 't-rent' }).data.entries[0]).toMatchObject({ type: 't-rent', cat: '', sub: '' });
    const r = editEntries(d0, [a.id, s.id], { type: 't-rent' });   // an income cannot become Rent
    expect(r.changed).toBe(1);
    expect(r.data.entries[2]).toEqual(s);
    expect(editEntries(d0, [a.id], {}).data).toEqual(d0);
  });
});

describe('business trips', () => {
  const base = () => {
    let d = fill([exp('2026-11-01', 1000, 't-daily'), inc('2026-11-02', 5000)]);
    d = saveType(d, null, { name: 'Business trip', kind: 'expense', color: 'orange', spend: false, trip: true })!.data;
    const out = d.types.find((t) => t.name === 'Business trip')!;
    d = saveType(d, null, { name: 'Business trip', kind: 'income', color: 'teal', spend: false, trip: true })!.data;
    const back = d.types.find((t) => t.name === 'Business trip' && t.kind === 'income')!;
    return { d, out, back };
  };
  it('counts in the list and the balance, but not in the charts', () => {
    let { d, out, back } = base();
    d = addEntry(d, exp('2026-11-03', 30_000, out.id))!.data;
    d = addEntry(d, inc('2026-11-04', 35_000, back.id))!.data;
    const w = m.withoutTrips(d);
    expect(d.entries).toHaveLength(4);
    expect(w.entries).toHaveLength(2);
    expect(m.sum(m.ofKind(w, 'income'))).toBe(5000);
    expect(flow(w, w.entries).nodes.some((n) => n.label === 'Business trip')).toBe(false);
    expect(monthly(w, '2026-11')[0]).toMatchObject({ income: 5000, spend: 1000 });
    expect(m.sum(m.ofKind(d, 'income')) - m.sum(m.ofKind(d, 'expense'))).toBe(5000 + 35_000 - 1000 - 30_000);   // the balance has them all
  });
  it('adds up what was spent and what came back: a surplus when more came back', () => {
    let { d, out, back } = base();
    expect(m.tripTotals(d).count).toBe(0);
    d = addEntry(d, exp('2026-11-03', 30_000, out.id))!.data;
    d = addEntry(d, inc('2026-11-04', 35_000, back.id))!.data;
    expect(m.tripTotals(d)).toEqual({ count: 2, spent: 30_000, back: 35_000, net: 5000 });
  });
  it('keeps the flag when read back, and when the type is changed without it', () => {
    const { d, out } = base();
    expect(sanitize(JSON.parse(JSON.stringify(d))).types.find((t) => t.id === out.id)!.trip).toBe(true);
    expect(saveType(d, out.id, { name: 'Trips', kind: 'expense', color: 'orange', spend: false })!.data.types.find((t) => t.id === out.id)!.trip).toBe(true);
    expect(saveType(d, out.id, { name: 'Trips', kind: 'expense', color: 'orange', spend: false, trip: false })!.data.types.find((t) => t.id === out.id)!.trip).toBe(false);
  });
});
