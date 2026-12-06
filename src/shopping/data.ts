// Kitty Mart's data on the device: one JSON file in the app's private storage, in its own folder,
//
//   habit-kitty-shopping/shopping.json
//
// kept in memory too (see ../shared/store.ts). Habit Kitty starts this (initShopping) because the backup needs it.
import { makeStore } from '../shared/store.ts';
import { emptyData, sanitize } from './model.ts';

const store = makeStore('habit-kitty-shopping/shopping.json', sanitize, emptyData);

export const shopData = store.get;
export const shopReady = store.ready;
export const onShop = store.on;
export const shopInitialised = store.initialised;
export const initShopping = store.init;
export const change = store.change;
export const undoLabel = store.undoLabel;
export const undoTop = store.undoTop;
export const undo = store.undo;
export const collectShopping = store.collect;
export const restoreShopping = store.restore;
