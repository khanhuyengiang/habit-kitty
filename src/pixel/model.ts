// Kitty Gallery, pure so it can be tested: the kinds of picture you can draw, the official ones that ship with the app,
// your own drawings and changes, their groups, and the export file.
//
// An icon is rows of letters, like the art in the code (see src/shared/sticker-icons.ts). Each category has a fixed size
// and its own letters. In a sticker or a card friend, `s` is the BASE COLOUR: it is not one colour but whatever colour
// the card, note or category it sits on has (that is why the heart turns from pink to blue with its note).
//
// What you draw is used everywhere in the app straight away (see ./live.ts), as if it were official. The backup and the
// settings file carry it to another phone; to make it official, Export writes a file (the format is below) to put in the
// repo, and its icons are then copied into the code by hand.
import { OFFICIAL_CARD_FRIENDS, OFFICIAL_PICKER_ICONS, OFFICIAL_UI_ICONS, PALETTE_INKS, bakeSticker } from '../shared/stickers.ts';
import { OFFICIAL_SHEET } from '../shared/kittysheet-art.ts';
import { ALL_PIECES, ROOM_SHELLS } from '../isoroom/pieces.ts';
import { KITTY_ZONES } from '../shared/kittyzones-art.ts';
import { OFFICIAL_DECOS, OFFICIAL_ICONS, OFFICIAL_WEATHER } from '../shared/art.ts';
import { PALETTE, type PaletteName } from '../shared/palette.ts';
import { OFFICIAL_GARDEN_SPOTS, OFFICIAL_PROPS, OFFICIAL_ROOM_SPOTS, ROOM_H, ROOM_W, officialSceneGrid, type SceneId, type Spot } from '../shared/scene.ts';

export type CategoryId = 'sticker' | 'friend' | 'button' | 'weather' | 'deco' | 'kitty' | 'scene' | 'furniture' | 'rooms';
export interface Category {
  id: CategoryId;
  label: string;
  where: string;      // where the app shows them
  w: number; h: number;   // the size of a new one (an official one keeps its own size)
  letters: string;    // the letters you can draw with, in the palette's order
  outline: boolean;   // the lit and shaded edges of the base colour are added for you (the dark outline is drawn with the rest)
  base: string;       // what the base colour (s, l, d) follows, or '' when it has none
  free?: boolean;     // any size (up to FREE_MAX, or `max`): each drawing keeps its own, and can be resized on the board
  max?: number;
}
// The colours of a sticker or a card friend as the drawing board lists them, three to a row: the base colour (it follows the card)
// on top, then one row per family in rainbow order (by hue), a family never split; a row that has fewer is left short.
export const BASE_ROWS = ['sld', 'o'];
export const INK_ROWS = ['#R&', 'fuU', 'Y', 'yjJ', 'c', 'xzZ', 'G', 'gmM', 'biI', 'B', 'vaA', 'rpP', 'nN(', 'wkK'];
// Every other palette colour can be drawn too (picked with "Choose a colour"), each with its own sign.
export const MORE_INKS = Object.keys(PALETTE_INKS).filter((ch) => !INK_ROWS.join('').includes(ch)).join('');
const INKS = [...BASE_ROWS, ...INK_ROWS].join('') + MORE_INKS;
const FULL_INKS = INKS.replace(/[sld]/g, '');   // the same without the base colour
export const CATEGORIES: Category[] = [
  { id: 'sticker', label: 'Sticker', where: 'Notes, Pawchievement cards and side quests, Kitty Mart categories', w: 18, h: 18, letters: INKS, outline: true, base: 'the card or note it is on' },
  { id: 'friend', label: 'Mini sticker', where: 'The card friends in the corner of a Pawchievement card', w: 9, h: 9, letters: INKS, outline: false, base: 'the card or note it is on' },
  { id: 'button', label: 'Button', where: 'The small one-colour icons on buttons', w: 7, h: 7, letters: 'o', outline: false, base: '' },
  { id: 'weather', label: 'Weather', where: 'The weather choice on a diary page (with Meteorokinesis on)', w: 13, h: 10, letters: FULL_INKS, outline: false, base: '' },
  { id: 'deco', label: 'Decoration', where: 'Pictures drawn in one place only, such as the wings beside the chosen app on the home screen', w: 12, h: 12, letters: FULL_INKS, outline: false, base: '' },
  { id: 'kitty', label: 'Kitty', where: "The kitty sprite sheet: every pose the kitties have, and the animations that play them in Habit Kitty's room", w: 32, h: 24, letters: INKS, outline: false, base: "the kitty's fur", free: true },
  { id: 'scene', label: 'Scene', where: "Habit Kitty's cosy room and garden, where the kitties live", w: ROOM_W, h: ROOM_H, letters: '', outline: false, base: '' },
  { id: 'furniture', label: 'Room furniture', where: 'The furniture of the Isometric Room (the living room\'s and the blue room\'s), each piece where it stands in its room', w: 32, h: 32, letters: FULL_INKS, outline: false, base: '', free: true, max: 200 },
  { id: 'rooms', label: 'Isometric rooms', where: 'The empty rooms of the Isometric Room (walls and floor, without the furniture)', w: 532, h: 466, letters: FULL_INKS, outline: false, base: '' },
];
// Decorations, scenes and the room's furniture are each drawn in their own place: they can be changed, but there are no new ones.
export const isFixed = (id: CategoryId) => id === 'deco' || id === 'scene' || id === 'furniture' || id === 'rooms';
// Boards too big for a cell each: drawn on one canvas.
export const isBig = (id: CategoryId) => id === 'scene' || id === 'rooms';
// An official sticker or weather can be deleted too: it stays in the code but the app no longer shows or uses it (anything
// still holding a deleted sticker is drawn as a heart). The heart sticker can't be: it is what the others fall back on.
// The other kinds are drawn by name in fixed places (the card's heart and flower, the buttons), so they can't be deleted.
export const canDeleteOfficial = (cat: CategoryId, id: string) => (cat === 'sticker' && id !== 'heart') || cat === 'weather';
export const categoryOf = (id: CategoryId): Category => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
export const isCategory = (v: unknown): v is CategoryId => CATEGORIES.some((c) => c.id === v);

