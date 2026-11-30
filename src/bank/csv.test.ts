import { describe, expect, it } from 'vitest';
import { importCsv, parseCsv, readDate, toCsv } from './csv.ts';
import { addEntry, emptyData, sanitize, subsOf } from './model.ts';

const HEAD = 'date,kind,type,category,sub-category,amount,note,event';

describe('reading CSV text', () => {
  it('understands quotes, doubled quotes and line breaks inside a cell', () => {
    expect(parseCsv('a,"b, c","say ""hi""","x\ny"\r\n1,2,3,4\r\n')).toEqual([['a', 'b, c', 'say "hi"', 'x\ny'], ['1', '2', '3', '4']]);
  });
  it('finds the separator: comma, semicolon or tab, and ignores a byte-order mark and blank lines', () => {
    expect(parseCsv('﻿a;b\n\n1,5;2\n')).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('reads dates', () => {
    expect(readDate('2025-08-19')).toBe('2025-08-19');
    expect(readDate('19/08/2025')).toBe('2025-08-19');
    expect(readDate('9.8.2025')).toBe('2025-08-09');
    expect(readDate('31/02/2025')).toBeNull();
    expect(readDate('soon')).toBeNull();
  });
});

describe('importing entries', () => {
  it('files entries under the types, categories and sub-categories that exist, and makes the ones that do not', () => {
    const r = importCsv(emptyData(), `${HEAD}
2025-08-19,expense,Daily expenses,Food,Groceries,12.50,Fairprice,Seoul 25
2025-08-18,expense,daily expenses,Food,Takeaway,"1,20",Bun,
2025-08-17,income,Salary,,,3000,,
2025-08-16,expense,Investment,,,500,,`)!;
    expect(r.added).toBe(4);
    const d = r.data, byNote = (n: string) => d.entries.find((e) => e.note === n)!;
    expect(byNote('Fairprice')).toMatchObject({ type: 't-daily', cat: 'c-food', sub: 's-food-groceries', cents: 1250, event: 'Seoul 25', kind: 'expense' });
    expect(byNote('Bun').cents).toBe(120);
    expect(subsOf(d, 'c-food').map((s) => s.name)).toContain('Takeaway');
    expect(r.madeSubs).toBe(1);
    expect(r.madeTypes).toEqual(['Investment']);
    const inv = d.types.find((t) => t.name === 'Investment')!;
    expect(inv).toMatchObject({ kind: 'expense', spend: false });
    expect(d.entries.find((e) => e.type === inv.id)).toBeTruthy();
    expect(d.entries.find((e) => e.kind === 'income')!.type).toBe('t-salary');
    expect(sanitize(JSON.parse(JSON.stringify(d)))).toEqual(d);   // what it makes is valid
  });
  it('works out income from a type that is one, and needs no kind column', () => {
    const r = importCsv(emptyData(), 'Date;Type;Amount;What\n01.07.2025;Gift;50,00;Birthday')!;
    expect(r.data.entries[0]).toMatchObject({ kind: 'income', type: 't-gift', cents: 5000, note: 'Birthday' });
  });
  it('leaves out rows it cannot read, and says which', () => {
    const r = importCsv(emptyData(), `${HEAD}\nnot a date,expense,Rent,,,5,,\n2025-08-01,expense,Rent,,,0,,\n2025-08-01,expense,,,,5,,\n2025-08-01,expense,Rent,,,5,ok,`)!;
    expect(r.added).toBe(1);
    expect(r.invalid.map((x) => x.line)).toEqual([2, 3, 4]);
  });
  it('is not a Kitty Bank file without date, type and amount columns', () => {
    expect(importCsv(emptyData(), 'a,b\n1,2')).toBeNull();
    expect(importCsv(emptyData(), '')).toBeNull();
  });
  it('adds nothing the second time, but keeps two real entries that look the same', () => {
    const text = `${HEAD}\n2025-08-19,expense,Rent,,,5,coffee,\n2025-08-19,expense,Rent,,,5,coffee,`;
    const once = importCsv(emptyData(), text)!;
    expect(once.added).toBe(2);
    const twice = importCsv(once.data, text)!;
    expect([twice.added, twice.duplicates]).toEqual([0, 2]);
    expect(twice.data.entries).toHaveLength(2);
  });
});

describe('exporting entries', () => {
  it('writes a file that reads back as the same entries', () => {
    const d = addEntry(addEntry(emptyData(), { kind: 'expense', day: '2025-08-19', cents: 1250, type: 't-daily', cat: 'c-food', sub: 's-food-groceries', note: 'Fairprice, "big" shop', event: 'Seoul 25' })!.data,
      { kind: 'income', day: '2025-08-01', cents: 300_000, type: 't-salary', cat: '', sub: '', note: '' })!.data;
    const back = importCsv(emptyData(), toCsv(d))!;
    expect(back.invalid).toEqual([]);
    const strip = (x: typeof d) => x.entries.map(({ id: _id, ...e }) => e).sort((a, b) => a.day.localeCompare(b.day));
    expect(strip(back.data)).toEqual(strip(d));
  });
});
