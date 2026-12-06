import { describe, expect, it } from 'vitest';
import { ALL_PIECES } from './pieces.ts';
import { KINDS, N, ORIGIN, ROOMS, add, setRoom, fits, move, remove, sanitize, spotsOf, starterLayout, tileAt, toScreen, turn, type Item, type Layout } from './model.ts';

const item = (kind: string, x: number, y: number, o: 0 | 1 = 0): Item => ({ id: kind, kind, x, y, o, ...(KINDS.find((k) => k.id === kind)?.wall && { wall: KINDS.find((k) => k.id === kind)!.wall }) });

describe('the pieces', () => {
  it('each has its picture, and every picture is a piece', () => {
    expect(KINDS.map((k) => k.id).sort()).toEqual(ALL_PIECES.map((p) => p.id).sort());
  });
  it('start as each room\'s picture has them, every one of them fitting', () => {
    for (const r of ROOMS) {
      setRoom(r.id);
      expect(sanitize(starterLayout()).items).toHaveLength(KINDS.filter((k) => (k.room ?? 'living') === r.id).length);
    }
    setRoom('living');
  });
  it('shows each room with its own floor corner', () => {
    setRoom('blue');
    expect(ORIGIN).toEqual([262, 256]);
    setRoom('living');
    expect(ORIGIN).toEqual([266, 194]);
  });
});

describe('fits', () => {
  it('keeps furniture on the floor', () => {
    expect(fits(item('table', 0, 0), [])).toBe(true);
    expect(fits(item('table', N - 3, 0), [])).toBe(false);          // 4 wide
    expect(fits(item('table', 0, N - 5), [])).toBe(false);          // 6 deep
    expect(fits(item('table', 0, N - 4, 1), [])).toBe(true);        // turned it is 6 wide and 4 deep
    expect(fits(item('stool', -1, 0), [])).toBe(false);
  });
  it('does not put two pieces on one tile, but a rug goes under furniture', () => {
    const l = [item('table', 0, 0)];
    expect(fits(item('stool', 1, 2), l)).toBe(false);
    expect(fits(item('stool', 4, 0), l)).toBe(true);
    expect(fits(item('rug', 0, 0), l)).toBe(true);
  });
  it('keeps a wall piece on its own wall', () => {
    const clock = item('clock', 0, 0), span: [number, number] = [444, 478];
    expect(fits(clock, [], span)).toBe(true);
    expect(fits({ ...clock, x: 1 }, [], span)).toBe(false);          // off the end of the wall
    expect(fits({ ...clock, x: -6 }, [], span)).toBe(true);          // towards the corner
    expect(fits({ ...clock, wall: 'L' }, [], span)).toBe(false);
  });
});

describe('changing the room', () => {
  const l: Layout = { v: 2, items: [item('table', 0, 0), item('stool', 10, 10)] };
  it('adds, moves and removes, and refuses what does not fit', () => {
    expect(add(l, item('stool', 8, 8)).items).toHaveLength(2);           // it is in the room already
    expect(add(l, item('pouf', 0, 0)).items).toHaveLength(2);            // the table is there
    expect(add(l, item('pouf', 8, 8)).items).toHaveLength(3);
    expect(move(l, 'stool', { x: 1, y: 0 })).toBe(l);
    expect(move(l, 'stool', { x: 8, y: 8 }).items[1]).toMatchObject({ x: 8, y: 8 });
    expect(remove(l, 'table').items.map((i) => i.id)).toEqual(['stool']);
  });
  it('turns a piece a quarter, and keeps it in the room', () => {
    const t = turn({ v: 2, items: [item('bench', N - 2, N - 6)] }, 'bench');
    expect(t.items[0].o).toBe(1);
    expect(fits(t.items[0], [])).toBe(true);
    expect(turn({ v: 2, items: [item('clock', 0, 0)] }, 'clock').items[0].o).toBe(0);   // walls: no turning
  });
});

describe('kitties', () => {
  it('can stand on free floor and on a seat, but not inside a cupboard', () => {
    const spots = spotsOf([item('sofa', 0, 4), item('cubes', 8, 0), item('rug', 4, 6)]);
    expect(spots.find((s) => s.x === 1 && s.y === 6)).toMatchObject({ z: 26, on: 'sofa' });
    expect(spots.find((s) => s.x === 9 && s.y === 1)).toBeUndefined();
    expect(spots.find((s) => s.x === 6 && s.y === 8)).toMatchObject({ z: 0 });   // a rug is floor
    expect(spots).toHaveLength(N * N - 4);
  });
});

describe('the screen', () => {
  it('finds the tile under a point', () => {
    for (const [x, y] of [[0, 0], [3, 1], [N - 1, N - 1], [0, N - 1], [N - 1, 0]]) {
      const [sx, sy] = toScreen(x + 0.5, y + 0.5);
      expect(tileAt(sx, sy)).toEqual([x, y]);
    }
    expect(tileAt(0, 0)).toBeNull();
  });
});

describe('saved rooms', () => {
  it('starts from the picture, and drops what does not belong', () => {
    expect(sanitize(null).items).toHaveLength(KINDS.filter((k) => !k.room).length);
    expect(sanitize({ v: 1, items: [] }).items).toHaveLength(KINDS.filter((k) => !k.room).length);   // a room from before the picture
    const s = sanitize({ v: 2, items: [item('table', 0, 0), { kind: 'dragon', x: 1, y: 1 }, item('stool', 0, 0), item('stool', 4, 4), item('pouf', 'a' as unknown as number, 1)] });
    expect(s.items.map((i) => i.kind)).toEqual(['table', 'stool']);
  });
});
