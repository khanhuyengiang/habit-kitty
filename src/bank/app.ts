// The Kitty Bank screen: money in and money out.
//   Money    a long list like a bank app's, newest first and grouped by day; each entry has a type, a category and a sub-category
//            in their colours; filter by income / expenses, search, filter by type, category, sub-category, event and a range of days
//   Charts   a Sankey diagram of all the money, a line chart of income and spending by month, and three pies: all money,
//            an average month, this month (by type, category or sub-category)
// The data and its rules are in ./model.ts, kept on the device by ./data.ts, the charts are drawn by ./charts.ts. Drawn with
// Habit Kitty's stylesheet and its own, in web/bank.html.
import { onAppShown, onShown } from '../shared/apps.ts';
import { PICKER_ICONS, groupedPicks, pickable, stickerSvg } from '../shared/stickers.ts';
import { $, esc, plural } from '../shared/html.ts';
import { getLocal, setLocal } from '../shared/local.ts';
import { makeLayer } from '../shared/layer.ts';
import { UI_ICONS } from '../shared/stickers.ts';
import { monoSvg } from '../shared/pixelart.ts';
import { closeX, filterButton, filterPanel, filterSelect, searchField, homeButton, playerButton, settingsButton, titleBar, undoToaster, appBar, makeCommit } from '../shared/ui.ts';
import { saveToDevice } from '../shared/backupfolder.ts';
import { activeBook, bankBooks, bankData, bankInitialised, bankReady, change, changeFile, initBank, onBank, switchBook, undo, undoLabel, bankFile } from './data.ts';
import { BOOK_LIMIT, addBook, bookOf, deleteBook, deleteCatAll, deleteTypeAll, renameBook, saveCatAll, saveTypeAll, setArchived, withData } from './books.ts';
import { donutSvg, lineSvg, sankeySvg } from './charts.ts';
import { importCsv, toCsv } from './csv.ts';
import {
  COLORS, COLOR_LABEL, COLOR_NAMES, LAYERS, LAYER_LABEL, dailyEntries, iconOfEntry, CURRENCIES, LEFT_OVER, LIMITS, addEntry, averageMonths, editEntries, breakdown, catOf, catsOf, colorOf, dayKey, editEntry, entryOf, eventsOf,
  flow, isDay, tripTotals, withoutTrips, money, moneyShort, monthKey, monthLabel, monthSpan, monthly, nowMonth, ofKind, parseAmount, parseDay, removeEntry, setCurrency, signed, subOf,
  subsOf, sum, todayNum, typeOf, typesOf, type BankData, type Entry, type Kind, type Layer, type Level, type Slice,
} from './model.ts';

const TAB_KEY = 'hk-bank-tab', LEVEL_KEY = 'hk-bank-level', LAYERS_KEY = 'hk-bank-layers';
type Tab = 'money' | 'charts';
let tab: Tab = getLocal(TAB_KEY) === 'charts' ? 'charts' : 'money';
let level: Level = (['type', 'cat', 'sub'] as const).find((l) => l === getLocal(LEVEL_KEY)) ?? 'cat';
// The columns the Sankey shows (kept on this device): all five to begin with.
const savedLayers = (getLocal(LAYERS_KEY) ?? '').split(',').filter((l): l is Layer => (LAYERS as readonly string[]).includes(l));
let layers: Layer[] = savedLayers.length ? LAYERS.filter((l) => savedLayers.includes(l)) : [...LAYERS];
let query = '';
const NO_FILTER = { kind: '', type: '', cat: '', sub: '', from: '', to: '', event: '' };   // from and to: a range of days, either end can be open
let filter: typeof NO_FILTER = { ...NO_FILTER };
let filterOpen = false;
let selecting = false;               // picking several entries to change at once
let picked = new Set<string>();
const PAGE = 80;
let shown = PAGE;
let lastKind: Kind = 'expense', lastType = '';

const cur = () => bankData().currency;
const dayText = dayLabel;
const swatch = (c: string) => `style="--k: ${colorOf(c)}"`;

// ---- the toast, with Undo when the change can be undone ----
const toast = undoToaster('bk-toast');
const commit = makeCommit<BankData>(change, toast);

// Another ledger shows: what was filtered and searched in the one before does not follow.
const resetView = () => { query = ''; filter = { ...NO_FILTER }; filterOpen = false; selecting = false; picked = new Set(); shown = PAGE; lastType = ''; };

const renderTop = () => { $('bk-top').innerHTML = appBar('Bank'); };

// ---- the list ----
const changedFilters = () => (filter.kind ? 1 : 0) + (filter.type ? 1 : 0) + (filter.cat ? 1 : 0) + (filter.sub ? 1 : 0) + (filter.from || filter.to ? 1 : 0) + (filter.event ? 1 : 0);
const titleOf = (d: BankData, e: Entry) => e.note || subOf(d, e.sub)?.name || catOf(d, e.cat)?.name || typeOf(d, e.type)?.name || 'Entry';

function entries(d: BankData): Entry[] {
  const q = query.trim().toLowerCase();
  const text = (e: Entry) => [e.note, e.event, typeOf(d, e.type)?.name, catOf(d, e.cat)?.name, subOf(d, e.sub)?.name].join(' ').toLowerCase();
  const [lo, hi] = filter.from && filter.to && filter.from > filter.to ? [filter.to, filter.from] : [filter.from, filter.to];   // the ends the wrong way round still make a range
  return d.entries.map((e, i) => ({ e, i }))
    .filter(({ e }) => (!filter.kind || e.kind === filter.kind) && (!filter.type || e.type === filter.type) && (!filter.cat || e.cat === filter.cat) && (!filter.sub || e.sub === filter.sub)
      && (!lo || e.day >= lo) && (!hi || e.day <= hi) && (!filter.event || e.event === filter.event) && (!q || text(e).includes(q)))
    .sort((a, b) => b.e.day.localeCompare(a.e.day) || b.i - a.i).map(({ e }) => e);
}

const archived = () => !!activeBook().archived;
function rowHtml(d: BankData, e: Entry): string {
  const t = typeOf(d, e.type), c = catOf(d, e.cat), s = subOf(d, e.sub);
  const dot = c?.color ?? t?.color ?? 'grey';
  const path = [t && `<span class="bk-chip" ${swatch(t.color)}>${esc(t.name)}</span>`, c && `<span class="bk-chip" ${swatch(c.color)}>${esc(c.name)}</span>`, s && c && `<span class="bk-chip" ${swatch(c.color)}>${esc(s.name)}</span>`, e.event && `<span class="bk-chip ev">${esc(e.event)}</span>`].filter(Boolean).join('');
  const on = selecting && picked.has(e.id);
  const open = archived() ? '<div class="bk-main static">' : selecting ? `<button class="bk-main ${on ? 'picked' : ''}" type="button" data-action="entry-pick" data-id="${e.id}" aria-pressed="${on}">` : `<button class="bk-main" type="button" data-action="entry-open" data-id="${e.id}">`;
  return `<li>${open}${selecting && !archived() ? `<span class="bk-box" aria-hidden="true">${on ? '✓' : ''}</span>` : ''}
    <span class="bk-ico" ${swatch(dot)} aria-hidden="true">${stickerSvg(iconOfEntry(d, e), 1)}</span>
    <span class="bk-what"><b>${esc(titleOf(d, e))}</b><span class="bk-path">${path}</span></span>
    <span class="bk-amt ${e.kind}">${esc(signed(e, d.currency))}</span>${archived() ? '</div>' : '</button>'}</li>`;
}

