// The Kitty Clockwork screen: numbers you note down each day, each with a range you want to stay in.
//   Log      a day (go back and forth through the days): each group's things with the day's total beside the range, red outside it,
//            and the entries behind the total; + Add notes several things at once (a meal's protein, carbs and fat)
//   Charts   one thing as a line plot over a week, a month, three months or all of it: the ideal, the minimum and the maximum are
//            drawn, and the line and its dots turn red outside the range
// Nutrients are the first group; Activity (steps, weight lifted) and Body & sleep come with it, and every group and thing can be
// added, changed and deleted in Things. The data and its rules are in ./model.ts, kept on the device by ./data.ts, the plot is drawn
// by ./charts.ts. Drawn with Habit Kitty's stylesheet and its own, in web/tracker.html.
import { onAppShown, onShown } from '../shared/apps.ts';
import { $, esc, plural } from '../shared/html.ts';
import { getLocal, setLocal } from '../shared/local.ts';
import { makeLayer } from '../shared/layer.ts';
import { closeX, homeButton, playerButton, settingsButton, titleBar } from '../shared/ui.ts';
import { change, initTracker, onTrack, trackData, trackInitialised, trackReady, undo, undoLabel } from './data.ts';
import { trackSvg } from './charts.ts';
import {
  COLORS, COLOR_NAMES, HOWS, LIMITS, addEntries, colorOf, deleteGroup, deleteMetric, dayKey, editEntry, entriesOn, entryOf, groupOf, isDay, metricOf, metricsOf, parseDay,
  parseValue, rangeText, removeEntry, saveGroup, saveMetric, series, statsOf, statusOf, todayNum, totalOn, withUnit, type Metric, type TrackData,
} from './model.ts';

const TAB_KEY = 'hk-tracker-tab', METRIC_KEY = 'hk-tracker-metric', PERIOD_KEY = 'hk-tracker-period';
type Tab = 'log' | 'charts';
const PERIODS = [['7', '7 days'], ['30', '30 days'], ['90', '3 months'], ['all', 'All']] as const;
let tab: Tab = getLocal(TAB_KEY) === 'charts' ? 'charts' : 'log';
let day = dayKey(todayNum());
let period: string = PERIODS.find(([p]) => p === getLocal(PERIOD_KEY))?.[0] ?? '30';
let chosen = getLocal(METRIC_KEY) ?? '';

