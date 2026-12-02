// Kitty Bank's entries as a CSV file, and a CSV file as entries: for a spreadsheet to come from or go back to.
//   date,kind,type,category,sub-category,amount,note,event
//   2025-08-19,expense,Daily expenses,Food,Groceries,12.50,Fairprice,Seoul 25
// Reading is forgiving: columns are found by their names (any order, any case, "what" counts as the note), the separator can be
// a comma, a semicolon or a tab, an amount can be "12,50", a date can be 2025-08-19 or 19/08/2025 (day first). A type, category or
// sub-category that does not exist yet is made. An entry already there (same day, amount, type, category, sub-category and note) is
// not added again, so reading the same file twice changes nothing.
import { LIMITS, cleanName, dayKey, guessIcon, isDay, newId, parseAmount, type BankData, type ColorName, type Entry, type Kind } from './model.ts';
import { dayOf } from '../shared/dates.ts';

const HEAD = ['date', 'kind', 'type', 'category', 'sub-category', 'amount', 'note', 'event'];
const quote = (s: string) => (/[",;\n\r\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function toCsv(d: BankData): string {
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';
  const rows = [...d.entries].sort((a, b) => a.day.localeCompare(b.day)).map((e) => [
    e.day, e.kind, name(d.types, e.type), name(d.cats, e.cat), name(d.subs, e.sub), (e.cents / 100).toFixed(2), e.note, e.event,
  ]);
  return `${[HEAD, ...rows].map((r) => r.map(quote).join(',')).join('\r\n')}\r\n`;
}

// The cells of CSV text, with quotes ("a ""quoted"" word", a cell with a line break) understood.
export function parseCsv(text: string, sep = detectSeparator(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
// The separator the first line uses most.
function detectSeparator(text: string): string {
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  return [',', ';', '\t'].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
}

// A date as the day it is: 2025-08-19, or 19/08/2025 and 19.08.2025 (day first).
export function readDate(s: string): string | null {
  const t = s.trim();
  if (isDay(t)) return t;
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  if (!m) return null;
  const day = dayKey(dayOf(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return day === `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` ? day : null;
}

const NAMES: Record<string, string> = { date: 'date', day: 'date', kind: 'kind', type: 'type', category: 'category', subcategory: 'sub', sub: 'sub', amount: 'amount', note: 'note', what: 'note', event: 'event' };
// The colours new types and categories take, in turn: the first one not used yet next to them.
const CYCLE: ColorName[] = ['sky', 'yellow', 'red', 'green', 'teal', 'orange', 'lime', 'purple', 'pink', 'mint', 'gold', 'brown'];
const nextColor = (used: string[]): ColorName => CYCLE.find((c) => !used.includes(c)) ?? CYCLE[used.length % CYCLE.length];

export interface ImportResult { data: BankData; added: number; duplicates: number; invalid: { line: number; why: string }[]; madeTypes: string[]; madeCats: number; madeSubs: number }

export function importCsv(d: BankData, text: string): ImportResult | null {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const col: Record<string, number> = {};
  rows[0].forEach((h, i) => { const n = NAMES[h.toLowerCase().replace(/[^a-z]/g, '')]; if (n && col[n] === undefined) col[n] = i; });
  if (col.date === undefined || col.amount === undefined || col.type === undefined) return null;
  const out: BankData = structuredClone(d);
  const res: ImportResult = { data: out, added: 0, duplicates: 0, invalid: [], madeTypes: [], madeCats: 0, madeSubs: 0 };
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const key = (e: { day: string; cents: number; type: string; cat: string; sub: string; note: string }) => [e.day, e.cents, e.type, e.cat, e.sub, e.note.toLowerCase()].join('|');
  const have = new Map<string, number>();
  for (const e of d.entries) have.set(key(e), (have.get(key(e)) ?? 0) + 1);

  rows.slice(1).forEach((r, i) => {
    const line = i + 2, cell = (n: string) => (col[n] === undefined ? '' : (r[col[n]] ?? '').trim());
    const day = readDate(cell('date')), cents = parseAmount(cell('amount')), typeName = cleanName(cell('type'));
    if (!day) return void res.invalid.push({ line, why: `"${cell('date')}" is not a date` });
    if (!cents) return void res.invalid.push({ line, why: `"${cell('amount')}" is not an amount above zero` });
    if (!typeName) return void res.invalid.push({ line, why: 'no type' });
    const asked = cell('kind').toLowerCase();
    let type = out.types.find((t) => same(t.name, typeName) && (!asked || t.kind === asked));
    if (!type) {
      const kind: Kind = asked === 'income' ? 'income' : asked === 'expense' ? 'expense' : 'expense';
      if (out.types.length >= LIMITS.types) return void res.invalid.push({ line, why: 'too many types' });
      type = { id: newId(), name: typeName, kind, color: kind === 'income' ? 'ultramarine' : nextColor(out.types.filter((t) => t.kind === kind).map((t) => t.color)), spend: false, icon: guessIcon(typeName), trip: false };
      out.types.push(type);
      res.madeTypes.push(typeName);
    }
    let cat = '', sub = '';
    const catName = cleanName(cell('category'));
    if (catName) {
      let c = out.cats.find((x) => x.type === type!.id && same(x.name, catName));
      if (!c && out.cats.length < LIMITS.cats) {
        c = { id: newId(), type: type.id, name: catName, color: nextColor(out.cats.filter((x) => x.type === type!.id).map((x) => x.color)), icon: guessIcon(catName) };
        out.cats.push(c); res.madeCats++;
      }
      if (c) {
        cat = c.id;
        const subName = cleanName(cell('sub'));
        if (subName) {
          let s = out.subs.find((x) => x.cat === c!.id && same(x.name, subName));
          if (!s && out.subs.length < LIMITS.subs) { s = { id: newId(), cat: c.id, name: subName, icon: guessIcon(subName) }; out.subs.push(s); res.madeSubs++; }
          if (s) sub = s.id;
        }
      }
    }
    const entry: Omit<Entry, 'id'> = { kind: type.kind, day, cents, type: type.id, cat, sub, note: cell('note').replace(/\s+/g, ' ').slice(0, LIMITS.note), event: cleanName(cell('event')) };
    const k = key(entry), n = have.get(k) ?? 0;
    if (n > 0) { have.set(k, n - 1); res.duplicates++; return; }
    if (out.entries.length >= LIMITS.entries) return void res.invalid.push({ line, why: 'too many entries' });
    out.entries.push({ id: newId(), ...entry });
    res.added++;
  });
  return res;
}