function summaryHtml(d: BankData): string {
  const m = nowMonth(), inM = sum(ofKind(d, 'income').filter((e) => monthKey(e.day) === m)), outM = sum(ofKind(d, 'expense').filter((e) => monthKey(e.day) === m));
  const bal = sum(ofKind(d, 'income')) - sum(ofKind(d, 'expense'));
  return `<div class="panel bk-sum"><div><button class="bk-name" type="button" data-action="book-edit" data-id="${activeBook().id}" aria-label="Ledger ${esc(activeBook().name)}: import, export, archive">${esc(activeBook().name)}</button>
      <span class="muted">Balance | ${esc(monthLabel(m, true))}</span><b class="bk-big ${bal < 0 ? 'expense' : ''}">${esc(bal < 0 ? `−${money(-bal, d.currency)}` : money(bal, d.currency))}</b></div>
    <div class="bk-month"><button class="btn small" type="button" data-action="books-open">Ledger</button><span class="income">+${esc(money(inM, d.currency))}</span><span class="expense">−${esc(money(outM, d.currency))}</span></div></div>`;
}

function moneyHtml(d: BankData): string {
  const all = entries(d), page = all.slice(0, shown);
  if (selecting) { const have = new Set(d.entries.map((e) => e.id)); picked = new Set([...picked].filter((id) => have.has(id))); }
  const selbar = selecting ? `<div class="panel bk-selbar"><b>${picked.size ? `${picked.size} selected` : 'Tap entries to pick them'}</b>
      <button class="btn small" type="button" data-action="bk-pick-all" ${all.length ? '' : 'disabled'}>All ${all.length}</button><button class="btn small" type="button" data-action="bk-pick-none" ${picked.size ? '' : 'disabled'}>None</button>
      <button class="btn small primary" type="button" data-action="bulk-open" ${picked.size ? '' : 'disabled'}>Change…</button><button class="btn small" type="button" data-action="bk-select">Done</button></div>` : '';
  const groups: { day: string; items: Entry[] }[] = [];
  for (const e of page) { const g = groups[groups.length - 1]; if (g?.day === e.day) g.items.push(e); else groups.push({ day: e.day, items: [e] }); }
  const net = (items: Entry[]) => sum(items.filter((e) => e.kind === 'income')) - sum(items.filter((e) => e.kind === 'expense'));
  if (filter.cat && !d.cats.some((c) => c.id === filter.cat)) filter = { ...filter, cat: '' };
  if (filter.sub && !d.subs.some((x) => x.id === filter.sub)) filter = { ...filter, sub: '' };
  const catsFor = filter.type ? catsOf(d, filter.type) : d.cats;
  const subsFor = (filter.cat ? [catOf(d, filter.cat)!].filter(Boolean) : catsFor).flatMap((c) => subsOf(d, c.id).map((x): [string, string] => [x.id, filter.cat ? x.name : `${c.name}: ${x.name}`]));
  const dateField = (name: 'from' | 'to', label: string) => `<div class="field"><label for="v-${name}">${label}</label><input type="date" id="v-${name}" data-filter="${name}" value="${esc(filter[name])}"></div>`;
  const panel = filterOpen ? filterPanel(`
      ${filterSelect('kind', 'Money', [['', 'Income and expenses'], ['income', 'Income'], ['expense', 'Expenses']], filter.kind)}
      ${filterSelect('type', 'Type', [['', 'All types'], ...d.types.filter((t) => !filter.kind || t.kind === filter.kind).map((t): [string, string] => [t.id, t.name])], filter.type)}
      ${filterSelect('cat', 'Category', [['', 'All categories'], ...catsFor.map((c): [string, string] => [c.id, c.name])], filter.cat)}
      ${subsFor.length ? filterSelect('sub', 'Sub-category', [['', 'All sub-categories'], ...subsFor], filter.sub) : ''}
      ${eventsOf(d).length ? filterSelect('event', 'Event', [['', 'All events'], ...eventsOf(d).map((v): [string, string] => [v, v])], filter.event) : ''}
      ${dateField('from', 'From')}${dateField('to', 'To')}`, changedFilters(), 'bk-filter-reset', 'bk-filter') : '';
  const list = !d.entries.length
    ? `<div class="panel"><h3>No entries yet</h3><p class="muted">Write down what comes in and what goes out. Types, categories and sub-categories are ready, and you can change them under Types.</p>
        ${archived() ? '' : '<div class="btns"><button class="btn primary" type="button" data-action="entry-new">+ Entry</button></div>'}</div>`
    : groups.length ? groups.map((g) => { const n = net(g.items);
        return `<section class="bk-day"><h4><span>${esc(dayText(parseDay(g.day)))}</span><span class="muted ${n < 0 ? 'expense' : ''}">${esc(n < 0 ? `−${money(-n, d.currency)}` : `+${money(n, d.currency)}`)}</span></h4>
          <ul class="bk-list">${g.items.map((e) => rowHtml(d, e)).join('')}</ul></section>`; }).join('')
        + (all.length > page.length ? `<button class="btn" type="button" data-action="bk-more">Show more (${all.length - page.length})</button>` : '')
      : '<div class="panel"><p class="muted">Nothing matches that.</p></div>';
  return `${summaryHtml(d)}
    <div class="tools">${searchField('bk-search', 'Search', query)}
      <div class="toolbar">${filterButton(filterOpen, changedFilters(), 'bk-filter')}${archived() || !d.entries.length ? '' : `<button class="btn${selecting ? ' on' : ''}" type="button" data-action="bk-select" aria-pressed="${selecting}" aria-label="${selecting ? 'Done selecting' : 'Select entries'}">${monoSvg(UI_ICONS.select)}</button>`}${archived() ? '' : '<button class="btn" type="button" data-action="types-open">Categories</button><button class="btn primary" type="button" data-action="entry-new">+ Entry</button>'}</div>${panel}</div>
    ${selbar}${list}`;
}

