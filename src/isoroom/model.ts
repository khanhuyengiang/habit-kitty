// Kitty Isometric Room: the rules of the room, with no drawing in them (the pictures are in ./art.ts, the screen in ./app.ts).
//
// The room is the living room of the picture in inspo/ (see ./room-art.ts): a corner seen from above, a floor of N x N tiles and two back
// walls, twice the size of the picture (so a kitty is the size of a kitty beside the sofa). A tile is 32 x 16 pixels on screen (2:1), so the floor is a diamond. Tile (x, y): x grows down and to the right, y down and to the
// left, (0, 0) is the corner at the back.
// Every piece starts where it stands in the picture, and moves from there: on the floor by whole tiles (it takes w x d of them, and
// turns a quarter to take d x w), on a wall by whole tiles along it. Rugs lie under everything.
import { BLUE_H, BLUE_W } from './room2-art.ts';
import { ROOM_H, ROOM_W } from './room-art.ts';

export const N = 14;
export const TILE_W = 32, TILE_H = 16;
export const WALL_H = 140;

// The rooms: the living room (inspo/11 and 12) and the blue room (inspo/13). Each is its own picture, with the back corner of its floor
// (tile (0, 0)'s back corner) where the picture has it, and its walls reaching across the screen from WALL_X[0] to the corner and on to
// WALL_X[1]. Every piece can go in either room: a piece from the other room keeps its height above the floor and its place on it.
export type RoomId = 'living' | 'blue';
export interface Room { id: RoomId; name: string; w: number; h: number; origin: [number, number]; wallX: [number, number] }
export const ROOMS: Room[] = [
  { id: 'living', name: 'Living room', w: ROOM_W, h: ROOM_H, origin: [266, 194], wallX: [46, 486] },
  { id: 'blue', name: 'Blue room', w: BLUE_W, h: BLUE_H, origin: [262, 256], wallX: [45, 481] },
];
export const roomOf = (id: RoomId): Room => ROOMS.find((r) => r.id === id) ?? ROOMS[0];
// The room being shown; what is below works in it. (These are live: they change with setRoom.)
export let room: RoomId = 'living';
export let SCENE_W = ROOM_W, SCENE_H = ROOM_H;
export let ORIGIN: [number, number] = roomOf('living').origin;   // where tile (0, 0)'s back corner is on screen
export let WALL_X: [number, number] = roomOf('living').wallX;
export function setRoom(id: RoomId) {
  const r = roomOf(id);
  room = r.id; SCENE_W = r.w; SCENE_H = r.h; ORIGIN = r.origin; WALL_X = r.wallX;
}
// How far a piece's picture moves to be in the room being shown, from the room it was drawn in.
export const shiftOf = (kind: string): [number, number] => {
  const home = roomOf(kindOf(kind)?.room ?? 'living').origin;
  return [ORIGIN[0] - home[0], ORIGIN[1] - home[1]];
};

export type Group = 'seat' | 'table' | 'store' | 'decor' | 'rug' | 'wall';
export const GROUPS: [Group, string][] = [['seat', 'Seats'], ['table', 'Tables'], ['store', 'Storage'], ['decor', 'Decor'], ['rug', 'Rugs'], ['wall', 'Walls']];

