// Kitty Bank's data on the device: one JSON file in the app's private storage, in its own folder,
//
//   habit-kitty-bank/bank.json
//
// holding every ledger (see ./books.ts), kept in memory too (see ../shared/store.ts). The screen shows one ledger at a time:
// `bankData()` is that one's data, and `change` replaces it. Which ledger is showing is kept on this device, not in the file.
// Every change goes through `change` (or `changeFile`), which can be undone.
import { getLocal, setLocal } from '../shared/local.ts';
import { makeStore } from '../shared/store.ts';
import { emptyFile, bookOf, sanitizeFile, withData, type Book } from './books.ts';
import type { BankData } from './model.ts';

const store = makeStore('habit-kitty-bank/bank.json', sanitizeFile, emptyFile);
const BOOK_KEY = 'hk-bank-book';
let chosen = getLocal(BOOK_KEY) ?? '';

export const bankFile = store.get;
export const bankBooks = (): Book[] => store.get().books;
// The ledger showing: the one chosen on this device, or the first that is not archived when that one is gone.
export const activeBook = (): Book => bookOf(store.get(), chosen) ?? store.get().books.find((b) => !b.archived) ?? store.get().books[0];
export const bankData = (): BankData => activeBook().data;
export const bankReady = store.ready;
export const onBank = store.on;
export const bankInitialised = store.initialised;
export const initBank = store.init;
export function switchBook(id: string) {
  if (!bookOf(store.get(), id)) return;
  chosen = id;
  setLocal(BOOK_KEY, id);
  store.tell();
}

export const changeFile = store.change;
// Replaces the data of the ledger that is showing.
export const change = (next: BankData, label?: string): Promise<boolean> => (next === bankData() ? Promise.resolve(true) : changeFile(withData(store.get(), activeBook().id, next), label));
export const undoLabel = store.undoLabel;
export const undo = store.undo;
export const collectBank = store.collect;
export const restoreBank = store.restore;
