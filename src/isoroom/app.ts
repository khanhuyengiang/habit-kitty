// The Kitty Isometric Room screen: a room seen from the corner, with your kitties in it, that you can furnish.
//   the room     the kitties from Habit Kitty live here: they sit, wander about, climb onto the sofa and sleep in the bed at night
//   the rooms    the living room and the blue room, each furnished on its own (any piece can go in either)
//   Decorate     pick a piece from the shop (seats, beds, things for cats, storage, decor, rugs, walls) and tap the floor or a wall to put
//                it down; drag a piece to move it, Turn it a quarter, or Remove it
// The rules (what fits where, where a kitty can be) are in ./model.ts, the pictures in ./art.ts. The room is kept on this device
// (not yet in the backup or the sync). Drawn with Habit Kitty's stylesheet and its own, in web/isoroom.html.
import { onAppShown, onShown, shownApp } from '../shared/apps.ts';
import { petHeartSvg } from '../shared/art.ts';
import { $, esc } from '../shared/html.ts';
import { getLocal, readJson, setLocal, writeJson } from '../shared/local.ts';
import { onSheetChange, sheetCatSvg, sheetSize } from '../shared/kittysheet.ts';
import { PALETTE as T } from '../shared/palette.ts';
import { BODY_H, BODY_W, FURS, NAP_H, NAP_W, bodySvg, lookOf, napSvg, type CatLook } from '../shared/pixelcat.ts';
import { habitStats } from '../shared/stats.ts';
import { appBar, showToast } from '../shared/ui.ts';
import { placeOf, previewSvg, shellSvg, spanOf, spriteOf, type Phase } from './art.ts';
import { onPieces } from './pieces.ts';
import {
  GROUPS, KINDS, N, ORIGIN, ROOMS, SCENE_H, SCENE_W, add, canTurn, depthOf, fits, kindOf, move, orderOf, remove, sanitize, setRoom, sizeOf, spotKey, spotsOf, starterLayout, tileAt, toScreen, turn,
  type Group, type Item, type Layout, type RoomId, type Spot,
} from './model.ts';

// Two rooms, each furnished on its own (the living room keeps the key it always had).
const ZOOM_KEY = 'hk-isoroom-zoom', ROOM_KEY = 'hk-isoroom-room', HABIT_SAVE = 'habit-kitty-save-v1';
const layoutKey = (r: RoomId) => (r === 'living' ? 'hk-isoroom-v1' : `hk-isoroom-${r}-v1`);
let roomId: RoomId = getLocal(ROOM_KEY) === 'blue' ? 'blue' : 'living';
setRoom(roomId);
let layout: Layout = sanitize(readJson(layoutKey(roomId)) ?? starterLayout(roomId), roomId);
const save = (l: Layout) => { layout = l; writeJson(layoutKey(roomId), layout); };
function switchRoom(r: RoomId) {
  if (r === roomId) return;
  roomId = r; setLocal(ROOM_KEY, r); setRoom(r);
  layout = sanitize(readJson(layoutKey(r)) ?? starterLayout(r), r);
  pets.clear(); placing = null; selected = null; preview = null; drag = null;
  $('iso-room').innerHTML = '';                       // (so the new room opens in its middle)
  renderRooms(); renderRoom(); renderPanel();
}
const renderRooms = () => {
  $('iso-rooms').innerHTML = ROOMS.map((r) => `<button type="button" data-action="iso-room" data-id="${r.id}" aria-pressed="${r.id === roomId}">${esc(r.name)}</button>`).join('');
};

// ---- what is being done ----
let decorating = false;
let placing: string | null = null;       // a kind picked in the shop, waiting for a tap on the floor or a wall
let selected: string | null = null;      // a piece in the room
let group: Group = 'seat';
let preview: { item: Item; ok: boolean } | null = null;
let pan: { x: number; y: number; l: number; t: number } | null = null;
let panned = false;                      // the pointer moved the room about, so the tap that ends it is not a click
let zoom: 'fit' | 'real' = getLocal(ZOOM_KEY) === 'fit' ? 'fit' : 'real';
let drag: { id: string; gx: number; gy: number; from: { x: number; y: number }; moved: boolean } | null = null;