// ---- the charts ----
function legendHtml(slices: Slice[], d: BankData): string {
  const total = slices.reduce((s, x) => s + x.value, 0);
  return `<ul class="bk-legend">${slices.map((s) => `<li><i style="--k: ${s.color}"></i><span>${esc(s.label)}</span><b>${esc(money(Math.round(s.value), d.currency))}</b><span class="muted">${Math.round((s.value / total) * 100)}%</span></li>`).join('')}</ul>`;
}
function pieHtml(title: string, note: string, slices: Slice[], d: BankData): string {
  const total = slices.reduce((s, x) => s + x.value, 0);
  return `<section class="panel bk-pie"><h3>${esc(title)}</h3><p class="muted">${esc(note)}</p>
    ${total > 0 ? `${donutSvg(slices, moneyShort(Math.round(total), d.currency), d.currency)}${legendHtml(slices, d)}` : '<p class="muted">Nothing here yet.</p>'}</section>`;
}
// Business trips are left out of the charts; what they cost and what came back for them is added up on its own.
function tripHtml(d: BankData): string {
  const t = tripTotals(d);
  if (!t.count) return '';
  const word = t.net > 0 ? 'Trip surplus' : t.net < 0 ? 'Trip cost' : 'Trips even';
  return `<section class="panel"><h3>Business trips</h3><p class="muted">Counted in the balance, left out of the other charts.</p>
    <ul class="bk-legend"><li><span>Spent</span><b class="expense">−${esc(money(t.spent, d.currency))}</b></li><li><span>Paid back</span><b class="income">+${esc(money(t.back, d.currency))}</b></li>
      <li><span>${word}</span><b class="${t.net < 0 ? 'expense' : 'income'}">${esc(t.net < 0 ? `−${money(-t.net, d.currency)}` : t.net > 0 ? `+${money(t.net, d.currency)}` : money(0, d.currency))}</b></li></ul></section>`;
}
function chartsHtml(whole: BankData): string {
  const d = withoutTrips(whole);
  if (!d.entries.length) return whole.entries.length ? `<div class="panel"><h3>No charts yet</h3><p class="muted">Everything so far is a business trip, which the charts leave out.</p></div>${tripHtml(whole)}` :  `<div class="panel"><h3>No charts yet</h3><p class="muted">Add a few entries and they are drawn here.</p>${archived() ? '' : '<div class="btns"><button class="btn primary" type="button" data-action="entry-new">+ Entry</button></div>'}</div>`;
  const now = nowMonth(), expenses = ofKind(d, 'expense'), income = sum(ofKind(d, 'income')), spent = sum(expenses), months = averageMonths(d, now);
  const all = breakdown(d, expenses, level);
  if (income > spent) all.push({ key: LEFT_OVER, label: 'Left over', color: colorOf('grey'), value: income - spent });
  const onlyNow = monthSpan(d, now)[0] === now;   // nothing before this month: its own entries are all there is
  // the average month is Daily expenses only, so by type it would be a single slice: it shows its categories instead
  const avg = breakdown(d, dailyEntries(d, expenses).filter((e) => onlyNow || monthKey(e.day) < now), level === 'type' ? 'cat' : level, months);
  const thisMonth = breakdown(d, expenses.filter((e) => monthKey(e.day) === now), level);
  const rows = monthly(d, now);
  return `<section class="panel"><h3>Where the money goes</h3><p class="muted">All time: from where it came, through income, to what it was spent on. Choose the columns to show; drag sideways to see all of it.</p>
      <div class="seg bk-layers" role="group" aria-label="Columns to show">${LAYERS.map((l) => `<button type="button" data-action="bk-layer" data-layer="${l}" aria-pressed="${layers.includes(l)}">${LAYER_LABEL[l]}</button>`).join('')}</div>
      ${layers.length > 1 && layers.includes('in') && !layers.includes('hub') && layers.some((l) => l === 'type' || l === 'cat' || l === 'sub') ? '<p class="muted">Without Income, money coming in and going out are not joined.</p>' : ''}
      <div class="bk-scroll"><div class="bk-wide">${sankeySvg(flow(d, d.entries, layers), d.currency) || '<p class="muted">Nothing to show yet.</p>'}</div></div></section>
    <section class="panel"><h3>Income and spending by month</h3><p class="muted">Spending is ${esc(d.types.filter((t) => t.spend).map((t) => t.name).join(' + ') || 'nothing yet: tick a type in Types')}.</p>
      <div class="bk-line">${lineSvg(rows, d.currency)}</div>
      <ul class="bk-legend inline"><li><i style="--k: ${colorOf('ultramarine')}"></i><span>Income</span></li><li><i style="--k: ${colorOf('red')}"></i><span>Spending</span></li></ul></section>
    <div class="seg" role="group" aria-label="Pies by">${([['type', 'Type'], ['cat', 'Category'], ['sub', 'Detail']] as const).map(([k, l]) => `<button type="button" data-action="bk-level" data-level="${k}" aria-pressed="${k === level}">${l}</button>`).join('')}</div>
    <div class="bk-pies">${pieHtml('All money', 'Everything that came in: what it was spent on, and what is left.', all, d)}
      ${pieHtml('An average month', onlyNow ? 'Daily expenses, this month so far.' : `Daily expenses, averaged over ${plural(months, 'full month')}.`, avg, d)}
      ${pieHtml('This month', `Spending in ${monthLabel(now, true)}.`, thisMonth, d)}</div>
    ${tripHtml(whole)}`;
}

