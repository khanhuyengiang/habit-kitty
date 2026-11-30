// Kitty Bank's data on the device: one JSON file in the app's private storage, in its own folder,
//
//   habit-kitty-bank/bank.json
//
// holding every ledger (see ./books.ts), kept in memory too, so the screen draws at once. The screen shows one ledger at a time:
// `bankData()` is that one's data, and `change` replaces it. Which ledger is showing is kept on this device, not in the file.
// Every change goes through `change` (or `changeFile`), which keeps the file as it was before, so it can be undone (the last 30
// changes, until the app is closed).
import { jsonFile } from '../shared/jsonfile.ts';
import { getLocal, setLocal } from '../shared/local.ts';
import { emptyFile, bookOf, sanitizeFile, withData, type BankFile, type Book } from './books.ts';
import type { BankData } from './model.ts';

const file = jsonFile('habit-kitty-bank/bank.json', sanitizeFile, emptyFile);
const UNDO_KEPT = 30, BOOK_KEY = 'hk-bank-book';

let store: BankFile = emptyFile();
let chosen = getLocal(BOOK_KEY) ?? '';
let ready = false;
const undos: { file: BankFile; label: string }[] = [];
const listeners = new Set<() => void>();

export const bankFile = () => store;
export const bankBooks = (): Book[] => store.books;
// The ledger showing: the one chosen on this device, or the first that is not archived when that one is gone.
export const activeBook = (): Book => bookOf(store, chosen) ?? store.books.find((b) => !b.archived) ?? store.books[0];
export const bankData = (): BankData => activeBook().data;
export const bankReady = () => ready;
export const onBank = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const tell = () => { for (const l of listeners) l(); };
export function switchBook(id: string) {
  if (!bookOf(store, id)) return;
  chosen = id;
  setLocal(BOOK_KEY, id);
  tell();
}

let started: Promise<void> | null = null;
let resolveInit: () => void = () => {};
export const bankInitialised = new Promise<void>((r) => { resolveInit = r; });
export function initBank(): Promise<void> {
  started ??= (async () => {
    store = await file.read();
    ready = true;
    resolveInit();
    tell();
  })();
  return started;
}

// Replaces the file with `next` (from the functions in ./books.ts and ./model.ts, which never change what they are given). `label` says what
// Undo would put back ("Deleted entry"); with no label the change cannot be undone.
export function changeFile(next: BankFile, label?: string): Promise<boolean> {
  if (next === store) return Promise.resolve(true);
  if (label) { undos.push({ file: store, label }); if (undos.length > UNDO_KEPT) undos.shift(); }
  store = next;
  tell();
  return file.write(store);
}
// Replaces the data of the ledger that is showing.
export const change = (next: BankData, label?: string): Promise<boolean> => (next === bankData() ? Promise.resolve(true) : changeFile(withData(store, activeBook().id, next), label));
export const undoLabel = () => undos[undos.length - 1]?.label ?? null;
export function undo(): string | null {
  const u = undos.pop();
  if (!u) return null;
  store = u.file;
  tell();
  file.write(store);
  return u.label;
}

// ---- backup ----
// Left out only while it is just as a new Kitty Bank starts (so restoring an older backup can't wipe it by accident).
export const collectBank = (): string | undefined => (ready && JSON.stringify(store) !== JSON.stringify(emptyFile()) ? JSON.stringify(store) : undefined);
export async function restoreBank(text: string): Promise<boolean> {
  const next = file.parse(text);
  if (!next) return false;
  store = next;
  undos.length = 0;
  ready = true;
  tell();
  return file.write(store);
}