const toast = (t: string) => showToast($('iso-toast'), t);
const now = () => new Date(Date.now() + habitStats().offsetHours * 3_600_000);
const phaseNow = (): Phase => { const h = now().getHours(); return h >= 8 && h < 17 ? 'day' : (h >= 6 && h < 8) || (h >= 17 && h < 20) ? 'dusk' : 'night'; };
const asleepNow = () => { const h = now().getHours(); return h >= 22 || h < 6; };
const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const px = (n: number) => `calc(${n} * var(--px))`;

// ---- the kitties: the ones that live in Habit Kitty's room (read from its save, never changed here) ----
interface Kitty { id: string; name: string; look: CatLook; guest?: boolean }
function readKitties(): Kitty[] {
  const cats = readJson<{ state?: { cats?: { id: string; name: string; status: string; look?: CatLook }[] } }>(HABIT_SAVE)?.state?.cats ?? [];
  const home = cats.filter((c) => c.status === 'alive').slice(0, 8).map((c) => ({ id: c.id, name: c.name, look: lookOf(c) }));
  return home.length ? home : [{ id: 'guest', name: 'Mochi', look: { fur: FURS[0], pattern: 'plain' }, guest: true }];
}
let kitties: Kitty[] = readKitties();

interface Pet { spot: Spot; w: number; h: number; nap: boolean; flip: boolean; busy: boolean }
const pets = new Map<string, Pet>();

const haveAnim = (a: string) => sheetSize(a) !== null;
const NAPS = ['nap', 'nap2', 'nap3', 'nap4'];
const napOf = (id: string) => { const have = NAPS.filter(haveAnim); return have.length ? have[hash(id) % have.length] : 'nap'; };
// A pose of the sheet as a picture (or the kitty the code draws, when the sheet has not got it).
function poseOf(k: Kitty, anim: string, flip: boolean): { svg: string; w: number; h: number } {
  const nap = anim.startsWith('nap'), real = haveAnim(anim) ? anim : nap ? 'nap' : 'idle';
  const svg = sheetCatSvg(real, k.look, nap ? 'nap' : 'sit', hash(k.id), false, flip);
  const size = svg && sheetSize(real);
  if (svg && size) return { svg, w: size[0], h: size[1] };
  return nap ? { svg: napSvg(k.look), w: NAP_W, h: NAP_H } : { svg: bodySvg('happy', k.look, hash(k.id)), w: BODY_W, h: BODY_H };
}
const itemOf = (id?: string) => layout.items.find((i) => i.id === id);
// Which things the kitty is in front of or behind: its tile, or the piece it is on.
const petZ = (s: Spot) => { const on = itemOf(s.on); return on ? depthOf(on.x, on.y, sizeOf(on).w, sizeOf(on).d) * 100 + 99 : (s.x + s.y + 2) * 100 + 50; };
function put(el: HTMLElement, p: Pet) {
  const [fx, fy] = toScreen(p.spot.x + 0.5, p.spot.y + 0.5, p.spot.z);
  el.style.left = px(Math.round(fx - p.w / 2)); el.style.top = px(Math.round(fy - p.h)); el.style.zIndex = String(petZ(p.spot));
}
function setPose(el: HTMLElement, k: Kitty, p: Pet, anim: string, flip: boolean) {
  const pose = poseOf(k, anim, flip), tpl = document.createElement('template');
  tpl.innerHTML = pose.svg;
  el.querySelector('svg.sprite')?.replaceWith(tpl.content.firstElementChild as Element);
  p.w = pose.w; p.h = pose.h; p.flip = flip;
  el.style.transition = 'none';
  put(el, p);
  void el.offsetWidth;
  el.style.transition = '';
}
const taken = (except?: string) => new Set([...pets].filter(([id]) => id !== except).map(([, p]) => spotKey(p.spot)));
const freeSpots = (except?: string) => { const t = taken(except); return spotsOf(layout.items).filter((s) => !t.has(spotKey(s))); };
const pick = <A>(list: A[]): A | undefined => list[Math.floor(Math.random() * list.length)];
// Where a kitty sleeps: in a bed, else a cat bed, an armchair, a chair; failing those, on the floor.
const SLEEP_ORDER = ['bed', 'petbed', 'armchair', 'chairblue', 'chairgreen', 'blue-sofa', 'sofa'];
function sleepSpot(id: string): Spot | undefined {
  const free = freeSpots(id);
  for (const kind of SLEEP_ORDER) { const s = free.find((f) => itemOf(f.on)?.kind === kind); if (s) return s; }
  return pick(free);
}

