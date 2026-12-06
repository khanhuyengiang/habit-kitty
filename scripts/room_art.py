#!/usr/bin/env python3
"""Puts the recreated room into the app: its colours as the palette's Room family, and src/isoroom/room-art.ts.

    python3 scripts/room_art.py [K]

The empty room (room_empty.py) and the furniture (room_pieces.py) are drawn with the picture's own colours, a few hundred of them.
They are brought down to K shared colours (k-means in Lab, from the colours used most), which become the palette's "Room" family
(room1, room2, ... in src/shared/palette.ts, each with a letter in src/shared/stickers.ts so Kitty Gallery can draw with it), and
every pixel is written as that colour's letter.
For each piece it also writes where it stands in the picture (its top-left corner) and the floor it takes, so the room can start
out as the picture is and every piece can be moved from there.
"""
import json, re, sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from collections import Counter
from PIL import Image
from room_pieces import main as pieces_main
from trace_inspo import lab

ROOT = __file__.rsplit('/scripts/', 1)[0]
K = int(sys.argv[1]) if len(sys.argv) > 1 else 40
LETTERS = 'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΘΛΞΠΣΦΨΩϐϑϒϕϖϗϘϙϚϛϜϝϞϟϠϡ'
ORIGIN, TW, TH = (133, 97), 32, 16       # the floor's back corner, and a tile

def kmeans(colours, k, rounds=12):
    labs = {c: lab(c) for c in colours}
    d = lambda a, b: sum((x - y) ** 2 for x, y in zip(a, b))
    centres = []
    for c, _ in sorted(colours.items(), key=lambda t: -t[1]):           # start from the colours used most, each far enough from the others
        if all(d(labs[c], lab(z)) > 12 ** 2 for z in centres): centres.append(c)
        if len(centres) == k: break
    for _ in range(rounds):
        groups = {i: [] for i in range(len(centres))}
        for c, n in colours.items():
            i = min(range(len(centres)), key=lambda j: d(labs[c], lab(centres[j])))
            groups[i].append((c, n))
        new = []
        for i, g in groups.items():
            if not g: new.append(centres[i]); continue
            t = sum(n for _, n in g)
            new.append(tuple(round(sum(c[j] * n for c, n in g) / t) for j in range(3)))
        centres = new
    return centres

