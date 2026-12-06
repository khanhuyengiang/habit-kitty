// Kitty Clockwork's data on the device: one JSON file in the app's private storage, in its own folder,
//
//   habit-kitty-tracker/tracker.json
//
// kept in memory too (see ../shared/store.ts).
import { makeStore } from '../shared/store.ts';
import { emptyData, sanitize } from './model.ts';

const store = makeStore('habit-kitty-tracker/tracker.json', sanitize, emptyData);

export const trackData = store.get;
export const trackReady = store.ready;
export const onTrack = store.on;
export const trackInitialised = store.initialised;
export const initTracker = store.init;
export const change = store.change;
export const undoLabel = store.undoLabel;
export const undoTop = store.undoTop;
export const undo = store.undo;
export const collectTracker = store.collect;
export const restoreTracker = store.restore;