function render() {
  if (!bankReady()) { $('bk-body').innerHTML = '<div class="panel"><p class="muted">Loading…</p></div>'; return; }
  const a = document.activeElement as HTMLInputElement | null;
  const id = a && $('bk-body').contains(a) ? a.id : '', at = a && id === 'bk-search' ? a.selectionStart : null;
  const d = bankData();
  const shownBook = activeBook();
  $('bk-body').innerHTML = `${shownBook.archived ? `<div class="panel bk-archived"><p><b>Archived.</b> <span class="muted">${esc(shownBook.name)} is kept as it was: you can look at it and its charts, but not change it.</span></p>
      <div class="btns"><button class="btn small" type="button" data-action="csv-export" data-id="${shownBook.id}">Export CSV</button><button class="btn small" type="button" data-action="book-unarchive" data-id="${shownBook.id}">Bring it back</button></div></div>` : ''}
    <div class="seg bk-tabs" role="tablist" aria-label="Bank">${([['money', 'Money'], ['charts', 'Charts']] as const).map(([k, l]) => `<button type="button" role="tab" data-action="bk-tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>
    ${tab === 'money' ? moneyHtml(d) : chartsHtml(d)}`;
  const el = id ? (document.getElementById(id) as HTMLInputElement | null) : null;
  if (el) { el.focus(); if (at !== null && at !== undefined) el.setSelectionRange(at, at); }
}

// ---- dialogs ----
const dialog = makeLayer('bank', { id: 'bk-layer', host: () => $('bk-layer-host'), panelClass: 'bk-dialog', focus: '[data-focus], input:not([type=hidden]), button' });
const openLayer = (html: string, label: string) => dialog.open(html, label);
const closeLayer = () => dialog.close();

function openEntry(id: string | null, kind: Kind = lastKind) {
  const d = bankData(), e = id ? entryOf(d, id) : undefined;
  if (id && !e) return;
  const k = e?.kind ?? kind;
  const type = e?.type ?? (typeOf(d, lastType)?.kind === k ? lastType : typesOf(d, k)[0]?.id) ?? '';
  const amount = e ? (e.cents / 100).toFixed(2) : '';
  openLayer(`${closeX()}<h3>${e ? 'Change entry' : 'New entry'}</h3>
    <form class="stack" id="entry-form" data-id="${id ?? ''}" data-cat="${e?.cat ?? ''}" data-sub="${e?.sub ?? ''}">
      <input type="hidden" name="kind" value="${k}">
      <div class="seg" role="group" aria-label="Kind">${([['expense', 'Expense'], ['income', 'Income']] as const).map(([v, l]) => `<button type="button" data-action="bk-kind" data-kind="${v}" aria-pressed="${v === k}">${l}</button>`).join('')}</div>
      <label class="field">Amount (${esc(cur())})<input name="amount" inputmode="decimal" autocomplete="off" required value="${amount}" placeholder="0.00" data-focus></label>
      <label class="field">Date<input type="date" name="day" required value="${e?.day ?? dayKey(todayNum())}"></label>
      <label class="field">Type<select name="type">${options(typesOf(d, k).map((t): [string, string] => [t.id, t.name]), type)}</select></label>
      <label class="field" id="bk-cat-wrap">Category<select name="cat"></select></label>
      <label class="field" id="bk-sub-wrap">Sub-category<select name="sub"></select></label>
      <label class="field">Note<input name="note" maxlength="${LIMITS.note}" autocomplete="off" value="${esc(e?.note ?? '')}" placeholder="What was it?"></label>
      <label class="field">Event <span class="muted">(a trip or an occasion)</span><input name="event" list="bk-events" maxlength="${LIMITS.name}" autocomplete="off" value="${esc(e?.event ?? '')}" placeholder="Seoul 25"><datalist id="bk-events">${eventsOf(d).map((v) => `<option value="${esc(v)}">`).join('')}</datalist></label>
      <div class="btns">${e ? '<button class="btn danger" type="button" data-action="entry-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="layer-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`, e ? 'Change entry' : 'New entry');
  const f = $('bk-layer').querySelector<HTMLFormElement>('#entry-form')!;
  fillCats(f);
}
// The category and sub-category choices follow the type (and the category): a type without categories shows no choice.
function fillCats(f: HTMLFormElement, from: 'type' | 'cat' = 'type') {
  const d = bankData(), val = (n: string) => (f.elements.namedItem(n) as HTMLSelectElement);
  const cats = catsOf(d, val('type').value), catSel = val('cat'), subSel = val('sub');
  if (from === 'type') {
    catSel.innerHTML = options([['', 'None'], ...cats.map((c): [string, string] => [c.id, c.name])], cats.some((c) => c.id === f.dataset.cat) ? f.dataset.cat! : '');
    f.dataset.cat = '';
  }
  const subs = subsOf(d, catSel.value);
  subSel.innerHTML = options([['', 'None'], ...subs.map((s): [string, string] => [s.id, s.name])], subs.some((s) => s.id === f.dataset.sub) ? f.dataset.sub! : '');
  f.dataset.sub = '';
  f.querySelector<HTMLElement>('#bk-cat-wrap')!.hidden = !cats.length;
  f.querySelector<HTMLElement>('#bk-sub-wrap')!.hidden = !subs.length;
}
function setKind(f: HTMLFormElement, k: Kind) {
  const d = bankData();
  (f.elements.namedItem('kind') as HTMLInputElement).value = k;
  f.querySelectorAll<HTMLElement>('[data-action="bk-kind"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
  const sel = f.elements.namedItem('type') as HTMLSelectElement;
  sel.innerHTML = options(typesOf(d, k).map((t): [string, string] => [t.id, t.name]), typeOf(d, lastType)?.kind === k ? lastType : '');
  fillCats(f);
}
function saveEntry(f: HTMLFormElement) {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value, d = bankData(), id = f.dataset.id || null;
  const cents = parseAmount(v('amount'));
  if (!cents) { toast('Type an amount above zero.'); return; }
  if (!isDay(v('day'))) { toast('Pick a date.'); return; }
  const input = { kind: v('kind') as Kind, day: v('day'), cents, type: v('type'), cat: v('cat'), sub: v('sub'), note: v('note'), event: v('event') };
  if (id) {
    const next = editEntry(d, id, input);
    if (!next) { toast("Couldn't save that."); return; }
    closeLayer(); commit(next, 'Changed entry');
  } else {
    const r = addEntry(d, input);
    if (!r) { toast(d.entries.length >= LIMITS.entries ? 'That is the most entries Kitty Bank holds.' : "Couldn't save that."); return; }
    lastKind = input.kind; lastType = input.type;
    closeLayer(); commit(r.data, `Added ${signed(input, d.currency)}`);
  }
}

// ---- several entries at once: what is left as it is stays as each entry has it ----
const NONE = '~none';
function openBulk() {
  const d = bankData(), sel = d.entries.filter((e) => picked.has(e.id));
  if (!sel.length) return;
  openLayer(`${closeX()}<h3>Change ${plural(sel.length, 'entry', 'entries')}</h3>
    <form class="stack" id="bulk-form"><p class="muted">Leave a choice on Keep to leave it as each entry has it.</p>
      <label class="field">Title<input name="note" maxlength="${LIMITS.note}" autocomplete="off" placeholder="Keep each title" data-focus></label>
      <label class="field">Type<select name="type"></select></label>
      <label class="field" id="bk-cat-wrap">Category<select name="cat"></select></label>
      <label class="field" id="bk-sub-wrap">Sub-category<select name="sub"></select></label>
      <label class="field">Event<input name="event" list="bk-events" maxlength="${LIMITS.name}" autocomplete="off" placeholder="Keep each event"><datalist id="bk-events">${eventsOf(d).map((v) => `<option value="${esc(v)}">`).join('')}</datalist></label>
      <div class="btns"><span class="grow"></span><button class="btn" type="button" data-action="layer-close">Cancel</button><button class="btn primary" type="submit">Change</button></div></form>`, 'Change entries');
  fillBulk($('bk-layer').querySelector<HTMLFormElement>('#bulk-form')!, 'type');
}
// The type, category and sub-category choices: each is offered once it is clear which type (or category) it is for.
function fillBulk(f: HTMLFormElement, from: 'type' | 'cat' | 'sub') {
  const d = bankData(), sel = d.entries.filter((e) => picked.has(e.id)), sels = (n: string) => f.elements.namedItem(n) as HTMLSelectElement;
  const one = (k: 'type' | 'cat') => (sel.length && sel.every((e) => e[k] === sel[0][k]) ? sel[0][k] : null);   // what they all share
  const kind = sel.every((e) => e.kind === sel[0].kind) ? sel[0].kind : null;
  const keep = (n: string, v: string | undefined, rows: [string, string][], reset: boolean) => { const s = sels(n); s.innerHTML = options(rows, reset ? '' : v ?? ''); s.disabled = rows.length < 2; };
  const typeNow = sels('type').value, was = { cat: sels('cat').value, sub: sels('sub').value };
  if (from === 'type' && !sels('type').options.length) keep('type', '', [['', 'Keep'], ...(kind ? typesOf(d, kind).map((t): [string, string] => [t.id, t.name]) : [])], true);
  const type = typeNow || one('type');
  const cats = type ? catsOf(d, type) : [];
  if (from !== 'sub') keep('cat', was.cat, [['', 'Keep'], ...(type ? [[NONE, 'None'] as [string, string], ...cats.map((c): [string, string] => [c.id, c.name])] : [])], from === 'type');
  const catNow = sels('cat').value, cat = catNow === NONE ? null : catNow || (!typeNow ? one('cat') : null);
  const subs = cat ? subsOf(d, cat) : [];
  keep('sub', was.sub, [['', catNow && catNow !== NONE ? 'None' : 'Keep'], ...(subs.length ? [[NONE, 'None'] as [string, string], ...subs.map((s): [string, string] => [s.id, s.name])] : [])], from !== 'sub');
  f.querySelector<HTMLElement>('#bk-cat-wrap')!.hidden = !type || !cats.length;
  f.querySelector<HTMLElement>('#bk-sub-wrap')!.hidden = !subs.length;
}
function saveBulk(f: HTMLFormElement) {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value.trim(), cut = (x: string) => (x === NONE ? '' : x || undefined);
  const note = v('note'), event = v('event');
  const patch = { note: note || undefined, type: v('type') || undefined, cat: cut(v('cat')), sub: cut(v('sub')), event: event || undefined };
  if (Object.values(patch).every((x) => x === undefined)) { toast('Nothing to change: every choice is on Keep.'); return; }
  const r = editEntries(bankData(), picked, patch);
  closeLayer();
  if (!r.changed) { toast('Nothing changed.'); return; }
  selecting = false; picked = new Set();
  commit(r.data, `Changed ${plural(r.changed, 'entry', 'entries')}`);
}

// ---- ledgers: separate books for separate lives (Singapore, Germany) ----
function openBooks() {
  const at = activeBook().id;
  openLayer(`${closeX()}<h3>Ledgers</h3><p class="muted">Tap a ledger to show it. Each ledger has its own entries, currency, types and categories, and its own charts. Nothing is mixed between them.</p>
    <div class="stack"><ul class="bk-list">${bankBooks().map((b) =>
      `<li class="bk-bookrow"><button class="bk-main" type="button" data-action="book-switch" data-id="${b.id}"><span class="bk-what"><b>${esc(b.name)}</b><span class="muted">${esc(b.data.currency)} · ${plural(b.data.entries.length, 'entry', 'entries')}${b.archived ? ' · archived' : ''}${b.id === at ? ' · showing' : ''}</span></span></button><button class="btn small" type="button" data-action="book-edit" data-id="${b.id}" aria-label="Edit ${esc(b.name)}">${monoSvg(UI_ICONS.pencil)}</button></li>`).join('')}</ul>
      <div class="btns"><button class="btn small" type="button" data-action="book-new" ${bankBooks().length >= BOOK_LIMIT ? 'disabled' : ''}>+ Ledger</button><span class="grow"></span><button class="btn primary" type="button" data-action="layer-close">Done</button></div></div>`, 'Ledgers');
}
function openBook(id: string | null) {
  const b = id ? bankBooks().find((x) => x.id === id) : undefined, d = bankData();
  if (id && !b) return;
  openLayer(`${closeX()}<h3>${b ? esc(b.name) : 'New ledger'}</h3>
    <form class="stack" id="book-form" data-id="${id ?? ''}">
      <label class="field">Name<input name="name" required maxlength="${LIMITS.name}" autocomplete="off" value="${esc(b?.name ?? '')}" placeholder="Germany" data-focus></label>
      ${b ? `<label class="field">Currency<select id="bk-currency" data-id="${b.id}" ${b.archived ? 'disabled' : ''}>${options(CURRENCIES.map((c): [string, string] => [c, c]), b.data.currency)}</select></label>
        <fieldset class="field"><legend>Spreadsheet</legend><p class="muted">Export every entry of ${esc(b.name)} as a CSV file, or import one: date, kind, type, category, sub-category, amount, note, event. Anything new is made in this ledger, and importing a file twice adds nothing twice.</p>
          <div class="btns"><button class="btn small" type="button" data-action="csv-import" data-id="${b.id}" ${b.archived ? 'disabled' : ''}>Import CSV</button><button class="btn small" type="button" data-action="csv-export" data-id="${b.id}">Export CSV</button></div>
          <input type="file" id="bk-file" data-id="${b.id}" accept=".csv,.txt,text/csv,text/plain" hidden></fieldset>`
        : `<label class="field">Currency<select name="currency">${options(CURRENCIES.map((c): [string, string] => [c, c]), d.currency)}</select></label>
          <label class="check"><input type="checkbox" name="like" checked><span>Start with the types and categories of ${esc(activeBook().name)}<br><span class="muted">Its entries are not copied.</span></span></label>`}
      ${b ? `<p class="muted">${b.archived ? 'Archived: it can be looked at, not changed.' : 'Archive a ledger that is over: it stays here with all its entries and charts, read-only, below the others in the switcher.'}</p>
        <div class="btns"><button class="btn" type="button" data-action="${b.archived ? 'book-unarchive' : 'book-archive'}" data-id="${b.id}">${b.archived ? 'Bring it back' : 'Archive'}</button></div>` : ''}
      <div class="btns">${b && bankBooks().length > 1 ? '<button class="btn danger" type="button" data-action="book-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="books-open">Back</button><button class="btn primary" type="submit">Save</button></div></form>`, b?.name ?? 'New ledger');
}
function saveBookForm(f: HTMLFormElement) {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement), id = f.dataset.id || null, name = v('name').value;
  if (!name.trim()) { toast('Give the ledger a name.'); return; }
  if (id) {
    const next = renameBook(bankFile(), id, name);
    if (!next) { toast(`There is already a ledger called ${name.trim()}.`); return; }
    changeFile(next, 'Renamed ledger');
    openBooks();
    return;
  }
  const r = addBook(bankFile(), name, v('currency').value, v('like').checked ? bankData() : undefined);
  if (!r) { toast(bankBooks().length >= BOOK_LIMIT ? `You can have up to ${BOOK_LIMIT} ledgers.` : `There is already a ledger called ${name.trim()}.`); return; }
  closeLayer();
  resetView();
  changeFile(r.file, `Added ledger ${name.trim()}`);
  switchBook(r.id);
  toast(`${name.trim()} is showing. Add entries, or import a CSV from Ledgers.`, true);
}
function confirmDeleteBook(id: string) {
  const b = bankBooks().find((x) => x.id === id);
  if (!b || bankBooks().length < 2) return;
  openLayer(`${closeX()}<h3>Delete ${esc(b.name)}?</h3><p>Its ${plural(b.data.entries.length, 'entry', 'entries')}, types and categories go with it. Other ledgers are not touched.</p>
    <div class="btns"><span class="grow"></span><button class="btn" type="button" data-action="book-edit" data-id="${id}" data-focus>Keep it</button><button class="btn danger" type="button" data-action="book-delete-yes" data-id="${id}">Delete ${esc(b.name)}</button></div>`, 'Delete ledger');
}

// ---- types, categories and sub-categories ----
function openTypes() {
  const d = bankData();
  const group = (kind: Kind, title: string) => `<fieldset class="field"><legend>${title}</legend><ul class="bk-list">${typesOf(d, kind).map((t) =>
    `<li><button class="bk-main" type="button" data-action="type-edit" data-id="${t.id}"><span class="bk-ico" ${swatch(t.color)} aria-hidden="true">${stickerSvg(t.icon, 1)}</span><span class="bk-what"><b>${esc(t.name)}</b><span class="muted">${catsOf(d, t.id).length ? plural(catsOf(d, t.id).length, 'category', 'categories') : ''}</span></span><span class="muted">${plural(d.entries.filter((e) => e.type === t.id).length, 'entry', 'entries')}</span></button></li>`).join('')}</ul>
    <div class="btns"><button class="btn small" type="button" data-action="type-new" data-kind="${kind}">+ ${kind === 'income' ? 'Income' : 'Expense'} type</button></div></fieldset>`;
  openLayer(`${closeX()}<h3>Types</h3><p class="muted">Tap a type to change it, or to add and change its categories and sub-categories.${liveBooks() > 1 ? ' A change is made in every ledger, unless you say it is for this ledger only.' : ''}</p>
    <div class="stack">${group('income', 'Income')}${group('expense', 'Expenses')}
      <div class="btns"><span class="grow"></span><button class="btn primary" type="button" data-action="layer-close">Done</button></div></div>`, 'Types');
}
// Types, categories and sub-categories are shared by the ledgers in use: a change reaches all of them unless this box is ticked.
const liveBooks = () => bankBooks().filter((b) => !b.archived).length;
const hereBox = () => (liveBooks() > 1 ? `<label class="check"><input type="checkbox" name="here"><span>Only change this ledger (${esc(activeBook().name)})<br><span class="muted">Otherwise every ledger gets the change.</span></span></label>` : '');
const here = (f: HTMLElement | null) => !!f?.querySelector<HTMLInputElement>('input[name=here]')?.checked;
// A tappable picture (of a type, category or sub-category) and the grid of pictures below a form that the one tapped last is chosen from.
const pickButton = (icon: string, color: string) => `<button class="bk-ico pick" type="button" data-action="icon-for" ${swatch(color)} data-icon="${esc(pickable(icon))}" aria-label="Change the picture">${stickerSvg(icon, 1)}</button>`;
const picker = () => `<fieldset class="field" id="bk-picker" hidden><legend>Picture</legend><div class="ndoodles picons">${groupedPicks((n) =>
  `<label title="${esc(PICKER_ICONS[n].label)}"><input type="radio" name="icon" value="${n}" aria-label="${esc(PICKER_ICONS[n].label)}"><span>${stickerSvg(n, 1)}</span></label>`)}</div></fieldset>`;
const swatches = (name: string, cur: string) => `<div class="bk-sws" role="radiogroup">${COLOR_NAMES.map((k) =>
  `<label title="${COLOR_LABEL[k]}"><input type="radio" name="${name}" value="${k}" ${k === cur ? 'checked' : ''} aria-label="${COLOR_LABEL[k]}"><span style="--k: ${COLORS[k]}"></span></label>`).join('')}</div>`;

function openType(id: string | null, kind: Kind = 'expense') {
  const d = bankData(), t = id ? typeOf(d, id) : undefined;
  if (id && !t) return;
  const k = t?.kind ?? kind, cats = t ? catsOf(d, t.id) : [];
  const last = !!t && typesOf(d, k).length < 2;
  openLayer(`${closeX()}<h3>${t ? esc(t.name) : `New ${k === 'income' ? 'income' : 'expense'} type`}</h3>
    <form class="stack" id="type-form" data-id="${id ?? ''}" data-kind="${k}">
      <label class="field">Name<div class="bk-subrow">${pickButton(t?.icon ?? 'star', t?.color ?? 'grey').replace('data-action="icon-for"', 'data-action="icon-for" id="bk-type-pic"')}<input name="name" required maxlength="${LIMITS.name}" autocomplete="off" value="${esc(t?.name ?? '')}" data-focus></div></label>
      <fieldset class="field"><legend>Colour</legend>${swatches('color', t?.color ?? 'grey')}</fieldset>
      ${picker()}
      <label class="check"><input type="checkbox" name="trip" ${t?.trip ? 'checked' : ''}><span>Business trips<br><span class="muted">Counts in the balance, but is left out of the charts and the Sankey. Charts adds up what was spent and what came back, and shows a surplus or a cost.</span></span></label>
      ${k === 'expense' ? `<label class="check"><input type="checkbox" name="spend" ${t?.spend ?? true ? 'checked' : ''}><span>Counts as spending in the monthly line chart<br><span class="muted">Saving usually does not.</span></span></label>` : ''}
      ${t ? `<fieldset class="field"><legend>Categories</legend>${cats.length ? `<ul class="bk-list">${cats.map((c) => `<li><button class="bk-main" type="button" data-action="cat-edit" data-id="${c.id}"><span class="bk-ico" ${swatch(c.color)}>${stickerSvg(c.icon, 1)}</span><span class="bk-what"><b>${esc(c.name)}</b><span class="muted">${plural(subsOf(d, c.id).length, 'sub-category', 'sub-categories')}</span></span></button></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}
        <div class="btns"><button class="btn small" type="button" data-action="cat-new" data-type="${t.id}">+ Category</button></div></fieldset>` : '<p class="muted">Save it first, then you can add categories.</p>'}
      ${hereBox()}
      <div class="btns">${t && !last ? '<button class="btn danger" type="button" data-action="type-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="types-open">Back</button><button class="btn primary" type="submit">Save</button></div>
      ${last ? '<p class="muted">The last type of its kind stays.</p>' : t ? '<p class="muted">Deleting a type moves its entries to another type of the same kind.</p>' : ''}</form>`, t?.name ?? 'New type');
}
function saveTypeForm(f: HTMLFormElement) {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement), id = f.dataset.id || null;
  const r = saveTypeAll(bankFile(), activeBook().id, id, { name: v('name').value, kind: f.dataset.kind as Kind, color: f.querySelector<HTMLInputElement>('input[name=color]:checked')?.value ?? 'grey', spend: v('spend')?.checked ?? false, trip: v('trip').checked, icon: f.querySelector<HTMLElement>('#bk-type-pic')?.dataset.icon }, here(f));
  if (!r) { toast(v('name').value.trim() ? `There is already a type called ${v('name').value.trim()}, or there are too many.` : 'Give the type a name.'); return; }
  changeFile(r.file, id ? 'Changed type' : 'Added type');
  openType(r.id);
}

