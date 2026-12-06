// The page's entry: a small router. The home page, the diary and the two apps (Habit Kitty, Pawchievement) are all in one page and
// one shows at a time (see shared/apps.ts). The page opens on the home page. Habit Kitty always starts, since its reminders,
// widget and music run in the background whichever screen is showing; the others start the first time they are shown.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { APP_TITLE, GO_EVENT, SHOWN_EVENT, TAB_EVENT, rememberApp, shownApp, wardrobeOn, type AppName } from '../shared/apps.ts';
import { paintBackdrop } from '../shared/backdrop.ts';
import '../shared/ui.ts';   // the saved light/dark choice, before the first paint
import { initPixel } from '../pixel/data.ts';
import { handleSignInReturn, initSync } from '../sync/sync.ts';

const started = new Set<AppName>();

function start(app: AppName) {
  if (started.has(app)) return;
  started.add(app);
  if (app === 'habit') import('../habit/app.ts');
  else if (app === 'achievement') import('../achievement/app.ts');
  else if (app === 'diary') import('../diary/app.ts');
  else if (app === 'notes') import('../notes/app.ts');
  else if (app === 'shopping') import('../shopping/app.ts');
  else if (app === 'pixel') import('../pixel/app.ts');
  else if (app === 'litterbox') import('../litterbox/app.ts');
  else if (app === 'bank') import('../bank/app.ts');
  else if (app === 'tracker') import('../tracker/app.ts');
  else if (app === 'isoroom') import('../isoroom/app.ts');
  else import('../home/app.ts');
}

// The shared sheet is always on; Habit Kitty's draws the home page and the Journal too, Pawchievement has its own.
const styleOf = (app: AppName) => (app === 'achievement' ? 'achievement' : 'habit');

function show(asked: AppName, tab?: string) {
  const from: AppName = shownApp() === 'pixel' && document.documentElement.dataset.mode === 'wardrobe' ? 'wardrobe' : shownApp();   // so Settings' Back returns to the Wardrobe, not the Gallery
  // Kitty Wardrobe is Kitty Gallery's page in another mode (see inWardrobe in shared/apps.ts); switched off, it is not there.
  const wardrobe = asked === 'wardrobe' && wardrobeOn();
  const app: AppName = asked === 'wardrobe' ? (wardrobe ? 'pixel' : 'home') : asked;
  document.documentElement.dataset.mode = wardrobe ? 'wardrobe' : '';
  document.documentElement.dataset.app = app;
  for (const s of document.querySelectorAll<HTMLStyleElement>('style[data-app]')) s.media = s.dataset.app === styleOf(app) ? 'all' : 'not all';
  for (const el of document.querySelectorAll<HTMLElement>('[data-app-root]')) el.hidden = el.dataset.appRoot !== app;
  document.title = APP_TITLE[wardrobe ? 'wardrobe' : app];
  rememberApp(wardrobe ? 'wardrobe' : app);
  paintBackdrop();
  if (started.has(app)) document.dispatchEvent(new CustomEvent(SHOWN_EVENT, { detail: app }));
  else start(app);
  if (tab) document.dispatchEvent(new CustomEvent(TAB_EVENT, { detail: { app, tab, from } }));
  window.scrollTo(0, 0);
}

const asApp = (s: string | undefined): AppName => (s === 'achievement' || s === 'habit' || s === 'diary' || s === 'notes' || s === 'shopping' || s === 'pixel' || s === 'litterbox' || s === 'bank' || s === 'tracker' || s === 'isoroom' || s === 'wardrobe' ? s : 'home');

// Capture, so a "go" is handled here and never reaches the screen that is being hidden.
document.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest?.<HTMLElement>('[data-action="go"]');
  if (!b || b.hasAttribute('disabled')) return;
  ev.stopPropagation();
  show(asApp(b.dataset.to), b.dataset.tab);
}, true);

// Screens can also ask (the widget opens Habit Kitty's room).
document.addEventListener(GO_EVENT, (ev) => {
  const { to, tab } = (ev as CustomEvent<{ to: string; tab?: string }>).detail;
  show(asApp(to), tab);
});

// Android's back button. Pawchievement keeps its pages in the page's history, so there it steps back a page; anywhere
// else in an app it goes to the home page; on the home page it leaves the app as Android does by default.
if (Capacitor.isNativePlatform()) App.addListener('backButton', ({ canGoBack }) => {
  const app = shownApp();
  if (app === 'achievement' && canGoBack) history.back();
  else if (app === 'home') App.minimizeApp();
  else show('home');
});

// Kitty Gallery's icons are used by every app (see pixel/live.ts), so they are read before the first screen is drawn; should
// that take too long, the apps start without them and the screen showing is drawn again once they are in.
// Coming back from signing in to Dropbox for the phone app: this page only passes it on, so nothing starts.
const passingOn = handleSignInReturn();
if (!passingOn) initSync();
const icons = initPixel();
let booted = passingOn;
const boot = () => { if (booted) return; booted = true; start('habit'); show('home'); };
icons.then(() => { if (booted) document.dispatchEvent(new CustomEvent(SHOWN_EVENT, { detail: shownApp() })); else boot(); });
setTimeout(boot, 1000);