export interface Kind {
  id: string; name: string; group: Group;
  w: number; d: number;      // the floor it takes, in tiles
  x0: number; y0: number;    // where it stands in the picture: its back tile (on a wall: 0, 0)
  flat?: boolean;            // a rug: lies on the floor, things stand on it
  wall?: 'L' | 'R';          // hangs on that wall
  perch?: number;            // a kitty can sit on it, this many pixels above the floor
  room?: RoomId;             // the room whose picture it is from (the living room when not said)
}
// The pieces of the picture (their pictures are in ./room-art.ts, by the same id), back to front as the picture has them.
export const KINDS: Kind[] = [
  { id: 'window', name: 'Window', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L' },
  { id: 'board', name: 'Notice board', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L' },
  { id: 'wallplanter', name: 'Wall planter', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L' },
  { id: 'hangpot', name: 'Hanging pot', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L' },
  { id: 'frame', name: 'Small frame', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L' },
  { id: 'wallshelf', name: 'Wall shelf', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'R' },
  { id: 'clock', name: 'Wall clock', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'R' },
  { id: 'rug', name: 'Rug', group: 'rug', w: 4, d: 6, x0: 4, y0: 6, flat: true },
  { id: 'sideboard', name: 'Sideboard', group: 'table', w: 4, d: 2, x0: 0, y0: 0 },
  { id: 'planttable', name: 'Plant table', group: 'table', w: 2, d: 2, x0: 4, y0: 0 },
  { id: 'floorplant', name: 'Floor plant', group: 'decor', w: 2, d: 2, x0: 6, y0: 0 },
  { id: 'cubes', name: 'Cube shelves', group: 'store', w: 2, d: 2, x0: 8, y0: 0 },
  { id: 'bowl', name: 'Bread basket', group: 'decor', w: 2, d: 2, x0: 10, y0: 0 },
  { id: 'skateboard', name: 'Skateboard', group: 'decor', w: 2, d: 2, x0: 12, y0: 0 },
  { id: 'ottoman', name: 'Toolbox', group: 'store', w: 2, d: 2, x0: 0, y0: 2, perch: 22 },
  { id: 'stool', name: 'Stool', group: 'seat', w: 2, d: 2, x0: 10, y0: 2 },
  { id: 'greenbox', name: 'Green box', group: 'store', w: 2, d: 2, x0: 12, y0: 2 },
  { id: 'armchair', name: 'Armchair', group: 'seat', w: 2, d: 4, x0: 6, y0: 2, perch: 26 },
  { id: 'sofa', name: 'Sofa', group: 'seat', w: 2, d: 6, x0: 0, y0: 4, perch: 26 },
  { id: 'plant', name: 'Tall plant', group: 'decor', w: 2, d: 2, x0: 0, y0: 10 },
  { id: 'basket', name: 'Basket of oranges', group: 'store', w: 2, d: 2, x0: 2, y0: 10 },
  { id: 'table', name: 'Coffee table', group: 'table', w: 4, d: 6, x0: 4, y0: 6 },
  { id: 'bench', name: 'Bench', group: 'table', w: 2, d: 6, x0: 12, y0: 4, perch: 30 },
  { id: 'pouf', name: 'Cushion', group: 'seat', w: 2, d: 2, x0: 8, y0: 10, perch: 10 },
  // the blue room's
  { id: 'blue-frames', name: 'Picture frames', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L', room: 'blue' },
  { id: 'blue-branch', name: 'Flower branch', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L', room: 'blue' },
  { id: 'blue-mirror', name: 'Egg mirror', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L', room: 'blue' },
  { id: 'blue-window', name: 'Blue curtains', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'R', room: 'blue' },
  { id: 'blue-bookcase', name: 'Bookcase', group: 'store', w: 3, d: 3, x0: 0, y0: 4, room: 'blue' },
  { id: 'blue-cabinet', name: 'Low cabinet', group: 'store', w: 2, d: 2, x0: 0, y0: 7, room: 'blue' },
  { id: 'blue-shelf', name: 'Shelf unit', group: 'store', w: 4, d: 4, x0: 0, y0: 10, room: 'blue' },
  { id: 'blue-birdpic', name: 'Bird picture', group: 'wall', w: 1, d: 1, x0: 0, y0: 0, wall: 'L', room: 'blue' },
  { id: 'blue-rug', name: 'Blue rug', group: 'rug', w: 7, d: 7, x0: 5, y0: 5, flat: true, room: 'blue' },
  { id: 'blue-sofa', name: 'Blue sofa', group: 'seat', w: 7, d: 3, x0: 3, y0: 0, perch: 26, room: 'blue' },
  { id: 'blue-sidetable', name: 'Side table', group: 'table', w: 3, d: 4, x0: 11, y0: 0, perch: 24, room: 'blue' },
  { id: 'blue-table', name: 'Table and chair', group: 'table', w: 6, d: 6, x0: 7, y0: 7, room: 'blue' },
];
export const kindOf = (id: string): Kind | undefined => KINDS.find((k) => k.id === id);
export const orderOf = (id: string) => KINDS.findIndex((k) => k.id === id);

// Where a thing is: on the floor, (x, y) is its back tile; on a wall, x is how many tiles it has moved along the wall, away from the corner,
// from where it hangs in the picture (y is 0). `o` is 1 when a floor thing is turned a quarter. Each piece is in the room once: its id is its kind.
export interface Item { id: string; kind: string; x: number; y: number; o: 0 | 1; wall?: 'L' | 'R' }
export interface Layout { v: 2; items: Item[] }
export const emptyLayout = (): Layout => ({ v: 2, items: [] });
// What a new room has in it: its picture, as it is.
export const starterLayout = (r: RoomId = room): Layout => ({ v: 2, items: KINDS.filter((k) => (k.room ?? 'living') === r).map((k) => ({ id: k.id, kind: k.id, x: k.wall ? 0 : k.x0, y: k.wall ? 0 : k.y0, o: 0 as const, ...(k.wall && { wall: k.wall }) })) });

export const sizeOf = (it: Pick<Item, 'kind' | 'o'>): { w: number; d: number } => {
  const k = kindOf(it.kind);
  if (!k) return { w: 1, d: 1 };
  return it.o ? { w: k.d, d: k.w } : { w: k.w, d: k.d };
};
export const canTurn = (kind: string) => { const k = kindOf(kind); return !!k && !k.wall; };

const tilesOf = (it: Item): [number, number][] => {
  const { w, d } = sizeOf(it), out: [number, number][] = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) out.push([it.x + i, it.y + j]);
  return out;
};

// Can `it` be where it is, with `others` in the room? A floor thing must be on the floor and take no tile another one takes (a rug and a
// piece of furniture do not get in each other's way, but two rugs do). A wall thing must stay on its wall: `span` is how far its picture
// reaches across the screen where the picture hangs it. Wall things may overlap, as the board and the planter do in the picture.
export function fits(it: Item, others: readonly Item[], span?: [number, number]): boolean {
  const k = kindOf(it.kind);
  if (!k || !Number.isInteger(it.x) || !Number.isInteger(it.y)) return false;
  if (k.wall) {
    if (it.wall !== k.wall || it.y !== 0) return false;
    if (!span) return true;
    const shift = (k.wall === 'R' ? 1 : -1) * it.x * (TILE_W / 2);
    const [lo, hi] = k.wall === 'L' ? [WALL_X[0], ORIGIN[0] + 24] : [ORIGIN[0] - 24, WALL_X[1]];   // (the shelf reaches round the corner a little)
    return span[0] + shift >= lo && span[1] + shift <= hi;
  }
  if (it.wall) return false;
  const mine = tilesOf(it);
  if (mine.some(([x, y]) => x < 0 || y < 0 || x >= N || y >= N)) return false;
  return !others.some((o) => {
    const ok = kindOf(o.kind);
    if (o.id === it.id || o.wall || !ok || !!ok.flat !== !!k.flat) return false;
    return tilesOf(o).some(([x, y]) => mine.some(([a, b]) => a === x && b === y));
  });
}

export const add = (l: Layout, it: Item): Layout => (fits(it, l.items) && !l.items.some((i) => i.kind === it.kind) ? { ...l, items: [...l.items, it] } : l);
export const move = (l: Layout, id: string, to: Partial<Pick<Item, 'x' | 'y'>>, span?: [number, number]): Layout => {
  const it = l.items.find((i) => i.id === id);
  if (!it) return l;
  const next = { ...it, ...to };
  return fits(next, l.items, span) ? { ...l, items: l.items.map((i) => (i.id === id ? next : i)) } : l;
};
export const remove = (l: Layout, id: string): Layout => ({ ...l, items: l.items.filter((i) => i.id !== id) });
// Turned a quarter about its middle where it fits, else on the nearest tile where it does.
export function turn(l: Layout, id: string): Layout {
  const it = l.items.find((i) => i.id === id);
  if (!it || !canTurn(it.kind)) return l;
  const before = sizeOf(it), o = (it.o ? 0 : 1) as 0 | 1, after = sizeOf({ kind: it.kind, o });
  const cx = it.x + (before.w - after.w) / 2, cy = it.y + (before.d - after.d) / 2;
  const tries: [number, number][] = [];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) tries.push([x, y]);
  tries.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
  for (const [x, y] of tries) {
    const next: Item = { ...it, x, y, o };
    if (fits(next, l.items)) return { ...l, items: l.items.map((i) => (i.id === id ? next : i)) };
  }
  return l;
}

// Tidies what was saved: unknown things, things off the floor and things on top of each other are dropped. A room saved before the room
// was the picture (no v 2) starts again from the picture.
export function sanitize(raw: unknown, r: RoomId = room): Layout {
  const r0 = raw as { v?: unknown; items?: unknown } | null;
  if (!r0 || r0.v !== 2 || !Array.isArray(r0.items)) return starterLayout(r);
  const items: Item[] = [];
  for (const r of r0.items as Record<string, unknown>[]) {
    const k = r && typeof r.kind === 'string' ? kindOf(r.kind) : undefined;
    if (!k || typeof r.x !== 'number' || typeof r.y !== 'number' || items.some((i) => i.kind === k.id)) continue;
    const it: Item = { id: k.id, kind: k.id, x: r.x, y: r.y, o: r.o === 1 ? 1 : 0, ...(k.wall && { wall: k.wall }) };
    if (fits(it, items)) items.push(it);
  }
  return { v: 2, items };
}

// ---- where a kitty can be ----
export interface Spot { x: number; y: number; z: number; on?: string }
export const spotKey = (s: Pick<Spot, 'x' | 'y'>) => `${s.x},${s.y}`;
// Every tile a kitty may be on: the floor that no furniture takes, and the seats of the furniture that has them.
export function spotsOf(items: readonly Item[]): Spot[] {
  const out: Spot[] = [], floor = items.filter((i) => !i.wall && kindOf(i.kind) && !kindOf(i.kind)!.flat);
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    const on = floor.find((i) => tilesOf(i).some(([a, b]) => a === x && b === y));
    if (!on) out.push({ x, y, z: 0 });
    else { const p = kindOf(on.kind)!.perch; if (p) out.push({ x, y, z: p, on: on.id }); }
  }
  return out;
}

// ---- the screen ----
export const toScreen = (x: number, y: number, z = 0): [number, number] => [ORIGIN[0] + (x - y) * (TILE_W / 2), ORIGIN[1] + (x + y) * (TILE_H / 2) - z];
export function tileAt(px: number, py: number): [number, number] | null {
  const u = (px - ORIGIN[0]) / (TILE_W / 2), v = (py - ORIGIN[1]) / (TILE_H / 2);
  const x = Math.floor((v + u) / 2), y = Math.floor((v - u) / 2);
  return x >= 0 && y >= 0 && x < N && y < N ? [x, y] : null;
}
export const depthOf = (x: number, y: number, w: number, d: number) => x + y + w + d;