function openCat(id: string | null, typeId = '') {
  const d = bankData(), c = id ? catOf(d, id) : undefined;
  const tid = c?.type ?? typeId;
  if ((id && !c) || !typeOf(d, tid)) return;
  const pic = pickButton;
  const color0 = c?.color ?? 'grey';
  const row = (s: { id?: string; name: string; icon?: string }) => `<div class="bk-subrow">${pic(s.icon ?? 'star', color0)}<input name="sub" aria-label="Sub-category" maxlength="${LIMITS.name}" autocomplete="off" data-id="${s.id ?? ''}" value="${esc(s.name)}"><button class="btn small" type="button" data-action="sub-remove" aria-label="Remove ${esc(s.name || 'sub-category')}">✕</button></div>`;
  openLayer(`${closeX()}<h3>${c ? esc(c.name) : `New category in ${esc(typeOf(d, tid)!.name)}`}</h3>
    <form class="stack" id="cat-form" data-id="${id ?? ''}" data-type="${tid}">
      <label class="field">Name<div class="bk-subrow">${pic(c?.icon ?? 'star', color0).replace('data-action="icon-for"', 'data-action="icon-for" id="bk-cat-pic"')}<input name="name" required maxlength="${LIMITS.name}" autocomplete="off" value="${esc(c?.name ?? '')}" data-focus></div></label>
      <fieldset class="field"><legend>Colour <span class="muted">(its sub-categories wear it too)</span></legend>${swatches('color', color0)}</fieldset>
      <fieldset class="field"><legend>Sub-categories <span class="muted">(tap a picture to change it)</span></legend><div id="bk-subs" class="stack">${(c ? subsOf(d, c.id) : []).map(row).join('')}</div>
        <div class="btns"><button class="btn small" type="button" data-action="sub-add">+ Sub-category</button></div></fieldset>
      ${picker()}
      ${hereBox()}
      <div class="btns">${c ? '<button class="btn danger" type="button" data-action="cat-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="type-edit" data-id="${tid}">Back</button><button class="btn primary" type="submit">Save</button></div></form>`, c?.name ?? 'New category');
  (document.getElementById('bk-subs') as HTMLElement).dataset.row = row({ name: '' });
}
function saveCatForm(f: HTMLFormElement) {
  const id = f.dataset.id || null, name = (f.elements.namedItem('name') as HTMLInputElement).value;
  const subs = [...f.querySelectorAll<HTMLInputElement>('#bk-subs .bk-subrow input')].map((i) => ({ id: i.dataset.id || undefined, name: i.value, icon: i.closest('.bk-subrow')?.querySelector<HTMLElement>('.pick')?.dataset.icon }));
  const icon = f.querySelector<HTMLElement>('#bk-cat-pic')?.dataset.icon;
  const r = saveCatAll(bankFile(), activeBook().id, f.dataset.type!, id, { name, icon, color: f.querySelector<HTMLInputElement>('input[name=color]:checked')?.value ?? 'grey', subs }, here(f));
  if (!r) { toast(name.trim() ? `There is already a category called ${name.trim()} here, or there are too many.` : 'Give the category a name.'); return; }
  changeFile(r.file, id ? 'Changed category' : 'Added category');
  openType(f.dataset.type!);
}