// What each letter is called, and the palette colour it is (the base colours have none: they follow the card).
export const LETTERS: Record<string, { name: string; palette?: PaletteName }> = {
  s: { name: 'Base colour' }, l: { name: 'Base, lit' }, d: { name: 'Base, shaded' },
  o: { name: 'Dark line' },
  w: { name: 'Cream', palette: 'cream' }, c: { name: 'Butter', palette: 'butter50' },
  y: { name: 'Sun', palette: 'sun300' }, Y: { name: 'Orange', palette: 'orange' },
  r: { name: 'Pink', palette: 'pink300' }, R: { name: 'Red', palette: 'red' },
  '#': { name: 'Light red', palette: 'red300' }, '&': { name: 'Dark red', palette: 'red700' },
  g: { name: 'Mint', palette: 'mint200' }, G: { name: 'Green', palette: 'green500' },
  b: { name: 'Sky', palette: 'blue300' }, B: { name: 'Blue', palette: 'blue500' },
  n: { name: 'Wood', palette: 'wood' }, N: { name: 'Taupe', palette: 'taupe' },
  k: { name: 'Light grey', palette: 'grey200' }, K: { name: 'Grey', palette: 'grey600' },
  v: { name: 'Lavender', palette: 'lavender300' }, f: { name: 'Peach', palette: 'peach' }, x: { name: 'Lime', palette: 'lime' },
  p: { name: 'Pink, lit' }, P: { name: 'Pink, shaded' }, a: { name: 'Lavender, lit' }, A: { name: 'Lavender, shaded' },
  i: { name: 'Sky, lit' }, I: { name: 'Sky, shaded' }, m: { name: 'Mint, lit' }, M: { name: 'Mint, shaded' },
  j: { name: 'Sun, lit' }, J: { name: 'Sun, shaded' }, u: { name: 'Peach, lit' }, U: { name: 'Peach, shaded' },
  z: { name: 'Lime, lit' }, Z: { name: 'Lime, shaded' },
  // the rest of the palette, named after it: lavender100 is "Lavender 100", slateBlue "Slate blue"
  ...Object.fromEntries(Object.entries(PALETTE_INKS).map(([ch, k]) => [ch, { name: paletteLabel(k), palette: k }])),
};
// A scene has the same colours as a decoration (every colour, no base colour). It becomes a picture (also on the home-screen widget), so every letter is a
// fixed colour: the lit and shaded ones mixed the way FINE mixes them, the dark line as it is on a plain page.
// LETTER_OF_HEX turns the official pictures back into letters: the first letter LETTERS gives each palette colour.
export const LETTER_OF_HEX = new Map<string, string>();
for (const [ch, v] of Object.entries(LETTERS)) if (v.palette && !LETTER_OF_HEX.has(PALETTE[v.palette])) LETTER_OF_HEX.set(PALETTE[v.palette], ch);
// "Choose a colour" lists every palette colour, so every colour the app uses can be drawn with (the lit and shaded letters are
// left out: they are made from these). A colour with two letters is listed once.
export const ALL_INKS = [...LETTER_OF_HEX.values()].join('');
export const SCENE_INKS = FULL_INKS;
CATEGORIES.find((c) => c.id === 'scene')!.letters = SCENE_INKS;
const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
const mix = (a: string, pa: number, b: string) => `#${rgb(a).map((v, i) => Math.round(v * pa + rgb(b)[i] * (1 - pa)).toString(16).padStart(2, '0')).join('')}`;
const LIT: Record<string, [string, PaletteName]> = {
  p: ['P', 'pink300'], a: ['A', 'lavender300'], i: ['I', 'blue300'], m: ['M', 'mint200'], j: ['J', 'sun300'], u: ['U', 'peach'], z: ['Z', 'lime'],
};
const SCENE_HEX: Record<string, string> = { o: mix(PALETTE.grey600, 0.3, PALETTE.night950) };
for (const ch of SCENE_INKS) { const k = LETTERS[ch]?.palette; if (k) SCENE_HEX[ch] = PALETTE[k]; }
for (const [lit, [shaded, k]] of Object.entries(LIT)) {
  SCENE_HEX[lit] = mix(PALETTE[k], 0.4, PALETTE.white);
  SCENE_HEX[shaded] = mix(PALETTE[k], 0.7, PALETTE.night950);
}
// A scene letter's colour.
export const sceneColors = (): Record<string, string> => ({ ...SCENE_HEX });