const feet = (s: Spot) => toScreen(s.x + 0.5, s.y + 0.5, s.z);
function petHtml(k: Kitty, p: Pet): string {
  const pose = poseOf(k, p.nap ? napOf(k.id) : 'idle', p.flip);
  p.w = pose.w; p.h = pose.h;
  return `<div class="pet${p.nap ? ' napping' : ''}" data-id="${esc(k.id)}">${pose.svg}${p.nap ? '<b class="zz">z z</b>' : ''}<em>${esc(k.name)}</em></div>`;
}
// Puts every kitty where it should be: new ones on a spot, and ones whose spot is gone (a piece was put on it) on another.
function syncPets(): void {
  const layer = $('iso-cats');
  if (!layer) return;
  for (const id of [...pets.keys()]) if (!kitties.some((k) => k.id === id)) { pets.delete(id); layer.querySelector(`.pet[data-id="${CSS.escape(id)}"]`)?.remove(); }
  const sleep = asleepNow();
  for (const k of kitties) {
    let p = pets.get(k.id), el: HTMLElement | null = layer.querySelector<HTMLElement>(`.pet[data-id="${CSS.escape(k.id)}"]`);
    const valid = p && spotsOf(layout.items).some((s) => spotKey(s) === spotKey(p!.spot) && s.z === p!.spot.z && s.on === p!.spot.on);
    if (p?.busy && valid) continue;
    if (!p || !valid) {
      const spot = (sleep ? sleepSpot(k.id) : pick(freeSpots(k.id))) ?? spotsOf(layout.items)[0];
      if (!spot) continue;
      p = { spot, w: 0, h: 0, nap: sleep, flip: (hash(k.id) & 1) === 1, busy: false };
      pets.set(k.id, p);
      el?.remove(); el = null;
    }
    if (!el) {
      layer.insertAdjacentHTML('beforeend', petHtml(k, p));
      el = layer.querySelector<HTMLElement>(`.pet[data-id="${CSS.escape(k.id)}"]`)!;
    } else if (p.nap !== sleep) { p.nap = sleep; el.classList.toggle('napping', sleep); el.querySelector('.zz')?.remove(); if (sleep) el.insertAdjacentHTML('afterbegin', '<b class="zz">z z</b>'); setPose(el, k, p, sleep ? napOf(k.id) : 'idle', p.flip); }
    put(el, p);
  }
}

// A kitty walks to another spot: the walking pose, the way it is going, the room's pixels at a steady pace; then it sits (or sleeps).
async function walkTo(k: Kitty, to: Spot, thenNap: boolean) {
  const el = $('iso-cats').querySelector<HTMLElement>(`.pet[data-id="${CSS.escape(k.id)}"]`), p = pets.get(k.id);
  if (!el || !p || p.busy) return;
  p.busy = true;
  try {
    const [x0, y0] = feet(p.spot), [x1, y1] = feet(to), dx = x1 - x0;
    const flip = Math.abs(dx) < 2 ? p.flip : dx > 0;   // the sprites face left
    if (p.nap) { p.nap = false; el.classList.remove('napping'); el.querySelector('.zz')?.remove(); }
    setPose(el, k, p, haveAnim('walk') ? 'walk' : 'idle', flip);
    const ms = Math.max(900, Math.min(4200, Math.hypot(dx, y1 - y0) * 40));
    p.spot = to;
    el.style.transition = `left ${ms}ms linear, top ${ms}ms linear`;
    put(el, p);
    await wait(ms);
    p.nap = thenNap;
    el.classList.toggle('napping', thenNap);
    if (thenNap) el.insertAdjacentHTML('afterbegin', '<b class="zz">z z</b>');
    setPose(el, k, p, thenNap ? napOf(k.id) : 'idle', flip);
  } finally { p.busy = false; }
  syncPets();
}