// ---- the spreadsheet: CSV in and out ----
async function exportCsv(id: string) {
  const d = bookOf(bankFile(), id)?.data;
  if (!d) return;
  if (!d.entries.length) { toast('Nothing to export yet.'); return; }
  try {
    const where = await saveToDevice(`kitty-bank-${dayKey(todayNum())}.csv`, new TextEncoder().encode(`\uFEFF${toCsv(d)}`));
    if (where !== null) toast(`Saved ${plural(d.entries.length, 'entry', 'entries')}${where ? ` to ${where}` : ''}.`);
  } catch { toast("Couldn't save the file."); }
}
async function importFile(file: File | undefined, id: string) {
  const book = bookOf(bankFile(), id);
  if (!file || !book || book.archived) return;
  let text = '';
  try { text = await file.text(); } catch { toast("Couldn't read that file."); return; }
  const r = importCsv(book.data, text);
  if (!r) { toast("That isn't a Kitty Bank CSV: it needs date, type and amount columns."); return; }
  if (r.added) changeFile(withData(bankFile(), id, r.data), `Imported ${plural(r.added, 'entry', 'entries')}`);
  const made = [r.madeTypes.length && plural(r.madeTypes.length, 'type'), r.madeCats && plural(r.madeCats, 'category', 'categories'), r.madeSubs && plural(r.madeSubs, 'sub-category', 'sub-categories')].filter(Boolean).join(', ');
  openLayer(`${closeX()}<h3>Imported</h3><div class="stack">
    <p><b>${plural(r.added, 'entry', 'entries')}</b> added${r.duplicates ? `, ${plural(r.duplicates, 'entry', 'entries')} already there` : ''}.</p>
    ${made ? `<p class="muted">Made ${esc(made)}${r.madeTypes.length ? `: ${esc(r.madeTypes.join(', '))}. A new type does not count as spending in the line chart until you tick it in Types` : ''}.</p>` : ''}
    ${r.invalid.length ? `<p><b>${plural(r.invalid.length, 'row')}</b> left out:</p><ul class="bk-hist">${r.invalid.slice(0, 8).map((x) => `<li>Line ${x.line}: ${esc(x.why)}</li>`).join('')}${r.invalid.length > 8 ? `<li class="muted">and ${r.invalid.length - 8} more</li>` : ''}</ul>` : ''}
    <div class="btns"><span class="grow"></span>${r.added ? '<button class="btn" type="button" data-action="undo-close">Undo</button>' : ''}<button class="btn primary" type="button" data-action="layer-close" data-focus>Done</button></div></div>`, 'Imported');
}