// ---- the toast, with Undo when the change can be undone ----
let toastTimer = 0;
function toast(text: string, canUndo = false) {
  const el = $('tk-toast');
  el.innerHTML = `${esc(text)}${canUndo ? ' <button class="linkish" type="button" data-action="undo">Undo</button>' : ''}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), canUndo ? 6000 : 3200);
}
const commit = (next: TrackData | null, label: string, failure = 'Nothing changed.'): boolean => {
  if (!next) { toast(failure); return false; }
  change(next, label);
  toast(label, true);
  return true;
};

const renderTop = () => { $('tk-top').innerHTML = titleBar('Clockwork', '', homeButton() + playerButton() + settingsButton()); };
const swatch = (c: string) => `style="--k: ${colorOf(c)}"`;
const dayText = (k: string) => {
  const t = todayNum(), n = parseDay(k);
  if (n === t) return 'Today';
  if (n === t - 1) return 'Yesterday';
  return new Date(`${k}T00:00:00Z`).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: n < t - 300 ? 'numeric' : undefined, timeZone: 'UTC' });
};

// ---- the log ----
// The bar under a thing: its day total against the ideal (or else the maximum, or the minimum), red when it is outside the range.
function barHtml(m: Metric, value: number | null, partial: boolean): string {
  const ref = m.ideal ?? m.max ?? m.min;
  if (value === null || ref === null || ref <= 0) return '';
  const bad = ['low', 'high'].includes(statusOf(m, value, partial));
  return `<span class="tk-bar${bad ? ' bad' : ''}" ${swatch(m.color)} aria-hidden="true"><i style="width: ${Math.min(100, Math.round((value / ref) * 100))}%"></i></span>`;
}
function metricRow(d: TrackData, m: Metric): string {
  const list = entriesOn(d, m.id, day), value = totalOn(d, m, day), partial = parseDay(day) === todayNum() && m.how === 'sum';
  const st = statusOf(m, value, partial), bad = st === 'low' || st === 'high';
  const note = st === 'high' ? 'over the maximum' : st === 'low' ? 'under the minimum' : '';
  return `<li class="tk-metric">
    <div class="tk-head"><span class="tk-dot" ${swatch(m.color)} aria-hidden="true"></span><span class="tk-what"><b>${esc(m.name)}</b><span class="muted">${esc(rangeText(m))}</span></span>
      <span class="tk-val${bad ? ' bad' : st === 'ok' ? ' ok' : ''}">${value === null ? '—' : esc(withUnit(m, value))}${note ? `<span class="tk-flag">${note}</span>` : ''}</span></div>
    ${barHtml(m, value, partial)}
    ${list.length ? `<ul class="tk-entries">${list.map((e) => `<li><button class="tk-entry" type="button" data-action="entry-open" data-id="${e.id}"><span>${esc(withUnit(m, e.value))}</span><span class="muted">${esc(e.note)}</span></button></li>`).join('')}</ul>` : ''}</li>`;
}
function logHtml(d: TrackData): string {
  const t = todayNum(), n = parseDay(day);
  const nav = `<div class="tk-nav"><button class="btn" type="button" data-action="day-prev" aria-label="Previous day">‹</button>
    <label class="tk-day"><span class="sr-only">Day</span><input type="date" id="tk-date" value="${day}" max="${dayKey(t)}"><b>${esc(dayText(day))}</b></label>
    <button class="btn" type="button" data-action="day-next" aria-label="Next day" ${n >= t ? 'disabled' : ''}>›</button>
    ${n === t ? '' : '<button class="btn small" type="button" data-action="day-today">Today</button>'}</div>`;
  const groups = d.groups.map((g) => {
    const ms = metricsOf(d, g.id);
    return `<section class="panel tk-group"><div class="tk-gh"><h3>${esc(g.name)}</h3><button class="btn small primary" type="button" data-action="add-open" data-id="${g.id}" ${ms.length ? '' : 'disabled'}>+ Add</button></div>
      ${ms.length ? `<ul class="tk-list">${ms.map((m) => metricRow(d, m)).join('')}</ul>` : '<p class="muted">Nothing tracked here yet. Add a thing in Things.</p>'}</section>`;
  }).join('');
  return `${nav}${groups}<div class="btns"><button class="btn" type="button" data-action="things-open">Things</button></div>`;
}

// ---- the charts ----
function chartsHtml(d: TrackData): string {
  const m = metricOf(d, chosen) ?? d.metrics[0];
  if (!m) return '<div class="panel"><p class="muted">Nothing tracked yet. Add a thing in Things.</p><div class="btns"><button class="btn" type="button" data-action="things-open">Things</button></div></div>';
  const t = todayNum(), all = series(d, m.id);
  const from = period === 'all' ? (all[0]?.n ?? t) : t - (Number(period) - 1), to = period === 'all' ? Math.max(all[all.length - 1]?.n ?? t, t) : t;
  const points = series(d, m.id, from, to), st = statsOf(m, points, t);
  const picker = `<label class="field">Thing<select id="tk-metric">${d.groups.map((g) => `<optgroup label="${esc(g.name)}">${metricsOf(d, g.id).map((x) => `<option value="${x.id}" ${x.id === m.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  const seg = `<div class="seg" role="group" aria-label="Period">${PERIODS.map(([p, l]) => `<button type="button" data-action="period" data-period="${p}" aria-pressed="${p === period}">${l}</button>`).join('')}</div>`;
  const plot = points.length
    ? `<div class="tk-plot">${trackSvg(m, points, from, to)}</div>
      <ul class="bk-legend inline tk-key"><li><i style="--k: ${COLORS[m.color]}"></i><span>${esc(m.name)}</span></li>${m.min !== null || m.max !== null ? `<li><i style="--k: ${COLORS.red}"></i><span>Outside the range</span></li>` : ''}${m.ideal !== null ? `<li><i style="--k: ${COLORS.green}"></i><span>Ideal</span></li>` : ''}</ul>`
    : `<p class="muted">No ${esc(m.name.toLowerCase())} noted in this time yet.</p>`;
  const stats = points.length ? `<ul class="tk-stats"><li><span class="muted">Average</span><b>${esc(withUnit(m, st.average!))}</b></li><li><span class="muted">Latest</span><b>${esc(withUnit(m, st.latest!))}</b></li>
    <li><span class="muted">${st.ranged ? 'In range' : 'Days noted'}</span><b>${st.ranged ? `${st.inRange} of ${st.days}` : st.days}</b></li></ul>` : '';
  return `<section class="panel"><h3>${esc(m.name)}</h3><p class="muted">${esc(rangeText(m))}. <button class="linkish" type="button" data-action="metric-edit" data-id="${m.id}">Set the range</button></p>
      ${picker}${seg}${plot}${stats}</section>`;
}

function render() {
  if (!trackReady()) { $('tk-body').innerHTML = '<div class="panel"><p class="muted">Loading…</p></div>'; return; }
  const d = trackData();
  $('tk-body').innerHTML = `<div class="seg tk-tabs" role="tablist" aria-label="Clockwork">${([['log', 'Log'], ['charts', 'Charts']] as const).map(([k, l]) => `<button type="button" role="tab" data-action="tk-tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>
    ${tab === 'log' ? logHtml(d) : chartsHtml(d)}`;
}

// ---- dialogs ----
const dialog = makeLayer('tracker', { id: 'tk-layer', host: () => $('tk-layer-host'), panelClass: 'tk-dialog', focus: '[data-focus], input:not([type=hidden]), button' });
const openLayer = (html: string, label: string) => dialog.open(html, label);
const closeLayer = () => dialog.close();
const options = (rows: [string, string][], cur: string) => rows.map(([v, t]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`).join('');
const form = (id: string) => $('tk-layer').querySelector<HTMLFormElement>(`#${id}`);

// + Add: one number for each thing of the group, for the day showing; the ones left empty are not noted.
function openAdd(groupId: string) {
  const d = trackData(), g = groupOf(d, groupId);
  if (!g) return;
  const ms = metricsOf(d, groupId);
  openLayer(`${closeX()}<h3>Add to ${esc(g.name)}</h3>
    <form class="stack" id="add-form" data-group="${g.id}">
      <label class="field">Day<input type="date" name="day" required value="${day}" max="${dayKey(todayNum())}"></label>
      <label class="field">Note <span class="muted">(what it was: Lunch, a walk)</span><input name="note" maxlength="${LIMITS.note}" autocomplete="off"></label>
      <fieldset class="field"><legend>How much <span class="muted">(leave out what you did not note)</span></legend><div class="tk-inputs">${ms.map((m, i) =>
        `<label class="tk-in"><span>${esc(m.name)}${m.unit ? ` <span class="muted">${esc(m.unit)}</span>` : ''}</span><input name="v-${m.id}" inputmode="decimal" autocomplete="off" placeholder="0" ${i === 0 ? 'data-focus' : ''}></label>`).join('')}</div></fieldset>
      <div class="btns"><span class="grow"></span><button class="btn" type="button" data-action="layer-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`, `Add to ${g.name}`);
}
function saveAdd(f: HTMLFormElement) {
  const d = trackData(), v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value;
  if (!isDay(v('day'))) { toast('Pick a day.'); return; }
  const values: { metric: string; value: number }[] = [];
  for (const m of metricsOf(d, f.dataset.group!)) {
    const raw = v(`v-${m.id}`).trim();
    if (!raw) continue;
    const value = parseValue(raw);
    if (value === null) { toast(`${m.name}: ${raw} is not a number.`); return; }
    values.push({ metric: m.id, value });
  }
  if (!values.length) { toast('Type at least one number.'); return; }
  const r = addEntries(d, v('day'), v('note'), values);
  if (!r) { toast("Couldn't save that."); return; }
  day = v('day');
  closeLayer();
  commit(r.data, values.length === 1 ? 'Added 1 entry' : `Added ${values.length} entries`);
}
function openEntry(id: string) {
  const d = trackData(), e = entryOf(d, id), m = e && metricOf(d, e.metric);
  if (!e || !m) return;
  openLayer(`${closeX()}<h3>${esc(m.name)}</h3>
    <form class="stack" id="entry-form" data-id="${e.id}">
      <label class="field">${esc(m.name)}${m.unit ? ` (${esc(m.unit)})` : ''}<input name="value" inputmode="decimal" autocomplete="off" required value="${e.value}" data-focus></label>
      <label class="field">Day<input type="date" name="day" required value="${e.day}" max="${dayKey(todayNum())}"></label>
      <label class="field">Note<input name="note" maxlength="${LIMITS.note}" autocomplete="off" value="${esc(e.note)}"></label>
      <div class="btns"><button class="btn danger" type="button" data-action="entry-delete">Delete</button><span class="grow"></span>
        <button class="btn" type="button" data-action="layer-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`, `Change ${m.name}`);
}
function saveEntry(f: HTMLFormElement) {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value, value = parseValue(v('value'));
  if (value === null) { toast('Type a number.'); return; }
  if (!isDay(v('day'))) { toast('Pick a day.'); return; }
  const next = editEntry(trackData(), f.dataset.id!, { day: v('day'), value, note: v('note') });
  if (!next) { toast("Couldn't save that."); return; }
  closeLayer();
  commit(next, 'Changed entry');
}

// Things: the groups with their things, to change, add and delete.
function openThings() {
  const d = trackData();
  openLayer(`${closeX()}<h3>Things</h3><p class="muted">Everything you track, in groups. Tap a thing to change its unit, how a day is counted and its range.</p>
    <div class="stack">${d.groups.map((g) => `<fieldset class="field"><legend>${esc(g.name)}</legend>
      <ul class="tk-things">${metricsOf(d, g.id).map((m) => `<li><button class="tk-entry" type="button" data-action="metric-edit" data-id="${m.id}"><span class="tk-dot" ${swatch(m.color)}></span><span class="tk-what"><b>${esc(m.name)}</b><span class="muted">${esc(m.unit || 'no unit')} · ${esc(rangeText(m))}</span></span></button></li>`).join('')}</ul>
      <div class="btns"><button class="btn small" type="button" data-action="metric-new" data-id="${g.id}">+ Thing</button><button class="btn small" type="button" data-action="group-edit" data-id="${g.id}">Rename or delete group</button></div></fieldset>`).join('')}
      <div class="btns"><button class="btn small" type="button" data-action="group-new">+ Group</button><span class="grow"></span><button class="btn primary" type="button" data-action="layer-close">Done</button></div></div>`, 'Things');
}
const swatches = (cur: string) => `<div class="bk-sws" role="radiogroup">${COLOR_NAMES.map((k) =>
  `<label title="${k}"><input type="radio" name="color" value="${k}" ${k === cur ? 'checked' : ''} aria-label="${k}"><span style="--k: ${COLORS[k]}"></span></label>`).join('')}</div>`;
const numText = (n: number | null) => (n === null ? '' : String(n));
function openMetric(id: string | null, groupId = '') {
  const d = trackData(), m = id ? metricOf(d, id) : undefined;
  if (id && !m) return;
  const g = m?.group ?? groupId;
  if (!groupOf(d, g)) return;
  openLayer(`${closeX()}<h3>${m ? esc(m.name) : 'New thing'}</h3>
    <form class="stack" id="metric-form" data-id="${id ?? ''}">
      <label class="field">Name<input name="name" required maxlength="${LIMITS.name}" autocomplete="off" value="${esc(m?.name ?? '')}" placeholder="Protein" data-focus></label>
      <div class="tk-two"><label class="field">Unit<input name="unit" maxlength="${LIMITS.unit}" autocomplete="off" value="${esc(m?.unit ?? '')}" placeholder="g"></label>
        <label class="field">Group<select name="group">${options(d.groups.map((x): [string, string] => [x.id, x.name]), g)}</select></label></div>
      <label class="field">A day counts as<select name="how">${options(HOWS, m?.how ?? 'sum')}</select></label>
      <fieldset class="field"><legend>Colour</legend>${swatches(m?.color ?? 'teal')}</fieldset>
      <fieldset class="field"><legend>Range <span class="muted">(leave empty for none)</span></legend>
        <p class="muted">Outside the minimum and the maximum the day, its dot and the line turn red. A total that is still growing today is only red above the maximum.</p>
        <div class="tk-three"><label class="field">Min<input name="min" inputmode="decimal" autocomplete="off" value="${numText(m?.min ?? null)}"></label>
          <label class="field">Ideal<input name="ideal" inputmode="decimal" autocomplete="off" value="${numText(m?.ideal ?? null)}"></label>
          <label class="field">Max<input name="max" inputmode="decimal" autocomplete="off" value="${numText(m?.max ?? null)}"></label></div></fieldset>
      <div class="btns">${m ? '<button class="btn danger" type="button" data-action="metric-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="things-open">Back</button><button class="btn primary" type="submit">Save</button></div></form>`, m?.name ?? 'New thing');
}
function saveMetricForm(f: HTMLFormElement) {
  const el = (n: string) => (f.elements.namedItem(n) as HTMLInputElement), id = f.dataset.id || null;
  const opt = (n: string): number | null | undefined => { const t = el(n).value.trim(); return t ? parseValue(t) : null; };
  const [min, ideal, max] = [opt('min'), opt('ideal'), opt('max')];
  if ([min, ideal, max].some((x) => x === undefined) || [el('min'), el('ideal'), el('max')].some((i) => i.value.trim() && parseValue(i.value) === null)) { toast('The range takes numbers.'); return; }
  const edit = { group: el('group').value, name: el('name').value, unit: el('unit').value, how: el('how').value, color: f.querySelector<HTMLInputElement>('input[name=color]:checked')?.value ?? 'grey', ideal, min, max };
  const r = saveMetric(trackData(), id, edit as Parameters<typeof saveMetric>[2]);
  if (!r) {
    const why = !edit.name.trim() ? 'Give it a name.' : metricsOf(trackData(), edit.group).some((m) => m.id !== id && m.name.trim().toLowerCase() === edit.name.trim().toLowerCase()) ? `${edit.name.trim()} is already in this group.` : null;
    toast(why ?? (min !== null && max !== null && min > max ? 'The minimum is above the maximum.' : ideal !== null && ((min !== null && ideal < min) || (max !== null && ideal > max)) ? 'The ideal has to sit between the minimum and the maximum.' : 'There are too many things.'));
    return;
  }
  chosen = r.id; setLocal(METRIC_KEY, chosen);
  change(r.data, id ? 'Changed thing' : 'Added thing');
  openThings();
}
function openGroup(id: string | null) {
  const d = trackData(), g = id ? groupOf(d, id) : undefined;
  if (id && !g) return;
  openLayer(`${closeX()}<h3>${g ? esc(g.name) : 'New group'}</h3>
    <form class="stack" id="group-form" data-id="${id ?? ''}">
      <label class="field">Name<input name="name" required maxlength="${LIMITS.name}" autocomplete="off" value="${esc(g?.name ?? '')}" placeholder="Nutrients" data-focus></label>
      ${g ? `<p class="muted">${plural(metricsOf(d, g.id).length, 'thing')} in it. Deleting the group deletes them and all their entries.</p>` : ''}
      <div class="btns">${g && d.groups.length > 1 ? '<button class="btn danger" type="button" data-action="group-delete">Delete</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-action="things-open">Back</button><button class="btn primary" type="submit">Save</button></div></form>`, g?.name ?? 'New group');
}

// =================== events ===================
const shiftDay = (by: number) => { day = dayKey(Math.min(todayNum(), parseDay(day) + by)); render(); };
onShown('tracker', 'click', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!btn || (btn as HTMLButtonElement).disabled) return;
  const d = trackData(), id = btn.dataset.id ?? '';
  switch (btn.dataset.action) {
    case 'undo-close': { const l = undoLabel(); undo(); closeLayer(); toast(l ? `Undone: ${l}.` : 'Nothing to undo.'); break; }
    case 'undo': { const l = undoLabel(); undo(); toast(l ? `Undone: ${l}.` : 'Nothing to undo.'); break; }
    case 'tk-tab': tab = btn.dataset.tab === 'charts' ? 'charts' : 'log'; setLocal(TAB_KEY, tab); render(); break;
    case 'day-prev': shiftDay(-1); break;
    case 'day-next': shiftDay(1); break;
    case 'day-today': day = dayKey(todayNum()); render(); break;
    case 'period': period = btn.dataset.period ?? '30'; setLocal(PERIOD_KEY, period); render(); break;
    case 'add-open': openAdd(id); break;
    case 'entry-open': openEntry(id); break;
    case 'entry-delete': { const f = form('entry-form'); if (f?.dataset.id) { closeLayer(); commit(removeEntry(d, f.dataset.id), 'Deleted entry'); } break; }
    case 'things-open': openThings(); break;
    case 'metric-new': openMetric(null, id); break;
    case 'metric-edit': openMetric(id); break;
    case 'metric-delete': {
      const f = form('metric-form'), m = metricOf(d, f?.dataset.id ?? '');
      if (!m) break;
      const n = d.entries.filter((e) => e.metric === m.id).length;
      change(deleteMetric(d, m.id), `Deleted ${m.name}`);
      toast(`Deleted ${m.name}${n ? ` and its ${plural(n, 'entry', 'entries')}` : ''}.`, true);
      openThings();
      break;
    }
    case 'group-new': openGroup(null); break;
    case 'group-edit': openGroup(id); break;
    case 'group-delete': {
      const f = form('group-form'), g = groupOf(d, f?.dataset.id ?? ''), next = g && deleteGroup(d, g.id);
      if (!g || !next) { toast('The last group stays.'); break; }
      change(next, `Deleted ${g.name}`);
      toast(`Deleted ${g.name}.`, true);
      openThings();
      break;
    }
  }
});

onShown('tracker', 'submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  ev.preventDefault();
  if (f.id === 'add-form') saveAdd(f);
  else if (f.id === 'entry-form') saveEntry(f);
  else if (f.id === 'metric-form') saveMetricForm(f);
  else if (f.id === 'group-form') {
    const name = (f.elements.namedItem('name') as HTMLInputElement).value, id = f.dataset.id || null, r = saveGroup(trackData(), id, name);
    if (!r) { toast(name.trim() ? `There is already a group called ${name.trim()}, or there are too many.` : 'Give the group a name.'); return; }
    change(r.data, id ? 'Renamed group' : 'Added group');
    openThings();
  }
});

onShown('tracker', 'change', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'tk-date') { if (isDay(t.value) && parseDay(t.value) <= todayNum()) { day = t.value; render(); } return; }
  if (t.id === 'tk-metric') { chosen = t.value; setLocal(METRIC_KEY, chosen); render(); }
});

// ---- start ----
onTrack(render);
onAppShown('tracker', () => { day = dayKey(Math.min(todayNum(), parseDay(day))); renderTop(); render(); });
renderTop();
render();
trackInitialised.then(render);
initTracker();
