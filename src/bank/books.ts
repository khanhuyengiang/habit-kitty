// Kitty Bank's ledgers: separate books, each with its own entries, currency, types, categories and sub-categories, so money in
// one country (Singapore) is never mixed with money in another (Germany). The file holds all of them; the screen shows one at a time
// (which one is kept on the device, see ./data.ts). Everything inside a ledger is ./model.ts's BankData.
import { CURRENCIES, cleanName, emptyData, newId, sanitize, type BankData } from './model.ts';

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
