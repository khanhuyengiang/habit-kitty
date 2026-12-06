#!/usr/bin/env python3
"""The furniture of the recreated room, each piece on its own: inspo/room-pieces/<id>.png, and a sheet of them all (room-pieces-x4.png).

Which piece each pixel is comes from room_label.py; what other things hid is made again from what shows (see complete()).
"""
import json
from collections import Counter
from PIL import Image, ImageDraw

ROOT = __file__.rsplit('/scripts/', 1)[0]
import os
ROOM = os.environ.get('ROOM', 'room')      # which room: 'room' (the living room) or 'room2' (the blue room); its files are inspo/<ROOM>-*
dist = lambda a, b: sum(abs(x - y) for x, y in zip(a, b))
lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
pale = lambda c: lum(c) > 200 and max(c) - min(c) < 70          # the curtains' cream
olive = lambda c: c[1] >= c[2] + 25 and c[0] < 190 and abs(c[0] - c[1]) < 40 and lum(c) > 60   # the rug's green

def main(write=True):
    from room_label import labels
    lab, room, (W, H) = labels()                                       # which piece each pixel is (see room_label.py)
    pieces = {}
    for q, i in lab.items():
        if i: pieces.setdefault(i, {})[q] = room.getpixel(q)
    FLOOR, SHADOW = ((218, 155, 88), (210, 123, 79)) if ROOM == 'room' else ((225, 217, 209), (205, 195, 190))
    for i, px in pieces.items():                                   # the floor's shadow and glow round a piece (outside its black line) are not the piece
        if i in ('rug', 'window', 'pouf'): continue
        st = [q for q in px if any(lab.get((q[0] + dx, q[1] + dy)) is None for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        gone = set()
        while st:
            q = st.pop()
            if q in gone or q not in px: continue
            c = px[q][:3]
            if lum(c) < 58 or not (dist(c, FLOOR) <= 25 or dist(c, SHADOW) <= 40): continue
            gone.add(q); st += [(q[0] + dx, q[1] + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        for q in gone: del px[q]
    for i, px in pieces.items():                                   # bits left over from a neighbour: small patches not joined to the piece go
        comps, seen = [], set()
        for q0 in px:
            if q0 in seen: continue
            comp, st = [], [q0]
            while st:
                q = st.pop()
                if q in seen or q not in px: continue
                seen.add(q); comp.append(q)
                st += [(q[0] + dx, q[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]
            comps.append(comp)
        big = max(len(c) for c in comps)
        for c in comps:
            if len(c) < max(12, big // 8):
                for q in c: del px[q]
    for i, px in pieces.items():                                   # holes inside a piece (wall colour seen through it) are part of it
        x0, y0 = min(q[0] for q in px) - 1, min(q[1] for q in px) - 1
        x1, y1 = max(q[0] for q in px) + 1, max(q[1] for q in px) + 1
        out, st = set(), [(x, y) for x in range(x0, x1 + 1) for y in (y0, y1)] + [(x, y) for y in range(y0, y1 + 1) for x in (x0, x1)]
        while st:
            q = st.pop()
            if q in out or q in px or not (x0 <= q[0] <= x1 and y0 <= q[1] <= y1): continue
            out.add(q); st += [(q[0] + 1, q[1]), (q[0] - 1, q[1]), (q[0], q[1] + 1), (q[0], q[1] - 1)]
        for y in range(y0 + 1, y1):
            for x in range(x0 + 1, x1):
                if (x, y) not in px and (x, y) not in out and not lab.get((x, y)) and room.getpixel((x, y))[3]: px[(x, y)] = room.getpixel((x, y))
    for i in ('ottoman', 'skateboard', 'stool', 'greenbox', 'bowl', 'basket', 'pouf'):   # loose ends of line (a wire, a neighbour's edge) are cut back
        px = pieces.get(i, {})
        while True:
            ends = [q for q in px if sum((q[0] + dx, q[1] + dy) in px for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy) <= 1]
            if not ends: break
            for q in ends: del px[q]
    if ROOM == 'room': complete(pieces, room, lab)                # (what the living room's furniture hid)
    if ROOM == 'room2': complete2(pieces, room, lab)
    pieces = {i: crop(px) for i, px in pieces.items()}
    if write:
        import os
        os.makedirs(f'{ROOT}/inspo/{ROOM}-pieces', exist_ok=True)
        for i, (img, _) in pieces.items(): img.save(f'{ROOT}/inspo/{ROOM}-pieces/{i}.png')
        sheet(pieces, f'{ROOT}/inspo/{ROOM}-pieces-x4.png')
    return pieces

# ---- what other things hid: made again from what shows ----
LINE = (71, 36, 0, 255)                     # the room's black line
RUG = (-266, -157, 406, 471)                # the rug: x - 2y and x + 2y between these (it is a 2:1 diamond; found from where its green shows)
BASE_L = 324                                # where the left wall meets the floor: x + 2y = 324
def complete(pieces, room, lab):
    if 'rug' in pieces or True:             # the rug: its whole diamond, its green, its line round it (the pattern it has is a plain green)
        u0, u1, v0, v1 = RUG
        inside = lambda x, y: u0 <= x - 2 * y <= u1 + 1 and v0 <= x + 2 * y <= v1 + 1
        green = (148, 132, 73, 255)
        rug = {}
        for y in range(100, 220):
            for x in range(30, 200):
                if not inside(x, y): continue
                rug[(x, y)] = LINE if any(not inside(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))) else green
        pieces['rug'] = rug
    if 'wallshelf' in pieces:               # the shelf's plank runs on behind the plants and the top cube, the way it runs where it shows
        sh = pieces['wallshelf']
        U0, U1, X0, X1 = 27, 39, 124, 227    # the plank, its light underneath and its lines: x - 2y between U0 and U1 (it slopes as the wall does)
        by_u = {}
        for (x, y), c in sh.items(): by_u.setdefault(x - 2 * y, []).append((x, c))
        for (x, y), i in lab.items():
            u = x - 2 * y
            if i and i != 'wallshelf' and U0 <= u <= U1 and X0 <= x <= X1 and by_u.get(u):
                sh[(x, y)] = min(by_u[u], key=lambda t: abs(t[0] - x))[1]
    if 'cubes' in pieces:                   # the cube shelves end at their own outline: above the top cube's top is the shelf behind; left of
        cu = pieces['cubes']                # their left side, the floor plant's leaves
        top = lambda x: 91 - (x - 189) / 2 if x <= 203 else 84 + (x - 203) / 2
        for q in [q for q in cu if q[0] < 189 or q[1] < top(q[0])]: del cu[q]
    for i in ('pouf', 'basket'):             # the rug's green round them is the rug's
        for q in [q for q, c in pieces.get(i, {}).items() if olive(c)]: del pieces[i][q]
    if 'stool' in pieces:                   # nothing above the stool's seat is the stool's (that is the cube shelves behind it)
        for q in [q for q in pieces['stool'] if q[1] < 132 or not (197 <= q[0] <= 212 and q[1] <= 157)]: del pieces['stool'][q]
    if 'window' in pieces:                  # the curtains go on down to the floor, the way they hang above what hides them
        win = pieces['window']
        # next to what hid them (2 pixels round it) the curtains show that thing's edge and shadow: those are made again too
        hid = {q for q, i in lab.items() if i and i != 'window' and 24 <= q[0] < 90}
        for q in [q for q in win if any((q[0] + dx, q[1] + dy) in hid for dx in range(-2, 3) for dy in range(-2, 3)) and q[1] > 95]: del win[q]
        for q in [q for q in win if q[0] > 89]: del win[q]     # the sunlight on the wall beside the window is not part of it
        for x in range(24, 90):
            col = sorted(y for (xx, y) in win if xx == x)
            if not col: continue
            last = None
            for y in range(col[0], (BASE_L - x - 1) // 2 + 1):
                if (x, y) in win:
                    if lum(win[(x, y)]) >= 58: last = win[(x, y)]       # (a line is not carried on down: it was the edge of what hid it)
                elif last: win[(x, y)] = last
    if 'plant' in pieces:                   # the curtains showing between the leaves are not the plant's, nor is the curtain's edge to its left
        for q in [q for q, c in pieces['plant'].items() if pale(c) or q[0] < 34]: del pieces['plant'][q]

# The blue room's rug: a 2:1 diamond with stripes along its edges. It is made again whole (the table and the chair hide its middle) from
# its stripes as the picture has them, measured up from its front corner: how far in from the nearest edge each stripe is (in x - 2y or
# x + 2y, two to a row) and its colour.
RUG2 = (-633, -420, 942, 1156)              # x - 2y and x + 2y between these
RUG2_STRIPES = [(2, (150, 126, 121)), (4, (200, 200, 211)), (20, (252, 242, 238)), (22, (223, 232, 245)), (30, (114, 137, 169)),
                (32, (192, 210, 231)), (34, (252, 242, 238)), (36, (223, 232, 245)), (38, (114, 137, 169)), (40, (155, 177, 205)),
                (42, (223, 232, 245)), (10 ** 6, (252, 242, 238))]   # (up to this far in, this colour)
def complete2(pieces, room, lab):
    u0, u1, v0, v1 = RUG2
    rug = {}
    for y in range(room.height):
        for x in range(room.width):
            u, v = x - 2 * y, x + 2 * y
            if not (u0 <= u <= u1 and v0 <= v <= v1): continue
            d = min(u - u0, u1 - u, v - v0, v1 - v)
            rug[(x, y)] = next(c for upto, c in RUG2_STRIPES if d < upto) + (255,)
    pieces['blue-rug'] = rug

def crop(px):
    x0, y0 = min(q[0] for q in px), min(q[1] for q in px)
    x1, y1 = max(q[0] for q in px), max(q[1] for q in px)
    img = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1), (0, 0, 0, 0))
    for (x, y), c in px.items(): img.putpixel((x - x0, y - y0), c)
    return img, (x0, y0)

def sheet(pieces, path, scale=4, per_row=6):
    items = list(pieces.items())
    rows = [items[i:i + per_row] for i in range(0, len(items), per_row)]
    pad = 8
    W = max(sum(im.width * scale + pad for _, (im, _) in r) for r in rows) + pad
    H = sum(max(im.height for _, (im, _) in r) * scale + pad + 14 for r in rows) + pad
    out = Image.new('RGBA', (W, H), (235, 232, 245, 255))
    d = ImageDraw.Draw(out)
    y = pad
    for r in rows:
        x = pad
        for i, (im, _) in r:
            d.text((x, y), i, fill=(60, 40, 90, 255))
            big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
            out.alpha_composite(big, (x, y + 14))
            x += im.width * scale + pad
        y += max(im.height for _, (im, _) in r) * scale + pad + 14
    out.save(path)

if __name__ == '__main__':
    main()
