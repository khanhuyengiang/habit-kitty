import { describe, expect, it } from 'vitest';
import { addBook, bookOf, deleteCatAll, deleteTypeAll, emptyFile, deleteBook, renameBook, sanitizeFile, saveCatAll, saveTypeAll, setArchived, withData } from './books.ts';
import { addEntry, catsOf, emptyData, saveType, subsOf, typeOf } from './model.ts';

describe('ledgers', () => {
  it('starts with one, Main', () => {
    const f = emptyFile();
    expect(f.books.map((b) => b.name)).toEqual(['Main']);
  });
  it('adds a ledger with its own currency and no entries, and refuses a name that is taken', () => {
    let f = emptyFile();
    f = withData(f, 'main', addEntry(f.books[0].data, { kind: 'expense', day: '2026-11-02', cents: 100, type: 't-rent', cat: '', sub: '', note: '' })!.data);
    const r = addBook(f, 'Singapore', 'SGD')!;
    const sg = r.file.books.find((b) => b.id === r.id)!;
    expect([sg.name, sg.data.currency, sg.data.entries.length]).toEqual(['Singapore', 'SGD', 0]);
    expect(r.file.books[0].data.entries).toHaveLength(1);   // the other ledger is as it was
    expect(addBook(r.file, ' singapore ', 'EUR')).toBeNull();
    expect(addBook(r.file, '', 'EUR')).toBeNull();
  });
  it('can start from another ledger\'s types and categories, without copying its entries, and the copy is its own', () => {
    let f = emptyFile();
    f = withData(f, 'main', saveType(f.books[0].data, null, { name: 'Pocket money', kind: 'income', color: 'mint', spend: false })!.data);
    f = withData(f, 'main', addEntry(f.books[0].data, { kind: 'income', day: '2026-11-02', cents: 100, type: 't-salary', cat: '', sub: '', note: '' })!.data);
    const r = addBook(f, 'Germany', 'EUR', f.books[0].data)!, de = r.file.books[1].data;
    expect(de.types.some((t) => t.name === 'Pocket money')).toBe(true);
    expect(de.entries).toEqual([]);
    expect(de.cats.length).toBe(f.books[0].data.cats.length);
    expect(f.books[0].data.entries).toHaveLength(1);
  });
  it('limits how many there are', () => {
    let f = emptyFile();
    for (let i = 0; i < 9; i++) f = addBook(f, `Book ${i}`, 'EUR')!.file;
    expect(f.books).toHaveLength(10);
    expect(addBook(f, 'One more', 'EUR')).toBeNull();
  });
  it('renames and deletes, but keeps the last one', () => {
    const r = addBook(emptyFile(), 'Singapore', 'SGD')!;
    expect(renameBook(r.file, r.id, 'Main')).toBeNull();
    expect(renameBook(r.file, r.id, 'SG')!.books[1].name).toBe('SG');
    const one = deleteBook(r.file, r.id)!;
    expect(one.books.map((b) => b.id)).toEqual(['main']);
    expect(deleteBook(one, 'main')).toBeNull();
  });
});

describe('archiving', () => {
  it('archives a ledger and brings it back, leaving its data and the other ledgers alone', () => {
    const r = addBook(emptyFile(), 'Singapore', 'SGD')!;
    const a = setArchived(r.file, r.id, true)!;
    expect(a.books.map((b) => !!b.archived)).toEqual([false, true]);
    expect(a.books[1].data).toEqual(r.file.books[1].data);
    expect(setArchived(a, r.id, false)).toEqual(r.file);   // back exactly as it was
    expect(setArchived(a, 'nope', true)).toBeNull();
  });
  it('is kept when the file is read back, and nothing else is read as archived', () => {
    const r = addBook(emptyFile(), 'Singapore', 'SGD')!;
    const a = setArchived(r.file, r.id, true)!;
    expect(sanitizeFile(JSON.parse(JSON.stringify(a)))).toEqual(a);
    expect(sanitizeFile({ v: 2, books: [{ id: 'a', name: 'X', archived: 'yes', data: {} }] }).books[0].archived).toBeUndefined();
  });
});

describe('reading a saved file', () => {
  it('turns data from before ledgers into the Main ledger', () => {
    const old = addEntry(emptyData(), { kind: 'income', day: '2026-11-01', cents: 100, type: 't-salary', cat: '', sub: '', note: '' })!.data;
    const f = sanitizeFile(JSON.parse(JSON.stringify(old)));
    expect(f.books.map((b) => b.id)).toEqual(['main']);
    expect(f.books[0].data).toEqual(old);
  });
  it('survives being read back, and mends bad ones', () => {
    const r = addBook(emptyFile(), 'Singapore', 'SGD')!;
    expect(sanitizeFile(JSON.parse(JSON.stringify(r.file)))).toEqual(r.file);
    expect(sanitizeFile('nonsense')).toEqual(emptyFile());
    expect(sanitizeFile({ v: 2, books: [] })).toEqual(emptyFile());
    const dup = sanitizeFile({ v: 2, books: [{ id: 'a', name: 'X', data: {} }, { id: 'a', name: 'Y', data: {} }, { id: 'b', name: 'x', data: {} }] });
    expect(dup.books.map((b) => [b.id, b.name])).toEqual([['a', 'X'], ['b', 'x 2']]);
  });
});