// What an archived ledger refuses (its buttons are not drawn, but a dialog left open could still send them).
const READ_ONLY_BLOCKS = new Set(['bk-select', 'entry-pick', 'bulk-open', 'entry-new', 'entry-open', 'entry-delete', 'types-open', 'type-new', 'type-edit', 'type-delete', 'cat-new', 'cat-edit', 'cat-delete', 'sub-add', 'sub-remove']);

// =================== events ===================
// Press and hold an entry to start selecting with it picked. Android also fires `contextmenu` on a long press (and then
// cancels the pointer), so that counts as the hold too; the click that ends the hold is ignored.
const HOLD_MS = 450;
let holdTimer = 0, holdFrom = { x: 0, y: 0 }, swallow = false;
const endHold = () => clearTimeout(holdTimer);
function startSelecting(id: string) {
  endHold();
  if (selecting || archived() || tab !== 'money') return;
  selecting = true; picked = new Set([id]); swallow = true;
  navigator.vibrate?.(15);
  render();
}
const rowOf = (ev: Event) => (ev.target as HTMLElement).closest<HTMLElement>('button.bk-main[data-action="entry-open"]');
onShown('bank', 'pointerdown', (ev) => {
  const row = rowOf(ev);
  endHold();
  if (!row || selecting || archived()) return;
  holdFrom = { x: ev.clientX, y: ev.clientY };
  holdTimer = window.setTimeout(() => startSelecting(row.dataset.id ?? ''), HOLD_MS);
});
onShown('bank', 'pointermove', (ev) => { if (Math.hypot(ev.clientX - holdFrom.x, ev.clientY - holdFrom.y) > 12) endHold(); });
onShown('bank', 'pointerup', () => { endHold(); window.setTimeout(() => { swallow = false; }, 400); });
onShown('bank', 'scroll', endHold, true);
onShown('bank', 'contextmenu', (ev) => { const row = rowOf(ev); if (!row) return; ev.preventDefault(); startSelecting(row.dataset.id ?? ''); });