// What they do now and then: go to bed when it is night and get up in the morning, and wander about by day (one kitty at a time).
let shownPhase: Phase = phaseNow();
function tick() {
  if (shownApp() !== 'isoroom' || document.hidden) return;
  const ph = phaseNow();
  if (ph !== shownPhase) { shownPhase = ph; $('iso-scene').className = `room iso ${ph}${decorating ? ' decorating' : ''}`; renderItems(); }   // the light follows the clock
  if (decorating) return;
  const sleep = asleepNow(), free = kitties.filter((k) => pets.has(k.id) && !pets.get(k.id)!.busy);
  const off = free.find((k) => pets.get(k.id)!.nap !== sleep);
  if (off) {
    const p = pets.get(off.id)!, el = $('iso-cats').querySelector<HTMLElement>(`.pet[data-id="${CSS.escape(off.id)}"]`), bed = sleep ? sleepSpot(off.id) : undefined;
    if (bed) void walkTo(off, bed, true);
    else if (el) { p.nap = sleep; el.classList.toggle('napping', sleep); el.querySelector('.zz')?.remove(); if (sleep) el.insertAdjacentHTML('afterbegin', '<b class="zz">z z</b>'); setPose(el, off, p, sleep ? napOf(off.id) : 'idle', p.flip); }
    return;
  }
  if (sleep || Math.random() > 0.3) return;
  const k = pick(free);
  if (!k) return;
  const spots = freeSpots(k.id), perches = spots.filter((s) => s.on), to = perches.length && Math.random() < 0.45 ? pick(perches) : pick(spots);
  if (to) void walkTo(k, to, false);
}
setInterval(tick, 2500);

// ---- the room ----
const wallPoly = (wall: 'L' | 'R', a0: number, a1: number, z0: number, z1: number) => {
  const p = (a: number, z: number) => [ORIGIN[0] + (wall === 'R' ? 2 * a : -2 * a), ORIGIN[1] + a - z];
  return [p(a0, z0), p(a1, z0), p(a1, z1), p(a0, z1)].map((q) => q.join(',')).join(' ');
};
const diamond = (x: number, y: number, w = 1, d = 1) => [toScreen(x, y), toScreen(x + w, y), toScreen(x + w, y + d), toScreen(x, y + d)].map((q) => q.join(',')).join(' ');
// A wall piece's tile along its wall (counted from the corner) where the picture hangs it, and how far it moves to be at another tile.
const homeSlot = (kind: string) => { const [a, b] = spanOf(kind), cx = (a + b) / 2; return (kindOf(kind)?.wall === 'R' ? cx - ORIGIN[0] : ORIGIN[0] - cx) / 16 - 0.5; };
const shiftTo = (kind: string, slot: number) => Math.round(slot - homeSlot(kind));