// Palette colours in rainbow order: by hue in 30° steps from red, light to dark in each step; the greys (hardly any colour) last.
export function byHue(chars: string[]): string[] {
  const key = (ch: string) => {
    const n = parseInt(PALETTE[LETTERS[ch]?.palette ?? 'white'].slice(1), 16);
    const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min, l = (max + min) / 2;
    const s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1));
    const h = c === 0 ? 0 : 60 * (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4);
    return { step: s < 0.2 ? 99 : Math.floor(((h + 15) % 360) / 30), l };
  };
  const keys = new Map(chars.map((ch) => [ch, key(ch)]));
  return [...chars].sort((a, b) => keys.get(a)!.step - keys.get(b)!.step || keys.get(b)!.l - keys.get(a)!.l);
}
export function paletteLabel(k: string): string {
  const words = k.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
export const letterName = (cat: CategoryId, ch: string) => (cat === 'button' && ch === 'o' ? 'Ink' : LETTERS[ch]?.name ?? ch);

export const DEFAULT_GROUP = 'default', USER_GROUP = 'user';
export const LIMITS = { name: 30, group: 30, icons: 500 };

// ---- the official icons, from the code ----
// A scene also has its kitty spots and (the room) where the diary book and the trophy stand.
export type Props = Record<'book' | 'trophy', Spot>;
// A sticker can be cat food too (food: true): the kitties are fed it on Habit Kitty's feed button.
export interface Official { id: string; name: string; group: string; art: string[]; spots?: Spot[]; props?: Props; food?: boolean; sprites?: Sprite[]; animations?: Animation[]; zones?: Zones }
export const SCENES: [SceneId, string][] = [['room', 'Cosy room'], ['garden', 'Garden']];
export const MAX_SPOTS = 16;
const sceneArts: Partial<Record<SceneId, string[]>> = {};
const sceneArt = (id: SceneId) => (sceneArts[id] ??= officialSceneGrid(id).map((r) => r.map((hex) => LETTER_OF_HEX.get(hex) ?? '.').join('')));
const officialSpots = (id: SceneId): Spot[] => (id === 'room' ? OFFICIAL_ROOM_SPOTS : OFFICIAL_GARDEN_SPOTS).map((p) => [...p] as Spot);
const titleCase = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
export function officials(cat: CategoryId): Official[] {
  if (cat === 'sticker') return Object.entries(OFFICIAL_PICKER_ICONS).map(([id, v]) => ({ id, name: v.label, group: v.group ?? DEFAULT_GROUP, art: v.art, food: !!v.food }));
  if (cat === 'friend') return Object.entries(OFFICIAL_CARD_FRIENDS).map(([id, v]) => ({ id, name: v.label, group: DEFAULT_GROUP, art: v.art }));
  if (cat === 'weather') return Object.entries(OFFICIAL_WEATHER).map(([id, v]) => ({ id, name: v.label, group: DEFAULT_GROUP, art: v.art }));
  if (cat === 'deco') return Object.entries(OFFICIAL_DECOS).map(([id, v]) => ({ id, name: v.label, group: DEFAULT_GROUP, art: v.art }));
  if (cat === 'kitty') return [{ id: SHEET_ID, name: SHEET_NAME, group: USER_GROUP, art: OFFICIAL_SHEET.sprites[0].art, sprites: OFFICIAL_SHEET.sprites, animations: OFFICIAL_SHEET.animations, zones: KITTY_ZONES }];   // the one sprite sheet
  if (cat === 'rooms') return ROOM_SHELLS.map((p) => ({ id: p.id, name: p.name, group: DEFAULT_GROUP, art: p.art }));
  if (cat === 'furniture') return ALL_PIECES.map((p) => ({ id: p.id, name: p.name, group: DEFAULT_GROUP, art: p.art }));
  if (cat === 'scene') return SCENES.map(([id, name]) => ({ id, name, group: DEFAULT_GROUP, art: sceneArt(id), spots: officialSpots(id),
    ...(id === 'room' && { props: { book: [...OFFICIAL_PROPS.book] as Spot, trophy: [...OFFICIAL_PROPS.trophy] as Spot } }) }));
  // Habit Kitty's button icons, then Pawchievement's that Habit Kitty has not got
  const all: Record<string, string[]> = { ...OFFICIAL_ICONS };
  for (const [id, art] of Object.entries(OFFICIAL_UI_ICONS)) all[id] ??= art;
  return Object.entries(all).map(([id, art]) => ({ id, name: titleCase(id), group: DEFAULT_GROUP, art }));
}
export const officialOf = (cat: CategoryId, id: string) => officials(cat).find((o) => o.id === id);

// ---- your icons ----
// A drawing of your own, or a change to an official icon (it has the official one's id). deleted: true marks an official
// icon you deleted (see canDeleteOfficial); it keeps its picture, name and group, so bringing it back loses nothing.
// The kitty is one sprite sheet (the only icon of the 'kitty' category, id SHEET_ID): a list of named sprites, all one size, and
// animations that each pick sprites from the list by id, in play order. A sprite can be in an animation many times (1 2 3 2 1)
// and in many animations, and changing the sprite changes it everywhere it plays, as in Toon Boom's exposure sheet and
// Aseprite's linked cels. `art` stays the first sprite's picture, so the sheet still has one picture in every list.
export interface Sprite { id: string; name: string; art: string[] }
// A step plays a sprite, and may move it (a displacement, in sprite pixels): `dx` is forward (the way the kitty faces; the sprites are drawn
// facing left, so forward is left) and `dy` is up, off the ground. So the file knows a kitty is in the air, or has gone to the side, and the
// same sprite can be drawn once and played at several places (a sitting kitty at rest, and at the start of a jump). No move is 0.
export interface Step { id: string; dx?: number; dy?: number }
// Before and after an animation the kitty is in a resting pose: sitting (Idle's first drawing) or standing (the last step of Sit side to
// stand side). That pose is drawn as a ghost before the first step and after the last, and `dx`/`dy` (forward, up: as for a step) say where
// it is from the step it is next to, so the whole sequence of poses lines up in the room: sit, stand up, walk, sit down.
export type Anchor = 'idle' | 'stand';
export interface Ghost { pose: Anchor; dx?: number; dy?: number }
export interface Animation { id: string; name: string; fps: number; steps: Step[]; before?: Ghost; after?: Ghost }
// What an animation starts from and ends in when the sheet does not say: a walk goes from standing to standing, standing up from sitting to
// standing, sitting down from standing to sitting; anything else from sitting to sitting.
export function defaultGhosts(id: string): { before: Anchor; after: Anchor } {
  return id === 'walk' ? { before: 'stand', after: 'stand' } : id === 'sit2stand' ? { before: 'idle', after: 'stand' } : /^standtosit/.test(id) ? { before: 'stand', after: 'idle' } : { before: 'idle', after: 'idle' };
}
export function cleanGhost(raw: unknown): Ghost | undefined {
  const r = raw as Ghost | null;
  if (!r || (r.pose !== 'idle' && r.pose !== 'stand')) return undefined;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Math.round(Number(v)))) : 0);
  const dx = n(r.dx), dy = n(r.dy);
  return { pose: r.pose, ...(dx && { dx }), ...(dy && { dy }) };
}
export const MAX_SHIFT = 96;
export const SHEET_ID = 'sheet', SHEET_NAME = 'Kitty sprites';
export const MAX_SPRITES = 48, MAX_STEPS = 96, MAX_ANIMS = 24, DEFAULT_FPS = 4, FPS_CHOICES = [1, 2, 4, 6, 8, 12];
// The animations the game plays (the others are yours to keep): where Habit Kitty's room shows each one.
export const GAME_ANIMS: { id: string; name: string; where: string }[] = [
  { id: 'idle', name: 'Idle', where: 'a kitty sitting in the room' },
  { id: 'nap', name: 'Nap', where: 'a kitty asleep in the room' },
];
export interface PixelIcon { category: CategoryId; id: string; name: string; group: string; art: string[]; spots?: Spot[]; props?: Props; food?: boolean; sprites?: Sprite[]; animations?: Animation[]; zones?: Zones; deleted?: boolean; updated: number }
export interface PixelData { version: 1; icons: PixelIcon[] }
export const emptyData = (): PixelData => ({ version: 1, icons: [] });

export type Status = 'official' | 'changed' | 'new' | 'deleted';
export interface Shown extends Official { status: Status }

// Every icon of a category as Kitty Gallery lists it: the official ones (with your changes) in the code's order, then yours.
// A deleted official one is in it too (status 'deleted'): Kitty Gallery lists those on their own, to bring back.
export function iconsOf(data: PixelData, cat: CategoryId): Shown[] {
  const mine = data.icons.filter((i) => i.category === cat);
  const byId = new Map(mine.map((i) => [i.id, i]));
  const offs = officials(cat);
  const shown: Shown[] = offs.map((o) => {
    const m = byId.get(o.id);
    return m ? { ...o, name: m.name, group: m.group, art: m.art, spots: m.spots ?? o.spots, props: m.props ?? o.props, food: m.food ?? o.food, sprites: m.sprites ?? o.sprites, animations: m.sprites ? m.animations ?? [] : o.animations, zones: m.zones ?? o.zones, status: m.deleted ? 'deleted' : 'changed' } : { ...o, status: 'official' };
  });
  const offIds = new Set(offs.map((o) => o.id));
  for (const m of mine) if (!offIds.has(m.id)) shown.push({ id: m.id, name: m.name, group: m.group, art: m.art, ...(m.food && { food: true }),
    ...(m.sprites && { sprites: m.sprites, animations: m.animations ?? [] }), ...(m.zones && { zones: m.zones }), status: 'new' });
  return shown;
}
export const statusOf = (i: { category: CategoryId; id: string; deleted?: boolean }): 'changed' | 'new' | 'deleted' =>
  (!officialOf(i.category, i.id) ? 'new' : i.deleted ? 'deleted' : 'changed');
