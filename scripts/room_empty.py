#!/usr/bin/env python3
"""The empty room: inspo/room-recreated.png with everything in it taken away (inspo/room-empty.png, and a 4x copy).

The room is a corner: a left wall, a right wall and a floor, each one colour, with the black outline round it, the trim along the top of
the walls, a thin strip down each outer wall edge, and a black line where the walls meet the floor. All of it is read from the room
(the colours are the most common ones where nothing stands in front) and drawn again along exact 2:1 lines, so what furniture hid is
filled in the same way as what it did not.
"""
from collections import Counter
from PIL import Image

ROOT = __file__.rsplit('/scripts/', 1)[0]
CORNER_X = 133                  # the first column of the right-hand wall
TOP_R, TOP_L = 78, 187          # the top outline: x - 2y = 78 (right wall), x + 2y = 187 (left wall) (and one more: a line is 2 wide)
BASE_R, BASE_L = -60, 324       # where the walls meet the floor, the same way
TRIM = 4                        # rows of trim under the top outline

def main():
    room = Image.open(f'{ROOT}/inspo/room-recreated.png').convert('RGBA')
    W, H = room.size
    on = lambda x, y: 0 <= x < W and 0 <= y < H and room.getpixel((x, y))[3] > 0
    rgb = lambda x, y: room.getpixel((x, y))[:3]
    mode = lambda cs: Counter(cs).most_common(1)[0][0] if cs else None
    edge = lambda x, y: on(x, y) and any(not on(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
    line = mode([rgb(x, y) for y in range(H) for x in range(W) if edge(x, y)])
    top = {x: min(y for y in range(H) if on(x, y)) for x in range(W) if any(on(x, y) for y in range(H))}
    left = lambda x: x < CORNER_X
    on_base = lambda x, y: (x - 2 * y in (BASE_R, BASE_R + 1)) if not left(x) else (x + 2 * y in (BASE_L, BASE_L + 1))
    below_base = lambda x, y: (x - 2 * y < BASE_R) if not left(x) else (x + 2 * y > BASE_L + 1)
    xs = sorted(top)
    x_first, x_last = xs[0], xs[-1]
    # the colours: trim rows (per wall), the walls, the edge strips, the floor
    trim = {side: [mode([rgb(x, top[x] + k) for x in xs if (left(x) == (side == 'L')) and x_first + 3 < x < x_last - 2 and on(x, top[x] + k)]) for k in range(1, TRIM + 1)] for side in 'LR'}
    wall = {side: mode([rgb(x, y) for x in xs if left(x) == (side == 'L') and x_first + 3 < x < x_last - 2 for y in range(top[x] + TRIM + 1, top[x] + TRIM + 12) if on(x, y) and not below_base(x, y)]) for side in 'LR'}
    strip_l = [mode([rgb(x, y) for y in range(top[x] + TRIM + 1, H) if on(x, y) and not below_base(x, y) and not edge(x, y)]) for x in (x_first + 1, x_first + 2)]
    strip_r = mode([rgb(x_last - 1, y) for y in range(top[x_last - 1] + TRIM + 1, H) if on(x_last - 1, y) and not below_base(x_last - 1, y) and not edge(x_last - 1, y)])
    floor = mode([rgb(x, y) for x in xs for y in range(H) if on(x, y) and below_base(x, y) and not edge(x, y) and not on_base(x, y)])
    print('line', line, 'trim', trim, 'walls', wall, 'strips', strip_l, strip_r, 'floor', floor)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for x in xs:
        side = 'L' if left(x) else 'R'
        for y in range(H):
            if not on(x, y): continue
            if edge(x, y) or on_base(x, y): c = line
            elif below_base(x, y): c = floor
            elif y - top[x] <= TRIM: c = trim[side][y - top[x] - 1]
            elif x in (x_first + 1, x_first + 2): c = strip_l[x - x_first - 1]
            elif x == x_last - 1: c = strip_r
            else: c = wall[side]
            out.putpixel((x, y), c + (255,))
    out.save(f'{ROOT}/inspo/room-empty.png')
    out.resize((W * 4, H * 4), Image.NEAREST).save(f'{ROOT}/inspo/room-empty-x4.png')

if __name__ == '__main__':
    main()