onShown('bank', 'click', (ev) => {
  if (swallow) { swallow = false; return; }
  const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!btn || (btn as HTMLButtonElement).disabled) return;
  const d = bankData(), id = btn.dataset.id ?? '';
  if (archived() && READ_ONLY_BLOCKS.has(btn.dataset.action ?? '')) { toast('An archived ledger cannot be changed. Bring it back first.'); return; }
  switch (btn.dataset.action) {
    case 'undo-close': { const l = undoLabel(); undo(); closeLayer(); toast(l ? `Undone: ${l}.` : 'Nothing to undo.'); break; }
    case 'undo': { const l = undoLabel(); undo(); toast(l ? `Undone: ${l}.` : 'Nothing to undo.'); break; }
    case 'bk-tab': tab = btn.dataset.tab === 'charts' ? 'charts' : 'money'; setLocal(TAB_KEY, tab); render(); break;
    case 'bk-layer': {   // a column is shown or hidden; at least one stays
      const l = btn.dataset.layer as Layer, on = layers.includes(l);
      if (on && layers.length < 2) { toast('Keep at least one column.'); break; }
      layers = LAYERS.filter((x) => (x === l ? !on : layers.includes(x)));
      setLocal(LAYERS_KEY, layers.join(','));
      render();
      break;
    }
    case 'bk-level': level = btn.dataset.level as Level; setLocal(LEVEL_KEY, level); render(); break;
    case 'book-switch': if (id !== activeBook().id) { resetView(); switchBook(id); } closeLayer(); break;
    case 'bk-filter': filterOpen = !filterOpen; render(); break;
    case 'bk-filter-reset': filter = { ...NO_FILTER }; shown = PAGE; render(); break;
    case 'bk-more': shown += PAGE; render(); break;
    case 'bk-select': selecting = !selecting; picked = new Set(); render(); break;
    case 'entry-pick': if (!picked.delete(id)) picked.add(id); render(); break;
    case 'bk-pick-all': picked = new Set(entries(d).map((e) => e.id)); render(); break;
    case 'bk-pick-none': picked = new Set(); render(); break;
    case 'bulk-open': openBulk(); break;
    case 'entry-new': openEntry(null); break;
    case 'entry-open': openEntry(id); break;
    case 'bk-kind': { const f = btn.closest('form'); if (f) setKind(f, btn.dataset.kind as Kind); break; }
    case 'entry-delete': {
      const f = $('bk-layer').querySelector<HTMLFormElement>('#entry-form');
      if (f?.dataset.id) { closeLayer(); commit(removeEntry(d, f.dataset.id), 'Deleted entry'); }
      break;
    }
    case 'books-open': openBooks(); break;
    case 'book-new': openBook(null); break;
    case 'book-edit': openBook(id); break;
    case 'book-archive': case 'book-unarchive': {
      const on = btn.dataset.action === 'book-archive', b = bankBooks().find((x) => x.id === id), next = b && setArchived(bankFile(), id, on);
      if (!b || !next) break;
      closeLayer();
      changeFile(next, `${on ? 'Archived' : 'Brought back'} ${b.name}`);
      toast(on ? `${b.name} is archived. It is read-only now, and you can still look at it.` : `${b.name} is back in use.`, true);
      break;
    }
    case 'book-delete': confirmDeleteBook($('bk-layer').querySelector<HTMLFormElement>('#book-form')?.dataset.id ?? ''); break;
    case 'book-delete-yes': {
      const b = bankBooks().find((x) => x.id === id), next = deleteBook(bankFile(), id);
      if (!b || !next) break;
      closeLayer();
      if (activeBook().id === id) resetView();
      changeFile(next, `Deleted ledger ${b.name}`);
      toast(`Deleted ${b.name}.`, true);
      break;
    }
    case 'types-open': openTypes(); break;
    case 'csv-import': if (bookOf(bankFile(), id)?.archived) toast('An archived ledger cannot be changed. Bring it back first.'); else document.getElementById('bk-file')?.click(); break;
    case 'csv-export': void exportCsv(id || activeBook().id); break;
    case 'type-new': openType(null, btn.dataset.kind as Kind); break;
    case 'type-edit': openType(id || ($('bk-layer').querySelector<HTMLFormElement>('#cat-form')?.dataset.type ?? '')); break;
    case 'type-delete': {
      const tf = $('bk-layer').querySelector<HTMLFormElement>('#type-form'), tid = tf?.dataset.id ?? '', t = typeOf(d, tid), next = deleteTypeAll(bankFile(), activeBook().id, tid, here(tf));
      if (!t || !next) { toast('The last type of its kind stays.'); break; }
      changeFile(next, `Deleted ${t.name}`);
      toast(`Deleted ${t.name}. Its entries moved to another type.`, true);
      openTypes();
      break;
    }
    case 'cat-new': openCat(null, btn.dataset.type); break;
    case 'cat-edit': openCat(id); break;
    case 'cat-delete': {
      const f = $('bk-layer').querySelector<HTMLFormElement>('#cat-form'), c = catOf(d, f?.dataset.id ?? '');
      if (!f || !c) break;
      changeFile(deleteCatAll(bankFile(), activeBook().id, c.id, here(f)), `Deleted ${c.name}`);
      toast(`Deleted ${c.name}. Its entries stay, without a category.`, true);
      openType(c.type);
      break;
    }
    case 'sub-add': {
      const box = document.getElementById('bk-subs');
      if (!box) break;
      box.insertAdjacentHTML('beforeend', box.dataset.row ?? '');
      (box.lastElementChild?.querySelector('input') as HTMLInputElement | null)?.focus();
      break;
    }
    case 'sub-remove': btn.closest('.bk-subrow')?.remove(); break;
    case 'icon-for': {   // the picker below the form works for the picture that was tapped last
      const f = btn.closest('form'), box = f?.querySelector<HTMLElement>('#bk-picker');
      if (!f || !box) break;
      f.querySelectorAll('.pick.on').forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
      box.hidden = false;
      box.querySelectorAll<HTMLInputElement>('input[name=icon]').forEach((r) => { r.checked = r.value === btn.dataset.icon; });
      box.scrollIntoView({ block: 'nearest' });
      break;
    }
  }
});

onShown('bank', 'submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  ev.preventDefault();
  if (archived() && f.id !== 'book-form') { toast('An archived ledger cannot be changed. Bring it back first.'); return; }
  if (f.id === 'entry-form') saveEntry(f);
  else if (f.id === 'bulk-form') saveBulk(f);
  else if (f.id === 'type-form') saveTypeForm(f);
  else if (f.id === 'cat-form') saveCatForm(f);
  else if (f.id === 'book-form') saveBookForm(f);
});

onShown('bank', 'change', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'bk-file') { void importFile((t as HTMLInputElement).files?.[0], t.dataset.id ?? ''); t.value = ''; return; }
  const catForm = t.closest('#cat-form, #type-form');   // the picture and the colour of a type, a category and its sub-categories
  if (catForm && t.name === 'icon') {   // a picture was chosen for the one tapped last
    const b = catForm.querySelector<HTMLElement>('.pick.on');
    if (b) { b.dataset.icon = t.value; b.innerHTML = stickerSvg(t.value, 1); }
    return;
  }
  if (catForm && t.name === 'color') { catForm.querySelectorAll<HTMLElement>('.pick').forEach((b) => b.style.setProperty('--k', colorOf(t.value))); return; }
  if (t.id === 'bk-currency') {   // the currency of the ledger whose dialog this is, showing or not
    const b = bookOf(bankFile(), t.dataset.id ?? '');
    if (b && !b.archived) changeFile(withData(bankFile(), b.id, setCurrency(b.data, t.value)), `Currency of ${b.name} is ${t.value}`);
    return;
  }
  if (t.dataset.filter) {
    if (t.dataset.filter === 'kind') filter = { ...filter, kind: t.value, type: bankData().types.some((x) => x.id === filter.type && (!t.value || x.kind === t.value)) ? filter.type : '', cat: '', sub: '' };
    else if (t.dataset.filter === 'type') filter = { ...filter, type: t.value, cat: '', sub: '' };
    else if (t.dataset.filter === 'cat') filter = { ...filter, cat: t.value, sub: '' };
    else filter = { ...filter, [t.dataset.filter]: t.value };
    shown = PAGE;
    render();
    return;
  }
  const f = t.closest('form');
  if (f?.id === 'bulk-form' && (t.name === 'type' || t.name === 'cat' || t.name === 'sub')) { fillBulk(f, t.name); return; }
  if (f?.id === 'entry-form') {
    if (t.name === 'type') { lastType = t.value; fillCats(f); }
    else if (t.name === 'cat') fillCats(f, 'cat');
  }
});

onShown('bank', 'input', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'bk-search') { query = t.value; shown = PAGE; render(); }
});

// ---- start ----
onBank(render);
onAppShown('bank', () => { renderTop(); render(); });
renderTop();
render();
bankInitialised.then(render);
initBank();