// The icons the app shows and uses: all but the deleted ones.
export const liveIcons = (data: PixelData, cat: CategoryId): Shown[] => iconsOf(data, cat).filter((i) => i.status !== 'deleted');
// What putIcon needs to save a listed icon again as it is (deleted or not).
const again = (cat: CategoryId, i: Shown): Omit<PixelIcon, 'updated'> =>
  ({ category: cat, id: i.id, name: i.name, group: i.group, art: i.art, spots: i.spots, props: i.props, food: i.food,
    ...(i.sprites && { sprites: i.sprites, animations: i.animations ?? [] }), ...(i.zones && { zones: i.zones }), ...(i.status === 'deleted' && { deleted: true }) });

// The groups in order: default, user, then the rest A to Z.
export function groupsOf(icons: { group: string }[]): string[] {
  const set = new Set(icons.map((i) => i.group));
  const rest = [...set].filter((g) => g !== DEFAULT_GROUP && g !== USER_GROUP).sort((a, b) => a.localeCompare(b));
  return [...[DEFAULT_GROUP, USER_GROUP].filter((g) => set.has(g)), ...rest];
}

// Icons A to Z by name (ignoring case and accents, and "Drink 2" after "Drink 1"), as each group lists them.
export const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

export const cleanName = (raw: string, fallback = 'Untitled') => raw.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name) || fallback;
// A group is a short name in lower case, so "User" and "user" are the same group.
export const cleanGroup = (raw: string, fallback = USER_GROUP) => raw.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, LIMITS.group) || fallback;

