// Kitty Bank's ledgers: separate books, each with its own entries, currency, types, categories and sub-categories, so money in
// one country (Singapore) is never mixed with money in another (Germany). The file holds all of them; the screen shows one at a time
// (which one is kept on the device, see ./data.ts). Everything inside a ledger is ./model.ts's BankData.
import {
  CURRENCIES, cleanName, deleteCat, deleteType, emptyData, newId, sanitize, saveCat, saveType, subsOf, typeOf, catOf, subOf,
  type BankData, type CatEdit, type TypeEdit,
} from './model.ts';

// archived: kept and viewable, but read-only and out of the way (a ledger of a place or a time that is over)
export interface Book { id: string; name: string; data: BankData; archived?: true }
export interface BankFile { v: 2; books: Book[] }
export const BOOK_LIMIT = 10;

export const MAIN = 'main';   // the ledger of a Kitty Bank from before there were several: the same id on every device, so they merge
export const emptyFile = (): BankFile => ({ v: 2, books: [{ id: MAIN, name: 'Main', data: emptyData() }] });
export const bookOf = (f: BankFile, id: string): Book | undefined => f.books.find((b) => b.id === id);
const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

// The file with one ledger's data replaced.
export const withData = (f: BankFile, id: string, data: BankData): BankFile => ({ ...f, books: f.books.map((b) => (b.id === id ? { ...b, data } : b)) });

// Adds a ledger. `like` is a ledger whose types, categories and sub-categories it starts with (no entries); without it, the usual ones.
// null when the name is empty or taken, or there are too many.
export function addBook(f: BankFile, name: string, currency: string, like?: BankData): { file: BankFile; id: string } | null {
  const n = cleanName(name);
  if (!n || f.books.some((b) => sameName(b.name, n)) || f.books.length >= BOOK_LIMIT) return null;
  const start = like ? { ...structuredClone(like), entries: [] } : emptyData();
  const book: Book = { id: newId(), name: n, data: { ...start, currency: (CURRENCIES as readonly string[]).includes(currency) ? currency : start.currency } };
  return { file: { ...f, books: [...f.books, book] }, id: book.id };
}
export function renameBook(f: BankFile, id: string, name: string): BankFile | null {
  const n = cleanName(name);
  if (!n || !bookOf(f, id) || f.books.some((b) => b.id !== id && sameName(b.name, n))) return null;
  return { ...f, books: f.books.map((b) => (b.id === id ? { ...b, name: n } : b)) };
}
// Archives a ledger, or brings it back.
export function setArchived(f: BankFile, id: string, on: boolean): BankFile | null {
  if (!bookOf(f, id)) return null;
  return { ...f, books: f.books.map((b) => { if (b.id !== id) return b; const { archived: _gone, ...rest } = b; return on ? { ...rest, archived: true } : rest; }) };
}
// null for the last ledger
export function deleteBook(f: BankFile, id: string): BankFile | null {
  return f.books.length < 2 || !bookOf(f, id) ? null : { ...f, books: f.books.filter((b) => b.id !== id) };
}

// Reads a saved file. One from before there were ledgers is just the data of one, which becomes the Main ledger.
export function sanitizeFile(raw: unknown): BankFile {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (!Array.isArray(r.books)) return Array.isArray(r.entries) || Array.isArray(r.types) ? { v: 2, books: [{ id: MAIN, name: 'Main', data: sanitize(raw) }] } : emptyFile();
  const books: Book[] = [], ids = new Set<string>();
  for (const x of r.books.slice(0, BOOK_LIMIT)) {
    const b = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const id = typeof b.id === 'string' && b.id.length <= 40 && /^[A-Za-z0-9_-]+$/.test(b.id) ? b.id : '';
    if (!id || ids.has(id)) continue;
    ids.add(id);
    let name = cleanName(typeof b.name === 'string' ? b.name : '') || 'Ledger';
    for (let i = 2; books.some((o) => sameName(o.name, name)); i++) name = `${cleanName(typeof b.name === 'string' ? b.name : '') || 'Ledger'} ${i}`.slice(0, 40);
    books.push({ id, name, data: sanitize(b.data), ...(b.archived === true ? { archived: true as const } : {}) });
  }
  return books.length ? { v: 2, books } : emptyFile();
}

