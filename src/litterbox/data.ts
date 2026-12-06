// Kitty Litterbox's data on the device: one JSON file in the app's private storage, in its own folder,
//
//   habit-kitty-litterbox/litterbox.json
//
// kept in memory too (see ../shared/store.ts).
import { makeStore } from '../shared/store.ts';
import { emptyData, sanitize } from './model.ts';

const store = makeStore('habit-kitty-litterbox/litterbox.json', sanitize, emptyData);

export const litterData = store.get;
export const litterReady = store.ready;
export const onLitter = store.on;
export const litterInitialised = store.initialised;
export const initLitterbox = store.init;
export const change = store.change;
export const undoLabel = store.undoLabel;
export const undoTop = store.undoTop;
export const undo = store.undo;
export const collectLitterbox = store.collect;
export const restoreLitterbox = store.restore;