// An id for a new icon, from its name: lower-case letters and digits, as the code's names are ("icecream"), and not taken.
export function newId(name: string, cat: CategoryId, data: PixelData): string {
  const base = (name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '') || 'icon').slice(0, 24);
  const taken = new Set([...officials(cat).map((o) => o.id), ...data.icons.filter((i) => i.category === cat).map((i) => i.id)]);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`;
}

// A drawing of a free-size category (see Category.free) is 1 to FREE_MAX pixels each way.
export const FREE_MAX = 96;
// The size of some rows when they make a picture a free-size category can hold, else null.
export const maxOf = (cat: CategoryId) => categoryOf(cat).max ?? FREE_MAX;
export function freeSize(art: unknown, max = FREE_MAX): [number, number] | null {
  if (!Array.isArray(art) || !art.length || typeof art[0] !== 'string') return null;
  const w = (art[0] as string).length, h = art.length;
  return w >= 1 && h >= 1 && w <= max && h <= max ? [w, h] : null;
}
// The size an icon is drawn at: an official one keeps its own, a new one gets its category's.
export function sizeOf(cat: CategoryId, id: string | null): [number, number] {
  const o = id ? officialOf(cat, id) : undefined;
  if (o) return [Math.max(...o.art.map((r) => r.length)), o.art.length];
  const c = categoryOf(cat);
  return [c.w, c.h];
}

// Rows that are the right size and use only the category's letters (anything else becomes empty); null when they can't be.
export function cleanArt(art: unknown, cat: CategoryId, size: [number, number]): string[] | null {
  if (!Array.isArray(art) || art.length !== size[1] || !art.every((r) => typeof r === 'string' && r.length === size[0])) return null;
  const ok = new Set(categoryOf(cat).letters);
  return (art as string[]).map((r) => [...r].map((ch) => (ok.has(ch) ? ch : '.')).join(''));
}
export const isBlank = (art: string[]) => art.every((r) => /^\.*$/.test(r));

// Saves an icon (a new one, or a change); a change that makes an official icon just as it was is dropped.
export function putIcon(data: PixelData, icon: Omit<PixelIcon, 'updated'>, now = Date.now()): PixelData {
  const rest = data.icons.filter((i) => !(i.category === icon.category && i.id === icon.id));
  const o = officialOf(icon.category, icon.id);
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (icon.deleted && !(o && canDeleteOfficial(icon.category, icon.id))) return data;   // only an official one can be marked deleted
  if (o && !icon.deleted && o.name === icon.name && o.group === icon.group && o.art.join('\n') === icon.art.join('\n')
    && same(icon.spots ?? o.spots, o.spots) && same(icon.props ?? o.props, o.props) && !!(icon.food ?? o.food) === !!o.food
    && same(icon.sprites, o.sprites) && same(icon.sprites ? icon.animations ?? [] : undefined, o.animations) && same(icon.zones ?? o.zones, o.zones)) return { ...data, icons: rest };
  if (icon.category === 'kitty' && (icon.id !== SHEET_ID || !icon.sprites?.length)) return data;   // the sheet is the only kitty
  const { spots, props, food, deleted, sprites, animations, zones, ...rest2 } = icon;
  const sheet = icon.category === 'kitty' && sprites?.length ? { sprites, animations: cleanAnimations(animations, sprites), art: sprites[0].art, ...(zones && { zones: cleanZones(zones, sprites) }) } : null;
  return { ...data, icons: [...rest, { ...rest2, ...sheet, ...(spots && { spots }), ...(props && { props }), ...(icon.category === 'sticker' && food !== undefined && { food }), ...(deleted && { deleted: true }), updated: now }] };
}
// Deletes your own icon, or puts an official one back as it is in the code (a deleted one too).
export const dropIcon = (data: PixelData, cat: CategoryId, id: string): PixelData =>
  ({ ...data, icons: data.icons.filter((i) => !(i.category === cat && i.id === id)) });

// Deletes an official icon (see canDeleteOfficial), keeping your changes to it; restoreIcon brings it back with them.
export function deleteOfficial(data: PixelData, cat: CategoryId, id: string, now = Date.now()): PixelData {
  const i = iconsOf(data, cat).find((s) => s.id === id);
  if (!i || i.status === 'new' || i.status === 'deleted' || !canDeleteOfficial(cat, id)) return data;
  return putIcon(data, { ...again(cat, i), deleted: true }, now);
}
export function restoreIcon(data: PixelData, cat: CategoryId, id: string, now = Date.now()): PixelData {
  const i = iconsOf(data, cat).find((s) => s.id === id);
  if (i?.status !== 'deleted') return data;
  return uniqueNames(putIcon(data, { ...again(cat, i), deleted: false }, now), now);   // a new icon may have taken its name meanwhile
}

// Puts every official icon back as it is in the code (art, name and group), deleted ones too. `all` deletes your own drawings too.
export const resetIcons = (data: PixelData, all = false): PixelData =>
  ({ ...data, icons: all ? [] : data.icons.filter((i) => !officialOf(i.category, i.id)) });
// How many of each kind there are: changes to official icons (deleting one counts), and icons of your own.
export const countMine = (data: PixelData) => {
  const changed = data.icons.filter((i) => officialOf(i.category, i.id)).length;
  return { changed, mine: data.icons.length - changed };
};

// Moves every icon of a group (official ones too) to another group.
export function renameGroup(data: PixelData, cat: CategoryId, from: string, to: string, now = Date.now()): PixelData {
  const target = cleanGroup(to, from);
  if (target === from) return data;
  let next = data;
  for (const i of iconsOf(data, cat)) if (i.group === from) next = putIcon(next, { ...again(cat, i), group: target }, now);
  return next;
}

// Moves some icons (official ones too) to a group; the ones already in it stay as they are.
export function moveIcons(data: PixelData, cat: CategoryId, ids: string[], to: string, now = Date.now()): PixelData {
  const target = cleanGroup(to, USER_GROUP), pick = new Set(ids);
  let next = data;
  for (const i of iconsOf(data, cat)) if (pick.has(i.id) && i.group !== target) next = putIcon(next, { ...again(cat, i), group: target }, now);
  return next;
}

// Deletes some icons at once: your own are deleted, and official ones are deleted where they can be (see
// canDeleteOfficial, keeping your changes for when they come back). Where they can't, changed ones are put back as
// they are in the code, and ones you haven't changed stay as they are.
export function dropIcons(data: PixelData, cat: CategoryId, ids: string[], now = Date.now()): PixelData {
  const pick = new Set(ids);
  let next: PixelData = { ...data, icons: data.icons.filter((i) => !(i.category === cat && pick.has(i.id)) || (canDeleteOfficial(cat, i.id) && officialOf(cat, i.id))) };
  for (const id of pick) next = deleteOfficial(next, cat, id, now);
  return next;
}
// What dropIcons would do to the picked icons: how many of yours are deleted, official ones deleted, and changed ones put back as they were.
export function dropCount(data: PixelData, cat: CategoryId, ids: string[]): { deleted: number; official: number; reverted: number } {
  const pick = new Set(ids);
  const shown = iconsOf(data, cat).filter((i) => pick.has(i.id));
  const off = shown.filter((i) => i.status === 'official' || i.status === 'changed');
  return { deleted: shown.filter((i) => i.status === 'new').length,
    official: off.filter((i) => canDeleteOfficial(cat, i.id)).length,
    reverted: off.filter((i) => i.status === 'changed' && !canDeleteOfficial(cat, i.id)).length };
}

// Makes some stickers (official ones too) cat food, or not; the ones already so stay as they are.
export function setFood(data: PixelData, ids: string[], food: boolean, now = Date.now()): PixelData {
  const pick = new Set(ids);
  let next = data;
  for (const i of liveIcons(data, 'sticker')) if (pick.has(i.id) && !!i.food !== food)
    next = putIcon(next, { ...again('sticker', i), food }, now);
  return next;
}

// A 16×16 sticker from before stickers were 18×18 (in an old save or export) gets its border drawn in as it loads.
const oldSticker = (art: unknown) => { const a = cleanArt(art, 'sticker', [16, 16]); return a && bakeSticker(a); };

// What is kept on the device, read back: anything broken is left out.
export function sanitize(raw: unknown): PixelData {
  const icons = Array.isArray((raw as PixelData)?.icons) ? (raw as PixelData).icons : [];
  const out: PixelIcon[] = [];
  const seen = new Set<string>();
  for (const i of icons) {
    const icon = checkIcon(i);
    if (!icon || seen.has(`${icon.category}/${icon.id}`)) continue;
    seen.add(`${icon.category}/${icon.id}`);
    out.push({ ...icon, updated: Number.isFinite(i?.updated) ? i.updated : 0 });
    if (out.length >= LIMITS.icons) break;
  }
  return uniqueNames({ version: 1, icons: out }, 0);
}
function checkIcon(i: unknown): Omit<PixelIcon, 'updated'> | null {
  const v = i as Partial<PixelIcon> | null;
  if (!v || !isCategory(v.category) || typeof v.id !== 'string' || !/^[a-z][a-z0-9]{0,31}$/i.test(v.id)) return null;
  if (v.category === 'kitty' && v.id !== SHEET_ID) return null;   // one sheet: older single kitty drawings are left out
  if (isFixed(v.category) && !officialOf(v.category, v.id)) return null;   // only the official ones
  const size = categoryOf(v.category).free ? freeSize(v.art, maxOf(v.category)) : sizeOf(v.category, v.id);
  const art = (size && cleanArt(v.art, v.category, size)) ?? (v.category === 'sticker' ? oldSticker(v.art) : null);
  if (!art) return null;
  const icon: Omit<PixelIcon, 'updated'> = { category: v.category, id: v.id, name: cleanName(String(v.name ?? ''), v.id), group: cleanGroup(String(v.group ?? '')), art };
  if (v.category === 'sticker' && typeof v.food === 'boolean') icon.food = v.food;
  if (v.category === 'kitty') {
    const sprites = cleanSprites(v.sprites, [art[0].length, art.length]);
    if (!sprites) return null;
    icon.sprites = sprites;
    icon.animations = cleanAnimations(v.animations, sprites);
    icon.art = sprites[0].art;
    if (v.zones !== undefined) icon.zones = cleanZones(v.zones, sprites);
  }
  if (v.deleted === true && officialOf(v.category, v.id) && canDeleteOfficial(v.category, v.id)) icon.deleted = true;
  if (v.category === 'scene') {
    const spots = cleanSpots(v.spots);
    if (spots) icon.spots = spots;
    const book = cleanSpot(v.props?.book, 9, 9), trophy = cleanSpot(v.props?.trophy, 9, 10);
    if (v.id === 'room' && book && trophy) icon.props = { book, trophy };
  }
  return icon;
}
// A kitty spot is where a cat's feet stand: [x, y] with the whole cat (30 x 30) inside the scene. A prop's is its top-left corner.
export const CAT_SIZE = 30;
export const clampSpot = ([x, y]: Spot): Spot => [Math.max(0, Math.min(ROOM_W - CAT_SIZE, Math.round(x))), Math.max(CAT_SIZE, Math.min(ROOM_H, Math.round(y)))];
export const clampProp = ([x, y]: Spot, w: number, h: number): Spot => [Math.max(0, Math.min(ROOM_W - w, Math.round(x))), Math.max(0, Math.min(ROOM_H - h, Math.round(y)))];
const isPair = (p: unknown): p is Spot => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n));
const cleanSpot = (p: unknown, w: number, h: number): Spot | null => (isPair(p) ? clampProp(p, w, h) : null);
function cleanSpots(raw: unknown): Spot[] | null {
  if (!Array.isArray(raw)) return null;
  const spots = raw.filter(isPair).slice(0, MAX_SPOTS).map(clampSpot);
  return spots.length ? spots : null;
}

// ---- the sprite sheet (the kitty) ----
// Sprites that are the sheet's size, with ids and names of their own (a name is told apart from the others with a number).
// Where the parts of each sprite are (for the skins): a picture the size of the sprite, one letter for each coat pixel (see kittyzones-art.ts).
export type Zones = Record<string, string[]>;
export const ZONE_LETTERS = 'HEFTKJb';
export function cleanZones(raw: unknown, sprites: Sprite[]): Zones {
  const out: Zones = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const sp of sprites) {
    const rows = (raw as Record<string, unknown>)[sp.id];
    if (!Array.isArray(rows)) continue;
    const w = sp.art[0].length;
    const clean = sp.art.map((row, y) => {
      const r = typeof rows[y] === 'string' ? (rows[y] as string) : '';
      return [...row].map((c, x) => ('nNwuU'.includes(c) && ZONE_LETTERS.includes(r[x] ?? '') ? r[x] : '.')).join('').slice(0, w).replace(/\.+$/, '');
    });
    while (clean.length && !clean[clean.length - 1]) clean.pop();
    out[sp.id] = clean;
  }
  return out;
}
export function cleanSprites(raw: unknown, size: [number, number]): Sprite[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Sprite[] = [];
  const ids = new Set<string>(), names = new Set<string>();
  for (const f of raw.slice(0, MAX_SPRITES)) {
    const art = cleanArt((f as Sprite)?.art, 'kitty', size);
    const id = String((f as Sprite)?.id ?? '');
    if (!art || !/^[a-z0-9]{1,12}$/i.test(id) || ids.has(id)) continue;
    ids.add(id);
    const name = freeName(cleanName(String((f as Sprite).name ?? ''), `Sprite ${out.length + 1}`), names);
    names.add(nameKey(name));
    out.push({ id, name, art });
  }
  return out.length ? out : null;
}
// A name nobody else has: "Pose" is "Pose 2" if "Pose" is taken (taken is a set of nameKey()s).
export function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(nameKey(name))) return name;
  for (let n = 2; ; n++) {
    const tail = ` ${n}`, next = name.slice(0, LIMITS.name - tail.length).trimEnd() + tail;
    if (!taken.has(nameKey(next))) return next;
  }
}
// A step as it is kept: just the sprite's id, with the move only where it is not 0 (a bare id, the way steps used to be, is a step too).
export function cleanStep(raw: unknown): Step | null {
  const r = typeof raw === 'string' ? { id: raw } : (raw as Step | null);
  if (!r || typeof r.id !== 'string') return null;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Math.round(Number(v)))) : 0);
  const dx = n(r.dx), dy = n(r.dy);
  return { id: r.id, ...(dx && { dx }), ...(dy && { dy }) };
}
// The animations that are whole: an id and name each, a speed we offer, and only the steps that are sprites (an animation with
// none left stays, empty, for you to fill; the game skips it).
export function cleanAnimations(raw: unknown, sprites: Sprite[]): Animation[] {
  if (!Array.isArray(raw)) return [];
  const have = new Set(sprites.map((s) => s.id));
  const out: Animation[] = [];
  const ids = new Set<string>(), names = new Set<string>();
  for (const a of raw.slice(0, MAX_ANIMS)) {
    const id = String((a as Animation)?.id ?? '');
    if (!/^[a-z][a-z0-9]{0,15}$/i.test(id) || ids.has(id)) continue;
    ids.add(id);
    const name = freeName(cleanName(String((a as Animation).name ?? ''), id), names);
    names.add(nameKey(name));
    const steps = Array.isArray((a as Animation).steps) ? (a as Animation).steps.map(cleanStep).filter((x): x is Step => !!x && have.has(x.id)).slice(0, MAX_STEPS) : [];
    const before = cleanGhost((a as Animation).before), after = cleanGhost((a as Animation).after);
    out.push({ id, name, fps: FPS_CHOICES.includes(Number((a as Animation).fps)) ? Number((a as Animation).fps) : DEFAULT_FPS, steps, ...(before && { before }), ...(after && { after }) });
  }
  return out;
}
// An id for a new animation, from its name (lower-case letters and digits, not taken): "Happy dance" is "happydance".
export function newAnimId(name: string, animations: { id: string }[]): string {
  const base = (name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '') || 'anim').slice(0, 14);
  const taken = new Set(animations.map((a) => a.id));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`;
}
// 1 2 3 becomes 1 2 3 2 1: forward, then back without repeating the ends.
export const pingPong = (ids: string[]): string[] => [...ids, ...ids.slice(0, -1).reverse()];
// Steps from sprite numbers typed in: "1 2 3 2 1", "1-4" (a run, also backwards: "4-1"), commas or spaces. Numbers are places in
// the sprite list (the first is 1). Anything that isn't a sprite is left out and given back in `bad`.
export function stepsFromText(text: string, sprites: Sprite[], keep: Step[] = []): { steps: Step[]; bad: string[] } {
  const ids: string[] = [], bad: string[] = [];
  const at = (n: number) => (Number.isInteger(n) && n >= 1 && n <= sprites.length ? sprites[n - 1].id : undefined);
  for (const tok of text.split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(tok);
    const from = m ? Number(m[1]) : NaN, to = m ? Number(m[2] ?? m[1]) : NaN;
    if (!m || at(from) === undefined || at(to) === undefined) { bad.push(tok); continue; }
    const dir = to >= from ? 1 : -1;
    for (let n = from; n !== to + dir; n += dir) ids.push(at(n)!);
  }
  // a step that is still the same sprite in the same place keeps its move
  return { steps: ids.slice(0, MAX_STEPS).map((id, i) => (keep[i]?.id === id ? keep[i] : { id })), bad };
}
// The numbers of the steps, as stepsFromText reads them back ("1 2 3 2 1").
export const stepsToText = (steps: Step[], sprites: { id: string }[]): string =>
  steps.map((st) => sprites.findIndex((s) => s.id === st.id) + 1).filter((n) => n > 0).join(' ');