function itemHtml(it: Item, ghost = false): string {
  const s = spriteOf(it), at = placeOf(it), k = kindOf(it.kind);
  if (!s || !at || !k) return '';
  const z = ghost ? 9000 : k.wall ? 2 + orderOf(k.id) : k.flat ? 1 : depthOf(it.x, it.y, sizeOf(it).w, sizeOf(it).d) * 100 + orderOf(k.id);   // (the picture's order between equals)
  return `<div class="iso-item${ghost ? ' ghost' : ''}${it.id === selected ? ' sel' : ''}" data-item="${esc(it.id)}" style="left:${px(at.left)};top:${px(at.top)};z-index:${z}">${s.svg}</div>`;
}
function renderItems() {
  const layer = $('iso-items');
  if (layer) layer.innerHTML = layout.items.map((it) => itemHtml(it)).join('') + (preview ? itemHtml(preview.item, true) : '');
}
// The grid, what is chosen, where a piece would go (green when it fits, red when it does not) and the spots on the walls.
function renderOverlay() {
  const ov = $('iso-ov');
  if (!ov) return;
  let s = '';
  if (decorating) for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) s += `<polygon points="${diamond(x, y)}" fill="none" stroke="${T.white}" stroke-opacity=".45"/>`;
  const sel = itemOf(selected ?? undefined);
  if (sel && !sel.wall) s += `<polygon points="${diamond(sel.x, sel.y, sizeOf(sel).w, sizeOf(sel).d)}" fill="${T.blue500}" fill-opacity=".4" stroke="${T.blue500}"/>`;
  const wallKind = placing ? kindOf(placing) : sel ? kindOf(sel.kind) : undefined;
  if (decorating && wallKind?.wall) {                  // a wall piece moves along its own wall: the tiles of that wall it can be at
    const wall = wallKind.wall, here = sel ? Math.round(homeSlot(sel.kind) + sel.x) : null;
    for (let slot = 0; slot < N; slot++) {
      const ok = fits({ id: wallKind.id, kind: wallKind.id, x: shiftTo(wallKind.id, slot), y: 0, o: 0, wall }, layout.items, spanOf(wallKind.id));
      const on = slot === here;
      s += `<polygon class="zone" data-zone="${wall}${slot}" points="${wallPoly(wall, slot * 8, slot * 8 + 8, 4, 64)}" fill="${on ? T.blue500 : ok ? T.green500 : T.red}" fill-opacity="${on ? 0.35 : ok ? 0.25 : 0.08}" stroke="${T.white}" stroke-opacity=".6"/>`;
    }
  }
  if (preview && !preview.item.wall) { const { w, d } = sizeOf(preview.item); s += `<polygon points="${diamond(preview.item.x, preview.item.y, w, d)}" fill="${preview.ok ? T.green500 : T.red}" fill-opacity=".5" stroke="${preview.ok ? T.green700 : T.red700}"/>`; }
  ov.innerHTML = s;
}
function renderRoom() {
  kitties = readKitties();
  shownPhase = phaseNow();
  const view = $('iso-room'), first = !view.firstElementChild, [sl, st] = [view.scrollLeft, view.scrollTop];
  view.innerHTML = `<div class="room iso ${shownPhase}${decorating ? ' decorating' : ''}" id="iso-scene" style="--sw:${SCENE_W};--sh:${SCENE_H}">${shellSvg()}<div id="iso-items"></div><div id="iso-cats"></div>
    <svg id="iso-ov" class="iso-ov" viewBox="0 0 ${SCENE_W} ${SCENE_H}" aria-hidden="true"></svg></div>`;
  renderItems(); renderOverlay(); syncPets();
  applyZoom();
  if (first) { view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; view.scrollTop = (view.scrollHeight - view.clientHeight) / 2; } else { view.scrollLeft = sl; view.scrollTop = st; }
  const guest = kitties[0]?.guest;
  $('iso-note').textContent = guest ? 'No kitty lives in Habit Kitty yet, so Mochi is visiting. Adopt a kitty and they move in.' : decorating ? '' : 'Tap a kitty to pet them.';
}

// Real size (scroll or drag the room about) or the whole room fitted to the screen.
function applyZoom() {
  $('iso-room').dataset.zoom = zoom;
  const b = document.getElementById('iso-zoom');
  if (b) b.textContent = zoom === 'real' ? 'Fit room' : 'Real size';
}

// ---- the shop and the buttons ----
const hint = () => placing ? `Tap the ${kindOf(placing)?.wall ? 'wall' : 'floor'} to put the ${kindOf(placing)?.name.toLowerCase()} down.`
  : selected ? 'Drag it somewhere else, turn it, or remove it.' : 'Pick something below, or tap a piece in the room.';
function renderPanel() {
  const sel = itemOf(selected ?? undefined);
  if (!decorating) { $('iso-panel').innerHTML = '<div class="btns"><button class="btn primary" type="button" data-action="iso-decorate">Decorate</button></div>'; return; }
  $('iso-panel').innerHTML = `<section class="panel iso-shop">
    <div class="seg" role="group" aria-label="Kind of furniture">${GROUPS.map(([g, label]) => `<button type="button" data-action="iso-group" data-id="${g}" aria-pressed="${g === group}">${label}</button>`).join('')}</div>
    <div class="iso-grid">${KINDS.filter((k) => k.group === group).map((k) => `<button class="iso-card" type="button" data-action="iso-pick" data-id="${k.id}" aria-pressed="${placing === k.id || selected === k.id}"><span class="iso-thumb">${previewSvg(k)}</span><span>${esc(k.name)}</span>${itemOf(k.id) ? '' : '<small class="muted">put away</small>'}</button>`).join('')}</div>
    <p class="muted" id="iso-hint">${esc(hint())}</p>
    <div class="btns"><button class="btn" type="button" data-action="iso-turn" ${sel && canTurn(sel.kind) ? '' : 'disabled'}>Turn</button>
      <button class="btn danger" type="button" data-action="iso-remove" ${sel ? '' : 'disabled'}>Remove</button>
      <button class="btn primary" type="button" data-action="iso-done">Done</button></div></section>`;
}
const refresh = () => { renderItems(); renderOverlay(); renderPanel(); syncPets(); };
function setDecorating(on: boolean) {
  decorating = on; placing = null; selected = null; preview = null; drag = null;
  $('iso-scene')?.classList.toggle('decorating', on);
  $('iso-note').textContent = on ? '' : kitties[0]?.guest ? 'No kitty lives in Habit Kitty yet, so Mochi is visiting. Adopt a kitty and they move in.' : 'Tap a kitty to pet them.';
  refresh();
}

