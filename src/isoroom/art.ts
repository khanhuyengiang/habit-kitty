// Kitty Isometric Room: the pictures. The rooms and their furniture are the living room and the blue room of the pictures in inspo/,
// pixel for pixel (see ./room-art.ts and ./room2-art.ts, made by scripts/room_art.py and scripts/room2_art.py); a piece you changed in Kitty Gallery is drawn from your picture (see ./pieces.ts).
// A piece stands where the picture has it, moved by whole tiles; turned a quarter it is its picture the other way round.
import { PALETTE, type PaletteName } from '../shared/palette.ts';
import { PALETTE_INKS } from '../shared/stickers.ts';
import { ALL_PIECES, pieceArt } from './pieces.ts';
import { ORIGIN, TILE_H, TILE_W, kindOf, room, shiftOf, sizeOf, type Item, type Kind, type RoomId } from './model.ts';

export type Phase = 'day' | 'dusk' | 'night';
const colourOf = (ch: string): string | undefined => { const n = PALETTE_INKS[ch]; return n ? PALETTE[n as PaletteName] : undefined; };

export function svgOf(rows: string[], cls = ''): string {
  const w = Math.max(0, ...rows.map((r) => r.length)), paths = new Map<string, string>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = colourOf(row[x]);
      if (!c) continue;
      let n = 1;
      while (x + n < row.length && row[x + n] === row[x]) n++;
      paths.set(c, (paths.get(c) ?? '') + `M${x} ${y}h${n}v1h-${n}z`);
      x += n - 1;
    }
  });
  return `<svg class="pxs iso-art ${cls}" style="--w:${w};--h:${rows.length}" viewBox="0 0 ${w} ${rows.length}" aria-hidden="true" shape-rendering="crispEdges">${[...paths].map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')}</svg>`;
}

export interface Sprite { svg: string; w: number; h: number }
const cache = new Map<string, Sprite>();
export function spriteOf(item: Pick<Item, 'kind' | 'o'>): Sprite | null {
  const art = pieceArt(item.kind);
  if (!art?.length) return null;
  const key = `${item.kind}|${item.o}|${art.join('')}`;
  let s = cache.get(key);
  if (!s) {
    const rows = item.o ? art.map((r) => [...r].reverse().join('')) : art;
    s = { svg: svgOf(rows), w: Math.max(...art.map((r) => r.length)), h: art.length };
    if (cache.size > 200) cache.clear();
    cache.set(key, s);
  }
  return s;
}
// Where a piece's picture goes: where the picture of the room has it, moved by the tiles it has moved. Its picture keeps its middle and its
// bottom there (so a picture you made wider or taller in Kitty Gallery grows round it). Turned, it is mirrored about the middle of its floor.
export function placeOf(item: Item): { left: number; top: number } | null {
  const k = kindOf(item.kind), orig = ALL_PIECES.find((p) => p.id === item.kind), s = spriteOf(item);
  if (!k || !orig || !s) return null;
  const [dx, dy] = shiftOf(k.id);                     // (a piece from the other room: where its picture would be in this one)
  const cx0 = orig.left + dx + Math.max(...orig.art.map((r) => r.length)) / 2, bottom0 = orig.top + dy + orig.art.length;
  if (k.wall) {                                         // along its wall: a tile away from the corner is 16 across and 8 down
    const cx = cx0 + (k.wall === 'R' ? 1 : -1) * item.x * (TILE_W / 2), bottom = bottom0 + item.x * (TILE_H / 2);
    return { left: Math.round(cx - s.w / 2), top: Math.round(bottom - s.h) };
  }
  const { w, d } = sizeOf(item);
  const mid = (x: number, y: number, ww: number, dd: number) => ORIGIN[0] + (x + ww / 2 - (y + dd / 2)) * (TILE_W / 2);   // the floor's middle, across
  const front = (x: number, y: number, ww: number, dd: number) => (x + ww + y + dd) * (TILE_H / 2);         // its front corner, down
  const across = cx0 - mid(k.x0, k.y0, k.w, k.d), down = bottom0 - front(k.x0, k.y0, k.w, k.d);
  const cx = mid(item.x, item.y, w, d) + (item.o ? -across : across), bottom = front(item.x, item.y, w, d) + down;
  return { left: Math.round(cx - s.w / 2), top: Math.round(bottom - s.h) };
}
// How far a wall piece's picture reaches across the screen where the picture of the room hangs it.
export function spanOf(kind: string): [number, number] {
  const o = ALL_PIECES.find((p) => p.id === kind), dx = shiftOf(kind)[0];
  return o ? [o.left + dx, o.left + dx + Math.max(...o.art.map((r) => r.length))] : [0, 0];
}
export const previewSvg = (k: Kind): string => {
  const art = pieceArt(k.id);
  return art ? svgOf(art, 'thumb') : '';
};

// The empty room: its picture, or yours from Kitty Gallery (Isometric rooms).
const shells = new Map<string, string>();
export const shellSvg = (r: RoomId = room) => {
  const art = pieceArt(`iso-${r}`) ?? [], key = `${r}|${art.join('')}`;
  let s = shells.get(key);
  if (!s) { if (shells.size > 4) shells.clear(); s = svgOf(art, 'shell'); shells.set(key, s); }
  return s;
};