// A sprite id nobody has, and the next free "Sprite 3" name.
export function newSpriteId(sprites: { id: string }[]): string {
  const ids = new Set(sprites.map((f) => f.id));
  for (let n = sprites.length + 1; ; n++) if (!ids.has(`s${n}`)) return `s${n}`;
}
export function nextSpriteName(sprites: { name: string }[]): string {
  const taken = new Set(sprites.map((f) => nameKey(f.name)));
  for (let n = sprites.length + 1; ; n++) if (!taken.has(nameKey(`Sprite ${n}`))) return `Sprite ${n}`;
}
// Takes a sprite out of the list and every step that plays it (an animation left with no steps stays, empty).
export function removeSprite<T extends { id: string }>(sprites: T[], animations: Animation[], id: string): { sprites: T[]; animations: Animation[] } {
  return { sprites: sprites.filter((f) => f.id !== id), animations: animations.map((a) => ({ ...a, steps: a.steps.filter((x) => x.id !== id) })) };
}
// The sheet as the game uses it: sprites by id, animations by id (those with steps), and the size every sprite is.
export interface Sheet { w: number; h: number; sprites: Map<string, string[]>; zones: Map<string, string[]>; animations: Map<string, { fps: number; steps: Required<Step>[]; before?: Required<Ghost>; after?: Required<Ghost> }> }
export function sheetOf(data: PixelData): Sheet | null {
  const i = iconsOf(data, 'kitty').find((x) => x.id === SHEET_ID);   // yours, or the one that ships with the app
  if (!i?.sprites?.length) return null;
  const sprites = new Map(i.sprites.map((s) => [s.id, s.art]));
  const whole = (g?: Ghost) => { const c = cleanGhost(g); return c && { pose: c.pose, dx: c.dx ?? 0, dy: c.dy ?? 0 }; };
  const animations = new Map((i.animations ?? []).filter((a) => a.steps.length).map((a) => [a.id, { fps: a.fps, steps: a.steps.map(cleanStep).filter((st): st is Step => !!st).map((st) => ({ id: st.id, dx: st.dx ?? 0, dy: st.dy ?? 0 })), ...(whole(a.before) && { before: whole(a.before) }), ...(whole(a.after) && { after: whole(a.after) }) }]));
  return { w: i.sprites[0].art[0].length, h: i.sprites[0].art.length, sprites, zones: new Map(Object.entries(i.zones ?? {})), animations };
}