// ---- pointing at the room ----
const sceneAt = (ev: PointerEvent | MouseEvent): [number, number] | null => {
  const r = $('iso-scene')?.getBoundingClientRect();
  return r && r.width ? [((ev.clientX - r.left) / r.width) * SCENE_W, ((ev.clientY - r.top) / r.height) * SCENE_H] : null;
};
// The piece as it would stand with the pointer on this tile.
function candidate(tile: [number, number]): Item | null {
  if (drag) { const it = itemOf(drag.id); return it ? { ...it, x: tile[0] - drag.gx, y: tile[1] - drag.gy } : null; }
  const k = placing ? kindOf(placing) : undefined;
  if (!k || k.wall) return null;
  return { id: k.id, kind: k.id, x: tile[0] - Math.floor((k.w - 1) / 2), y: tile[1] - Math.floor((k.d - 1) / 2), o: 0 };
}
function aim(ev: PointerEvent) {
  if (!decorating || (!drag && !placing)) return;
  const at = sceneAt(ev), tile = at && tileAt(at[0], at[1]), cand = tile && candidate(tile);
  const same = preview?.item.x === cand?.x && preview?.item.y === cand?.y;
  preview = cand ? { item: cand, ok: fits(cand, layout.items) } : null;
  if (drag && cand && (cand.x !== drag.from.x || cand.y !== drag.from.y)) drag.moved = true;
  if (!same || !cand) { renderItems(); renderOverlay(); }
}
onShown('isoroom', 'pointerdown', (ev) => {
  const t = ev.target as HTMLElement;
  if (ev.button > 0 || !t.closest('#iso-room') || t.closest('[data-zone]')) return;
  const startPan = () => { if (zoom === 'real') { const v = $('iso-room'); pan = { x: ev.clientX, y: ev.clientY, l: v.scrollLeft, t: v.scrollTop }; v.setPointerCapture?.(ev.pointerId); } };
  if (!decorating) { startPan(); return; }
  const hit = placing ? null : t.closest<HTMLElement>('[data-item]');
  const at = sceneAt(ev), tile = at && tileAt(at[0], at[1]);
  if (hit) {
    const it = itemOf(hit.dataset.item);
    if (!it) return;
    selected = it.id; placing = null;
    if (!it.wall) { const g = tile ?? [it.x, it.y]; drag = { id: it.id, gx: Math.max(0, Math.min(sizeOf(it).w - 1, g[0] - it.x)), gy: Math.max(0, Math.min(sizeOf(it).d - 1, g[1] - it.y)), from: { x: it.x, y: it.y }, moved: false }; $('iso-room').setPointerCapture?.(ev.pointerId); }
    refresh();
  } else if (placing && !kindOf(placing)?.wall) { aim(ev); $('iso-room').setPointerCapture?.(ev.pointerId); }
  else startPan();   // nothing to grab: the room moves
});
onShown('isoroom', 'pointermove', (ev) => {
  if (pan) {
    const v = $('iso-room'), dx = ev.clientX - pan.x, dy = ev.clientY - pan.y;
    if (panned || Math.hypot(dx, dy) > 4) { panned = true; v.scrollLeft = pan.l - dx; v.scrollTop = pan.t - dy; }
    return;
  }
  if (drag || placing) aim(ev);
});
onShown('isoroom', 'pointerup', (ev) => {
  if (pan) { pan = null; if (panned) setTimeout(() => { panned = false; }, 0); return; }
  if (!decorating) return;
  if (drag) {
    const was = drag, shown = preview;
    drag = null; preview = null;
    if (was.moved && shown?.ok) save(move(layout, was.id, { x: shown.item.x, y: shown.item.y }));
    else if (was.moved) toast("It doesn't fit there.");
    refresh();
  } else if (placing && preview && !kindOf(placing)?.wall) {
    aim(ev);
    if (preview?.ok) { const it: Item = { ...preview.item }; save(add(layout, it)); selected = it.id; placing = null; }
    else toast("It doesn't fit there.");
    preview = null; refresh();
  }
});
onShown('isoroom', 'pointercancel', () => { pan = null; if (drag || preview) { drag = null; preview = null; refresh(); } });