// ---- types, categories and sub-categories are the same in every ledger, unless a change is for one ledger only ----
// Each ledger keeps its own list, so a change made in one is made in the others too: to the same item (the same id, or else the one with the
// same name: ledgers started from each other's lists share ids, ledgers made apart share names). A ledger that has no such item, or where the
// change would clash (a name already taken), is left as it is, and so is an archived one. What a ledger has of its own stays.
const typeTwin = (from: BankData, to: BankData, id: string) => {
  const t = typeOf(from, id);
  return t && (typeOf(to, id) ?? to.types.find((x) => x.kind === t.kind && sameName(x.name, t.name)));
};
const catTwin = (from: BankData, to: BankData, id: string) => {
  const c = catOf(from, id), tt = c && typeTwin(from, to, c.type);
  return c && tt ? (catOf(to, id)?.type === tt.id ? catOf(to, id) : to.cats.find((x) => x.type === tt.id && sameName(x.name, c.name))) : undefined;
};
const subTwin = (from: BankData, to: BankData, id: string) => {
  const s = subOf(from, id), ct = s && catTwin(from, to, s.cat);
  return s && ct ? (subOf(to, id)?.cat === ct.id ? subOf(to, id) : to.subs.find((x) => x.cat === ct.id && sameName(x.name, s.name))) : undefined;
};
// The files with `change` made to every other ledger that is in use (it gets that ledger's data, and gives the new data, or null to leave it).
const others = (f: BankFile, at: string, change: (d: BankData) => BankData | null): BankFile => ({
  ...f, books: f.books.map((b) => (b.id === at || b.archived ? b : { ...b, data: change(b.data) ?? b.data })),
});
const mine = (f: BankFile, at: string) => bookOf(f, at)!.data;

export function saveTypeAll(f: BankFile, at: string, id: string | null, e: TypeEdit, here: boolean): { file: BankFile; id: string } | null {
  const before = mine(f, at), r = saveType(before, id, e);
  if (!r) return null;
  const file = withData(f, at, r.data);
  if (here) return { file, id: r.id };
  return { file: others(file, at, (d) => {
    if (!id) return saveType(d, null, e, r.id)?.data ?? null;
    const twin = typeTwin(before, d, id);
    return twin ? saveType(d, twin.id, e)?.data ?? null : null;
  }), id: r.id };
}
export function deleteTypeAll(f: BankFile, at: string, id: string, here: boolean): BankFile | null {
  const before = mine(f, at), next = deleteType(before, id);
  if (!next) return null;
  const file = withData(f, at, next);
  return here ? file : others(file, at, (d) => { const t = typeTwin(before, d, id); return t ? deleteType(d, t.id) : null; });
}
export function saveCatAll(f: BankFile, at: string, type: string, id: string | null, e: CatEdit, here: boolean): { file: BankFile; id: string } | null {
  const before = mine(f, at), r = saveCat(before, type, id, e);
  if (!r) return null;
  const file = withData(f, at, r.data);
  if (here) return { file, id: r.id };
  const was = id ? subsOf(before, id) : [], now = subsOf(r.data, r.id);
  return { file: others(file, at, (d) => {
    const tt = typeTwin(before, d, type), twin = id ? catTwin(before, d, id) : undefined;
    if (!tt || (id && !twin)) return null;
    const ours = twin ? subsOf(d, twin.id) : [];
    const subs: CatEdit['subs'] = now.map((s) => {
      const t = was.some((w) => w.id === s.id) ? subTwin(before, d, s.id) : ours.find((x) => sameName(x.name, s.name));   // a new one may be there already
      return t ? { id: t.id, name: s.name, icon: s.icon } : { add: s.id, name: s.name, icon: s.icon };
    });
    const twins = new Set(was.map((w) => subTwin(before, d, w.id)?.id));
    for (const s of ours) if (!twins.has(s.id) && !subs.some((x) => x.id === s.id)) subs.push({ id: s.id, name: s.name, icon: s.icon });   // its own stay
    return saveCat(d, tt.id, twin?.id ?? null, { ...e, subs }, r.id)?.data ?? null;
  }), id: r.id };
}
export function deleteCatAll(f: BankFile, at: string, id: string, here: boolean): BankFile {
  const before = mine(f, at), file = withData(f, at, deleteCat(before, id));
  return here ? file : others(file, at, (d) => { const c = catTwin(before, d, id); return c ? deleteCat(d, c.id) : null; });
}