// ---- the export file ----
// One JSON file, made to be read and edited by hand (change a "group", say) and then put in the repo:
//   {
//     "format": "itty-bitty-kitty-icons", "version": 1, "exported": "2026-11-11",
//     "icons": [
//       { "category": "sticker", "id": "teapot", "status": "new", "name": "Teapot", "group": "user",
//         "art": ["................", ...16 rows of 16 letters] },
//       { "category": "sticker", "id": "star", "status": "changed", ... },
//       { "category": "weather", "id": "fog", "status": "deleted", "deleted": true, ... }
//     ]
//   }
// "status" says whether it is a new icon, a change to an official one (of the same id), or an official one you deleted
// (to take out of the code; its picture is the one it had). Only your icons are in it.
export const EXPORT_FORMAT = 'itty-bitty-kitty-icons';
// The time is in the name so that saving twice in a day does not make the device add its own " (1)" after the extension.
export const exportName = (day: string, time = '') => `kitty-icons-${day}${time ? `-${time}` : ''}.json`;

export function exportText(data: PixelData, day: string): string {
  const order = CATEGORIES.map((c) => c.id);
  const icons = [...data.icons].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.group.localeCompare(b.group) || a.updated - b.updated)
    .map((i) => ({ category: i.category, id: i.id, status: statusOf(i), ...(i.deleted && { deleted: true }), name: i.name, group: i.group, art: i.art,
      ...(i.spots && { spots: i.spots }), ...(i.props && { props: i.props }), ...(i.food !== undefined && { food: i.food }),
      ...(i.sprites && { sprites: i.sprites, animations: i.animations ?? [] }), ...(i.zones && { zones: i.zones }) }));
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, exported: day, icons }, null, 2) + '\n';
}

// Reads an export file back; throws a message to show when it is not one.
export function readExport(text: string): Omit<PixelIcon, 'updated'>[] {
  let raw: { format?: unknown; icons?: unknown };
  try { raw = JSON.parse(text); } catch { throw new Error("That file isn't an icon export."); }
  if (raw?.format !== EXPORT_FORMAT || !Array.isArray(raw.icons)) throw new Error("That file isn't an icon export.");
  const icons = raw.icons.map(checkIcon).filter((i): i is Omit<PixelIcon, 'updated'> => !!i);
  if (!icons.length) throw new Error('There are no icons in that file.');
  return icons;
}
// The icons of an export that would replace a different version of your own (a change or a new icon you have
// with the same id). An official icon you haven't changed is not in it: taking someone's change to it loses nothing.
export function importClashes(data: PixelData, icons: Omit<PixelIcon, 'updated'>[]): Omit<PixelIcon, 'updated'>[] {
  return icons.filter((i) => {
    const mine = data.icons.find((m) => m.category === i.category && m.id === i.id);
    return !!mine && (mine.name !== i.name || mine.group !== i.group || mine.art.join('\n') !== i.art.join('\n') || !!mine.deleted !== !!i.deleted
      || JSON.stringify([mine.sprites, mine.animations]) !== JSON.stringify([i.sprites, i.animations]));
  });
}

// Puts the icons of an export in. 'replace' puts them over yours with the same id; 'keep' keeps yours and adds each
// clashing one (see importClashes) as a new icon beside it, when it is a new icon's size (else yours stays and it is
// left out). Two icons with one name are then told apart (see uniqueNames).
export function importIcons(data: PixelData, icons: Omit<PixelIcon, 'updated'>[], mode: 'replace' | 'keep' = 'replace', now = Date.now()): PixelData {
  const clash = new Set(mode === 'keep' ? importClashes(data, icons) : []);
  const next = icons.reduce((d, i) => {
    if (!clash.has(i)) return putIcon(d, i, now);
    if (i.deleted || i.category === 'kitty') return d;   // keep yours: it is there, not deleted (and there is only one sheet)
    const [w, h] = sizeOf(i.category, null);
    if (!categoryOf(i.category).free && (i.art.length !== h || i.art.some((r) => r.length !== w))) return d;
    return putIcon(d, { ...i, id: newId(i.name, i.category, d), group: i.group === DEFAULT_GROUP ? USER_GROUP : i.group }, now);
  }, data);
  return uniqueNames(next, now);
}