# ---- twice the size, the black line still one pixel ----
# Each pixel becomes 2 x 2, but the line round everything stays as thin as it was: a straight run of line (upright, flat, or 2 across for 1 down
# either way) is drawn again as one line twice as long, a single pixel wide, along the same slope; what is left of the line (corners,
# little curls) joins its neighbours with single-pixel steps. Where the line no longer is, the colour beside it takes its place.
def double(rows, dark):
    h, w = len(rows), len(rows[0])
    at = lambda x, y: rows[y][x] if 0 <= x < w and 0 <= y < h else '.'
    ink = {(x, y) for y in range(h) for x in range(w) if rows[y][x] in dark}
    W2, H2 = 2 * w, 2 * h
    out = [[None] * W2 for _ in range(H2)]
    for y in range(h):                                         # the colours, twice as big; the line's own blocks take the colour beside them
        for x in range(w):
            c = rows[y][x]
            for j in (0, 1):
                for i in (0, 1):
                    if (x, y) not in ink: out[2 * y + j][2 * x + i] = c; continue
                    di, dj = (1 if i else -1), (1 if j else -1)
                    beside = [at(x + di, y), at(x, y + dj), at(x + di, y + dj), at(x - di, y), at(x, y - dj)]
                    fill = next((b for b in beside if b != '.' and b not in dark), None)
                    out[2 * y + j][2 * x + i] = fill if fill and at(x + di, y) != '.' and at(x, y + dj) != '.' else (fill if fill and (at(x + di, y) != '.' or at(x, y + dj) != '.') else '.')
    line_of = {}
    def put(x, y, c):
        if 0 <= x < W2 and 0 <= y < H2: out[y][x] = c
    used = set()
    def colour(pts): return Counter(rows[y][x] for x, y in pts).most_common(1)[0][0]
    # slanting runs (2 across, 1 down): three rows or more
    for sign in (1, -1):
        keys = {}
        for (x, y) in ink:
            k = x - 2 * y if sign == 1 else x + 2 * y
            keys.setdefault(k, set()).add((x, y))
        for c in sorted(keys):
            pair = keys.get(c, set()) | keys.get(c + 1, set())
            rows_with = sorted({y for (x, y) in pair if ((2 * y + c, y) in ink and (2 * y + c + 1, y) in ink) if sign == 1} if sign == 1 else
                               {y for (x, y) in pair if ((c - 2 * y, y) in ink and (c - 2 * y + 1, y) in ink)})
            run = []
            for y in rows_with + [None]:
                if y is not None and (not run or y == run[-1] + 1): run.append(y); continue
                if len(run) >= 3:
                    pts = [(2 * yy + c + k, yy) if sign == 1 else (c - 2 * yy + k, yy) for yy in run for k in (0, 1)]
                    col = colour(pts)
                    y0, y1 = run[0], run[-1]
                    for ty in range(2 * y0, 2 * y1 + 2):
                        if sign == 1:
                            x = 2 * (2 * y0 + c) + 2 * (ty - 2 * y0)
                        else:
                            x = 2 * (c - 2 * y0 + 1) + 1 - 2 * (ty - 2 * y0) - 1
                        put(x, ty, col); put(x + 1, ty, col)
                    used.update(pts)
                run = [y] if y is not None else []
    # upright and flat runs: two pixels or more
    for (x, y) in sorted(ink):
        if (x, y) in used: continue
        if (x, y + 1) in ink and (x, y + 1) not in used and (x, y - 1) not in ink:
            yy = y
            while (x, yy + 1) in ink and (x, yy + 1) not in used: yy += 1
            col = colour([(x, k) for k in range(y, yy + 1)])
            for ty in range(2 * y, 2 * yy + 2): put(2 * x, ty, col)
            used.update((x, k) for k in range(y, yy + 1))
    for (x, y) in sorted(ink, key=lambda p: (p[1], p[0])):
        if (x, y) in used: continue
        if (x + 1, y) in ink and (x + 1, y) not in used and (x - 1, y) not in ink:
            xx = x
            while (x + 1 + (xx - x), y) in ink and (xx + 1, y) not in used: xx += 1
            col = colour([(k, y) for k in range(x, xx + 1)])
            for tx in range(2 * x, 2 * xx + 2): put(tx, 2 * y, col)
            used.update((k, y) for k in range(x, xx + 1))
    # what is left: a pixel each, joined to the line beside it
    for (x, y) in ink - used:
        c = rows[y][x]
        put(2 * x, 2 * y, c)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if (dx or dy) and (x + dx, y + dy) in ink: put(2 * x + dx, 2 * y + dy, c)
    return [''.join(c or '.' for c in r) for r in out]