onShown('isoroom', 'click', (ev) => {
  const t = ev.target as HTMLElement;
  if (panned) return;
  const zone = t.closest<SVGElement>('[data-zone]');
  if (decorating && zone?.dataset.zone) {
    const wall = zone.dataset.zone[0] as 'L' | 'R', slot = Number(zone.dataset.zone.slice(1));
    const sel = itemOf(selected ?? undefined);
    if (placing && kindOf(placing)?.wall) {
      const it: Item = { id: placing, kind: placing, x: shiftTo(placing, slot), y: 0, o: 0, wall };
      if (fits(it, layout.items, spanOf(placing))) { save(add(layout, it)); selected = it.id; placing = null; } else toast("It doesn't fit there.");
    } else if (sel?.wall) {
      const to = shiftTo(sel.kind, slot);
      if (fits({ ...sel, x: to }, layout.items, spanOf(sel.kind))) save(move(layout, sel.id, { x: to }, spanOf(sel.kind))); else toast("It doesn't fit there.");
    }
    refresh();
    return;
  }
  const pet = t.closest<HTMLElement>('.pet');
  if (pet && !decorating) { petKitty(pet); return; }
  const btn = t.closest<HTMLElement>('[data-action]');
  if (!btn || (btn as HTMLButtonElement).disabled) return;
  switch (btn.dataset.action) {
    case 'iso-zoom': zoom = zoom === 'real' ? 'fit' : 'real'; setLocal(ZOOM_KEY, zoom); applyZoom(); if (zoom === 'real') { const v = $('iso-room'); v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; v.scrollTop = (v.scrollHeight - v.clientHeight) / 2; } break;
    case 'iso-room': switchRoom(btn.dataset.id === 'blue' ? 'blue' : 'living'); break;
    case 'iso-decorate': setDecorating(true); break;
    case 'iso-done': setDecorating(false); break;
    case 'iso-group': group = (btn.dataset.id as Group) ?? group; renderPanel(); break;
    case 'iso-pick': {                                   // a piece in the room is picked there; one put away is put down again
      const id = btn.dataset.id ?? '';
      if (itemOf(id)) { selected = id; placing = null; } else { placing = placing === id ? null : id; selected = null; }
      preview = null; refresh(); break;
    }
    case 'iso-turn': if (selected) { save(turn(layout, selected)); refresh(); } break;
    case 'iso-remove': if (selected) { const k = kindOf(itemOf(selected)?.kind ?? '')?.name ?? 'It'; save(remove(layout, selected)); selected = null; refresh(); toast(`${k} put away.`); } break;
  }
});
function petKitty(pet: HTMLElement) {
  pet.querySelector('.heart')?.remove();
  const h = document.createElement('span');
  h.className = 'heart'; h.innerHTML = petHeartSvg();
  pet.append(h);
  setTimeout(() => h.remove(), 1300);
}

// ---- starting ----
$('iso-top').innerHTML = appBar('Isometric Room');
renderRooms(); renderRoom(); renderPanel();
onAppShown('isoroom', () => { $('iso-top').innerHTML = appBar('Isometric Room'); renderRooms(); renderRoom(); renderPanel(); });
onPieces(() => { if (shownApp() === 'isoroom') { renderRoom(); if (decorating) renderPanel(); } });   // (the room itself may have changed too)
onSheetChange(() => { if (shownApp() === 'isoroom') { renderRoom(); } });   // the kitty sprites load after the page starts