// ---- names ----
// No two icons of a category share a name (in any case). Saving one with a taken name is not allowed; this finds it.
// A deleted icon's name is free (it is told apart again when it comes back).
const nameKey = (name: string) => name.trim().toLowerCase();
export function nameTaken(data: PixelData, cat: CategoryId, name: string, id: string | null): Shown | undefined {
  const key = nameKey(name);
  return liveIcons(data, cat).find((i) => i.id !== id && nameKey(i.name) === key);
}
// The safeguard, should two icons of a category end up with one name anyway (an import, or icons saved before the
// rule): they become "Star 1", "Star 2", ... in the order Kitty Gallery lists them, with numbers no other icon has.
export function uniqueNames(data: PixelData, now = Date.now()): PixelData {
  let next = data;
  for (const c of CATEGORIES) {
    const shown = liveIcons(next, c.id);
    const byName = new Map<string, Shown[]>();
    for (const i of shown) byName.set(nameKey(i.name), [...(byName.get(nameKey(i.name)) ?? []), i]);
    const taken = new Set(shown.map((i) => nameKey(i.name)));
    for (const same of byName.values()) {
      if (same.length < 2) continue;
      const base = same[0].name.trim();
      let n = 1;
      for (const i of same) {
        let name: string;
        do { const tail = ` ${n++}`; name = base.slice(0, LIMITS.name - tail.length).trimEnd() + tail; } while (taken.has(nameKey(name)));
        taken.add(nameKey(name));
        next = putIcon(next, { ...again(c.id, i), name }, now);
      }
    }
  }
  return next;
}

// ---- drawing on a grid (rows of letters as arrays) ----
export type Grid = string[][];
export const toGrid = (art: string[]): Grid => art.map((r) => [...r]);
export const toArt = (g: Grid): string[] => g.map((r) => r.join(''));
export const blankGrid = (w: number, h: number): Grid => Array.from({ length: h }, () => Array<string>(w).fill('.'));

// Flood fill from (x, y): every touching pixel of the same letter becomes `ch`.
export function floodFill(g: Grid, x: number, y: number, ch: string): Grid {
  const from = g[y]?.[x];
  if (from === undefined || from === ch) return g;
  const out = g.map((r) => r.slice());
  const stack = [[x, y]];
  while (stack.length) {
    const [cx, cy] = stack.pop()!;
    if (out[cy]?.[cx] !== from) continue;
    out[cy][cx] = ch;
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return out;
}
// The pixels on the straight line from a to b (both ends included).
export function linePoints([x0, y0]: [number, number], [x1, y1]: [number, number]): [number, number][] {
  const pts: [number, number][] = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return pts;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
// The Line tool: a line from a towards b in the nearest of the room's directions: 2 across for 1 down or up (the isometric edge, drawn as
// pairs of pixels, a step of one row every two), or upright. It goes as far as b does along that direction.
const EDGE_DIRS: [number, number][] = [[2, 1], [2, -1], [-2, 1], [-2, -1], [0, 1], [0, -1]];
export function linePoints21([x0, y0]: [number, number], [x1, y1]: [number, number]): [number, number][] {
  const dx = x1 - x0, dy = y1 - y0;
  if (!dx && !dy) return [[x0, y0]];
  const len = Math.hypot(dx, dy);
  const [sx, sy] = EDGE_DIRS.reduce((best, d) => ((dx * d[0] + dy * d[1]) / Math.hypot(...d) > (dx * best[0] + dy * best[1]) / Math.hypot(...best) ? d : best));
  const along = (dx * sx + dy * sy) / Math.hypot(sx, sy) || len;
  const pts: [number, number][] = [];
  if (Math.abs(sx) === 2) {                          // pairs: (x, y), (x + 1, y), then a row on
    const rows = Math.max(0, Math.round(along / Math.hypot(2, 1) - 0.25)), ux = sx / 2;
    for (let k = 0; k <= rows; k++) pts.push([x0 + 2 * k * ux, y0 + k * sy], [x0 + (2 * k + 1) * ux, y0 + k * sy]);
  } else {
    const n = Math.round(along);
    for (let k = 0; k <= n; k++) pts.push([x0 + k * sx, y0 + k * sy]);
  }
  return pts;
}
export const flipGrid = (g: Grid): Grid => g.map((r) => r.slice().reverse());
// The drawing on a board of another size: it keeps its top-left corner; new rows and columns are empty, and what no
// longer fits on the right or at the bottom is cut off.
export function resizeGrid(g: Grid, w: number, h: number): Grid {
  const out = blankGrid(w, h);
  for (let y = 0; y < Math.min(h, g.length); y++) for (let x = 0; x < Math.min(w, g[y].length); x++) out[y][x] = g[y][x];
  return out;
}
// Moves everything by (dx, dy); what goes off the edge is lost.
export function shiftGrid(g: Grid, dx: number, dy: number): Grid {
  const h = g.length, w = g[0]?.length ?? 0, out = blankGrid(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny][nx] = g[y][x];
  }
  return out;
}

// ---- a selection: a box of pixels lifted off the board, moved, and put down again ----
export interface Rect { x: number; y: number; w: number; h: number }
// The box from one corner to the other (both included), kept on the board.
export function rectOf([x0, y0]: [number, number], [x1, y1]: [number, number], w: number, h: number): Rect {
  const cx = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
  const ax = cx(Math.min(x0, x1), w), ay = cx(Math.min(y0, y1), h), bx = cx(Math.max(x0, x1), w), by = cx(Math.max(y0, y1), h);
  return { x: ax, y: ay, w: bx - ax + 1, h: by - ay + 1 };
}
export const inRect = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
// Takes the pixels in the box off the board: the board with a hole where they were, and the pixels.
export function liftArea(g: Grid, r: Rect): { grid: Grid; float: Grid } {
  const grid = g.map((row) => row.slice());
  const float = Array.from({ length: r.h }, (_, dy) => Array.from({ length: r.w }, (_, dx) => {
    const row = grid[r.y + dy], ch = row?.[r.x + dx];
    if (ch === undefined) return '.';
    row[r.x + dx] = '.';
    return ch;
  }));
  return { grid, float };
}
// Puts lifted pixels down at (x, y): empty ones leave what is under them, and what is off the board is lost.
export function dropFloat(g: Grid, float: Grid, x: number, y: number): Grid {
  const out = g.map((row) => row.slice());
  float.forEach((row, dy) => row.forEach((ch, dx) => {
    if (ch !== '.' && out[y + dy]?.[x + dx] !== undefined) out[y + dy][x + dx] = ch;
  }));
  return out;
}