def main():
    pieces = pieces_main(write=True)                                     # {id: (image, (left, top))}
    empty = Image.open(f'{ROOT}/inspo/room-empty.png').convert('RGBA')
    images = {'_room': (empty, (0, 0)), **pieces}
    count = Counter(im.getpixel((x, y))[:3] for im, _ in images.values() for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[3])
    centres = kmeans(count, K)
    centres.sort(key=lambda c: (lab(c)[0]))                               # dark to light
    hexes = ['#%02x%02x%02x' % c for c in centres]
    cl = [lab(c) for c in centres]
    near = {}
    def letter(c):
        if c not in near:
            l = lab(c)
            near[c] = LETTERS[min(range(len(cl)), key=lambda j: sum((x - y) ** 2 for x, y in zip(l, cl[j])))]
        return near[c]
    rows = {i: [''.join(letter(im.getpixel((x, y))[:3]) if im.getpixel((x, y))[3] else '.' for x in range(im.width)) for y in range(im.height)] for i, (im, _) in images.items()}
    dark = {LETTERS[j] for j, c in enumerate(centres) if 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 58}
    rows = {i: double(r, dark) for i, r in rows.items()}
    pieces = {i: (im, (2 * l, 2 * t)) for i, (im, (l, t)) in pieces.items()}
    empty_size = (empty.width * 2, empty.height * 2)
    spec = {p['id']: p for p in json.load(open(f'{ROOT}/inspo/room-pieces.json'))}
    # ---- the palette and the letters ----
    names = [f'room{i + 1}' for i in range(len(hexes))]
    pal = open(f'{ROOT}/src/shared/palette.ts').read()
    pal = re.sub(r"  // room \(the isometric room's own colours[^\n]*\n(  room\d+: '#[0-9a-f]{6}',\n)*", '', pal)
    block = "  // room (the isometric room's own colours, from its picture: scripts/room_art.py)\n" + ''.join(f"  {n}: '{h}',\n" for n, h in zip(names, hexes))
    pal = pal.replace("} as const;", block + "} as const;", 1)
    pal = re.sub(r"  \['Room', \[[^\]]*\]\],\n", '', pal)
    pal = pal.replace("];\n\n// Colours used before the palette", "  ['Room', [" + ', '.join(f"'{n}'" for n in names) + "]],\n];\n\n// Colours used before the palette", 1)
    open(f'{ROOT}/src/shared/palette.ts', 'w').write(pal)
    st = open(f'{ROOT}/src/shared/stickers.ts').read()
    st = re.sub(r"\n  // the isometric room's colours[^\n]*\n(  '[^']+': 'room\d+',(?: '[^']+': 'room\d+',)*\n)*", '\n', st)
    inks = ''.join(f"  '{LETTERS[i]}': '{n}',\n" for i, n in enumerate(names))
    st = st.replace("  '_': 'tan', '~': 'brown', '(': 'umber', ')': 'umberDark', '[': 'white', ']': 'grey300', '{': 'grey400', '}': 'charcoal',\n",
                    "  '_': 'tan', '~': 'brown', '(': 'umber', ')': 'umberDark', '[': 'white', ']': 'grey300', '{': 'grey400', '}': 'charcoal',\n"
                    "  // the isometric room's colours (scripts/room_art.py)\n" + inks, 1)
    open(f'{ROOT}/src/shared/stickers.ts', 'w').write(st)
    # ---- the art ----
    out = ["// The isometric room recreated from inspo/11 and 12 (the pixel-art living room), made by scripts/room_art.py: do not edit by hand,",
           "// change the pieces in Kitty Gallery (Room furniture) or the scripts. One letter per pixel, the palette's Room colours (see",
           "// PALETTE_INKS in ../shared/stickers.ts); '.' is empty.",
           "export interface RoomPieceArt { id: string; name: string; art: string[]; left: number; top: number }",
           f"export const ROOM_W = {empty_size[0]}, ROOM_H = {empty_size[1]};",
           "export const EMPTY_ROOM: string[] = ["] + [f"  '{r}'," for r in rows['_room']] + ["];", "export const ROOM_PIECES: RoomPieceArt[] = ["]
    for i, (im, (left, top)) in pieces.items():
        out.append(f"  {{ id: '{i}', name: '{spec[i]['name']}', left: {left}, top: {top}, art: [")
        out += [f"    '{r}'," for r in rows[i]]
        out.append("  ] },")
    out.append("];")
    open(f'{ROOT}/src/isoroom/room-art.ts', 'w').write('\n'.join(out) + '\n')
    err = sum(n * min(sum((x - y) ** 2 for x, y in zip(lab(c), z)) for z in cl) ** 0.5 for c, n in count.items()) / sum(count.values())
    print(f'{len(count)} colours -> {len(hexes)}; mean colour change {err:.1f} (Lab); {len(pieces)} pieces')

if __name__ == '__main__':
    main()