describe('types, categories and sub-categories across ledgers', () => {
  const two = () => {
    const f = emptyFile(), r = addBook(f, 'Germany', 'EUR', f.books[0].data)!;
    return { file: r.file, de: r.id };
  };
  it('changes a type, a category and its sub-categories in every ledger, unless it is for this one only', () => {
    const { file, de } = two();
    const t = saveTypeAll(file, 'main', 't-rent', { name: 'Housing', kind: 'expense', color: 'orange', spend: true, icon: 'home' }, false)!;
    expect(typeOf(bookOf(t.file, de)!.data, 't-rent')).toMatchObject({ name: 'Housing', color: 'orange' });
    const only = saveTypeAll(file, 'main', 't-rent', { name: 'Housing', kind: 'expense', color: 'orange', spend: true }, true)!;
    expect(typeOf(bookOf(only.file, de)!.data, 't-rent')!.name).toBe('Rent');
    const c = saveCatAll(file, 'main', 't-daily', 'c-food', { name: 'Eating', color: 'red', subs: [{ id: 's-food-groceries', name: 'Shops' }, { name: 'Snacks' }] }, false)!;
    const there = bookOf(c.file, de)!.data;
    expect(catsOf(there, 't-daily').find((x) => x.id === 'c-food')!.name).toBe('Eating');
    expect(subsOf(there, 'c-food').map((x) => x.name)).toEqual(['Shops', 'Snacks']);   // renamed, added, and Restaurant and Desserts deleted
    expect(subsOf(bookOf(c.file, 'main')!.data, 'c-food').map((x) => x.id)).toEqual(subsOf(there, 'c-food').map((x) => x.id));   // a new one has the same id everywhere
  });
  it('adds a new type everywhere, with the same id, or in one ledger only', () => {
    const { file, de } = two();
    const all = saveTypeAll(file, 'main', null, { name: 'Pets', kind: 'expense', color: 'pink', spend: true }, false)!;
    expect(typeOf(bookOf(all.file, de)!.data, all.id)!.name).toBe('Pets');
    const one = saveTypeAll(file, 'main', null, { name: 'Pets', kind: 'expense', color: 'pink', spend: true }, true)!;
    expect(typeOf(bookOf(one.file, de)!.data, one.id)).toBeUndefined();
  });
  it('finds the same item by name when ids differ, keeps what a ledger has of its own, and leaves archived ledgers alone', () => {
    const { file, de } = two();
    const mine = saveCatAll(file, 'main', 't-daily', null, { name: 'Sport', color: 'teal', subs: [{ name: 'Gym' }] }, true)!.file;
    const theirs = saveCatAll(mine, de, 't-daily', null, { name: 'Sport', color: 'teal', subs: [{ name: 'Climbing' }] }, true)!.file;   // another id, same name
    const sport = (f: typeof file, id: string) => catsOf(bookOf(f, id)!.data, 't-daily').find((x) => x.name === 'Sport')!;
    const next = saveCatAll(theirs, 'main', 't-daily', sport(theirs, 'main').id, { name: 'Sport', color: 'green', subs: [{ id: subsOf(bookOf(theirs, 'main')!.data, sport(theirs, 'main').id)[0].id, name: 'Gym' }, { name: 'Pool' }] }, false)!.file;
    expect(sport(next, de).color).toBe('green');
    expect(subsOf(bookOf(next, de)!.data, sport(next, de).id).map((x) => x.name).sort()).toEqual(['Climbing', 'Gym', 'Pool']);
    const old = setArchived(theirs, de, true)!;
    const after = saveCatAll(old, 'main', 't-daily', sport(old, 'main').id, { name: 'Sport', color: 'green', subs: [] }, false)!.file;
    expect(sport(after, de).color).toBe('teal');
    expect(deleteCatAll(theirs, 'main', sport(theirs, 'main').id, false).books.every((b) => !catsOf(b.data, 't-daily').some((x) => x.name === 'Sport'))).toBe(true);
    expect(deleteTypeAll(file, 'main', 't-rent', false)!.books.every((b) => !typeOf(b.data, 't-rent'))).toBe(true);
  });
});
