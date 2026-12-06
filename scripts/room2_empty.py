#!/usr/bin/env python3
"""The empty blue room: inspo/room2-recreated.png with the furniture taken away (inspo/room2-empty.png, and a 2x copy).

Its walls and floor are patterned (the wallpaper's stars, the rail of white bars, the floor's tiles), so each part is made again from
its own pattern: the shift that maps the pattern onto itself is found (two of them, not in line), and each pixel takes the colour the
pattern has there most often, looking at it shifted by every multiple of them. Furniture covers too little of any part to win, so it
goes, and what it hid comes back. The frame round the room is kept as it is.
"""
from collections import Counter
from PIL import Image

ROOT = __file__.rsplit('/scripts/', 1)[0]
CORNER = 262                      # the first column of the right-hand wall
# lines across each wall, as x + 2y (left wall) and x - 2y (right wall): under the frame, the top of the rail, where wall meets floor
TOP_L, RAIL_L, BASE_L = 330, 616, 775
TOP_R, RAIL_R, BASE_R = 194, -92, -250
INNER_X = (45, 481)               # the walls' inner edges (inside the frame)
FRONT_L, FRONT_R = -706, 1229     # the floor's front edges inside the frame: x - 2y (the front-left edge), x + 2y (the front-right one)
FLOOR_AT = (150, 420)             # a pixel of bare floor
BARS = 13.7                       # the rail's bars repeat every 13.7 pixels across (they do not fall on whole pixels)
MIRROR = 523                      # x and MIRROR - x are the same place on the two walls

def region(x, y):
    if not (INNER_X[0] <= x <= INNER_X[1]): return None
    l, r = x + 2 * y, x - 2 * y
    if x < CORNER:
        if TOP_L <= l < RAIL_L: return 'wall-L'
        if RAIL_L <= l < BASE_L: return 'rail-L'
    else:
        if RAIL_R < r <= TOP_R: return 'wall-R'
        if BASE_R < r <= RAIL_R: return 'rail-R'
    if (x < CORNER and l >= BASE_L or x >= CORNER and r <= BASE_R) and r > FRONT_L and l < FRONT_R: return 'floor'
    return None

# The shifts that map each part's pattern onto itself, measured on the room (scripts: the best match of the pattern's pale marks over all
# shifts): the wallpaper's stars repeat 55 pixels up the wall and, staggered, 27 across; the rail's bars every 14 pixels along the wall.
LATTICE = {'wall-R': ((27, -14), (0, 55)), 'wall-L': ((-27, -14), (0, 55))}

def main():
    room = Image.open(f'{ROOT}/inspo/room2-recreated.png').convert('RGBA')
    W, H = room.size
    colour = {(x, y): room.getpixel((x, y))[:3] for y in range(H) for x in range(W) if room.getpixel((x, y))[3]}
    parts = {}
    for p in colour:
        r = region(*p)
        if r: parts.setdefault(r, []).append(p)
    out = room.copy()
    floor = colour[FLOOR_AT]
    for p in parts.pop('floor'): out.putpixel(p, floor + (255,))      # the floor: one colour (its faint tiles are left out, as in the living room)
    # the right-hand rail: its bars, from the bars that show, every BARS pixels along the wall; the left-hand one is its mirror (the shelves
    # hide nearly all of it)
    rail = set(parts.pop('rail-R'))
    made = {}
    for (x, y) in rail:
        votes = Counter()
        for k in range(-16, 17):
            dx = round(k * BARS)
            q = (x + dx, y + dx // 2)
            if q in rail: votes[colour[q]] += 1
        made[(x, y)] = votes.most_common(1)[0][0]
    for (x, y) in sorted(parts.pop('rail-L'), key=lambda p: p[1]):
        q = next((q for q in ((MIRROR - x, y), (MIRROR - x, y - 1), (MIRROR - x, y + 1), (MIRROR - x - 1, y), (MIRROR - x + 1, y)) if q in made), None)
        out.putpixel((x, y), (made[q] if q else out.getpixel((x, y - 1))[:3]) + (255,))
    for q, c in made.items(): out.putpixel(q, c + (255,))
    for name, pts in parts.items():
        t1, t2 = LATTICE[name]
        S = set(pts)
        for (x, y) in pts:
            votes = Counter()
            for i in range(-16, 17):
                for j in (range(-8, 9) if t2 else [0]):
                    q = (x + i * t1[0] + j * (t2[0] if t2 else 0), y + i * t1[1] + j * (t2[1] if t2 else 0))
                    if q in S: votes[colour[q]] += 1
            out.putpixel((x, y), votes.most_common(1)[0][0] + (255,))
    # pixels on the seams between the parts (where wall meets floor) take the colour above them; the corner gets its dark line back
    def inside(x, y):
        l, r = x + 2 * y, x - 2 * y
        return INNER_X[0] <= x <= INNER_X[1] and (l >= TOP_L if x < CORNER else r <= TOP_R) and r > FRONT_L and l < FRONT_R
    for x in range(INNER_X[0], INNER_X[1] + 1):
        for y in range(H):
            if (x, y) in colour and inside(x, y) and not region(x, y) and y > 0: out.putpixel((x, y), out.getpixel((x, y - 1)))
    line = Counter(colour[(CORNER, y)] for y in range(H) if (CORNER, y) in colour and region(CORNER, y) == 'wall-R').most_common(3)
    dark = min((c for c, _ in line), key=sum)
    for y in range(H):
        if region(CORNER, y) == 'wall-R': out.putpixel((CORNER, y), dark + (255,))
    out.save(f'{ROOT}/inspo/room2-empty.png')
    out.resize((W * 2, H * 2), Image.NEAREST).save(f'{ROOT}/inspo/room2-empty-x2.png')

if __name__ == '__main__':
    main()
