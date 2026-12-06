// The data of one app (Kitty Mart, Litterbox, Clockwork, Bank), kept in memory so the screen draws at once, and on the device
// as one JSON file (see ./jsonfile.ts). Every change goes through `change`, which keeps the data as it was before, so it can be
// undone (the last 30 changes, until the app is closed). Each app's data.ts gives these functions its own names.
import { jsonFile } from './jsonfile.ts';

const UNDO_KEPT = 30;

export function makeStore<T>(path: string, sanitize: (raw: unknown) => T, empty: () => T) {
  const file = jsonFile(path, sanitize, empty);
  let data: T = empty();
  let ready = false;
  const undos: { data: T; label: string }[] = [];
  const listeners = new Set<() => void>();
  const tell = () => { for (const l of listeners) l(); };

  let started: Promise<void> | null = null;
  let resolveInit: () => void = () => {};
  const initialised = new Promise<void>((r) => { resolveInit = r; });

  return {
    get: () => data,
    ready: () => ready,
    initialised,
    // Reads the file (once, however often it is asked).
    init(): Promise<void> {
      started ??= (async () => {
        data = await file.read();
        ready = true;
        resolveInit();
        tell();
      })();
      return started;
    },
    // Calls `fn` whenever the data changes; returns the function that stops it.
    on(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    // Tells the listeners without changing the data (Bank: another ledger shows).
    tell,
    // Replaces the data with `next` (from the model's functions, which never change what they are given). `label` says what
    // Undo would put back ("Deleted Milk"); with no label the change cannot be undone (a checkbox, say, is undone by unticking it).
    change(next: T, label?: string): Promise<boolean> {
      if (next === data) return Promise.resolve(true);
      if (label) { undos.push({ data, label }); if (undos.length > UNDO_KEPT) undos.shift(); }
      data = next;
      tell();
      return file.write(data);
    },
    undoLabel: () => undos[undos.length - 1]?.label ?? null,
    // The change Undo would put back (the same object until another change or an undo), so a screen can tell it apart.
    undoTop: (): object | null => undos[undos.length - 1] ?? null,
    undo(): string | null {
      const u = undos.pop();
      if (!u) return null;
      data = u.data;
      tell();
      file.write(data);
      return u.label;
    },
    // For the backup: left out only while it is just as a new app starts (so restoring an older backup can't wipe it by accident).
    collect: (): string | undefined => (ready && JSON.stringify(data) !== JSON.stringify(empty()) ? JSON.stringify(data) : undefined),
    async restore(text: string): Promise<boolean> {
      const next = file.parse(text);
      if (!next) return false;
      data = next;
      undos.length = 0;
      ready = true;
      tell();
      return file.write(data);
    },
  };
}
