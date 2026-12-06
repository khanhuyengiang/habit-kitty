#!/usr/bin/env python3
"""Puts the blue room (inspo/13) into the app: its colours as the palette's "Blue room" family, and src/isoroom/room2-art.ts.

    python3 scripts/room2_art.py [K]

As room_art.py does for the living room: the empty room (room2_empty.py) and the pieces (room_pieces.py, ROOM=room2) are brought down to
K shared colours (k-means in Lab). A colour the palette already has (nearly the same: within DE_SAME in Lab) is that colour, with its
letter; the rest are new, blueroom1, blueroom2, ... (each with a Cyrillic letter in src/shared/stickers.ts so Kitty Gallery can draw with
it). The blue room is drawn at the room's size already (its picture was big enough), so it is not doubled.
"""
import os, re, sys
os.environ['ROOM'] = 'room2'
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from collections import Counter
from PIL import Image
from room_pieces import main as pieces_main
from room_art import kmeans
from trace_inspo import lab

ROOT = __file__.rsplit('/scripts/', 1)[0]
K = int(sys.argv[1]) if len(sys.argv) > 1 else 40
DE_SAME = 4.0
LETTERS = 'бгджзийлптфцчшщъыьэюяБГДЖЗИЙЛПФЦЧШЩЪЫЬЭЮЯђћџ'   # (no letter that looks like a Latin one)

def palette_now():
    """The palette's colours and their letters, as they are now (without the blue room's own, which are written again)."""
    pal = open(f'{ROOT}/src/shared/palette.ts').read()
    pal = re.sub(r"  // blue room \(the isometric blue room's own colours[^\n]*\n(  blueroom\d+: '#[0-9a-f]{6}',\n)*", '', pal)
    pal = re.sub(r"  \['Blue room', \[[^\]]*\]\],\n", '', pal)
    hexes = dict(re.findall(r"^  (\w+): '(#[0-9a-f]{6})',", pal, re.M))
    st = open(f'{ROOT}/src/shared/stickers.ts').read()
    st = re.sub(r"  // the isometric blue room's colours[^\n]*\n(  '[^']+': 'blueroom\d+',\n)*", '', st)
    inks = {name: ch for ch, name in re.findall(r"'([^']+)': '(\w+)'", st.split('export const PALETTE_INKS', 1)[1].split('};', 1)[0])}
    return pal, st, hexes, inks

def main():
    pieces = pieces_main(write=True)                                     # {id: (image, (left, top))}
    empty = Image.open(f'{ROOT}/inspo/room2-empty.png').convert('RGBA')
    images = {'_room': (empty, (0, 0)), **pieces}
    count = Counter(im.getpixel((x, y))[:3] for im, _ in images.values() for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[3])
    centres = sorted(count if len(count) <= K else kmeans(count, K), key=lambda c: lab(c)[0])   # dark to light (all of them, when there are few)
    pal, st, hexes, inks = palette_now()
    have = [(n, tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))) for n, h in hexes.items() if n in inks]
    names, new = [], []
    for c in centres:                                                    # an old colour where the palette has it, else a new one
        n, d = min(((n, sum((x - y) ** 2 for x, y in zip(lab(c), lab(rgb))) ** 0.5) for n, rgb in have), key=lambda t: t[1])
        h = '#%02x%02x%02x' % c
        if d <= DE_SAME or h in hexes.values(): names.append(n)
        else: new.append((f'blueroom{len(new) + 1}', h)); names.append(new[-1][0])
    letter_of = {**inks, **{n: LETTERS[i] for i, (n, _) in enumerate(new)}}
    cl = [lab(c) for c in centres]
    near = {}
    def letter(c):
        if c not in near:
            l = lab(c)
            near[c] = letter_of[names[min(range(len(cl)), key=lambda j: sum((x - y) ** 2 for x, y in zip(l, cl[j])))]]
        return near[c]
    rows = {i: [''.join(letter(im.getpixel((x, y))[:3]) if im.getpixel((x, y))[3] else '.' for x in range(im.width)) for y in range(im.height)] for i, (im, _) in images.items()}
    # ---- the palette and the letters ----
    if new:
        block = "  // blue room (the isometric blue room's own colours, from its picture: scripts/room2_art.py)\n" + ''.join(f"  {n}: '{h}',\n" for n, h in new)
        pal = pal.replace("} as const;", block + "} as const;", 1)
        pal = pal.replace("];\n\n// Colours used before the palette", "  ['Blue room', [" + ', '.join(f"'{n}'" for n, _ in new) + "]],\n];\n\n// Colours used before the palette", 1)
        st = st.replace("  'ϒ': 'room40',\n", "  'ϒ': 'room40',\n  // the isometric blue room's colours (scripts/room2_art.py)\n" + ''.join(f"  '{LETTERS[i]}': '{n}',\n" for i, (n, _) in enumerate(new)), 1)
    open(f'{ROOT}/src/shared/palette.ts', 'w').write(pal)
    open(f'{ROOT}/src/shared/stickers.ts', 'w').write(st)
    # ---- the art ----
    import json
    spec = {p['id']: p for p in json.load(open(f'{ROOT}/inspo/room2-pieces.json'))}
    out = ["// The blue room recreated from inspo/13, made by scripts/room2_art.py: do not edit by hand, change the pieces in Kitty Gallery",
           "// (Room furniture) or the scripts. One letter per pixel, palette colours (see PALETTE_INKS in ../shared/stickers.ts); '.' is empty.",
           "import type { RoomPieceArt } from './room-art.ts';",
           f"export const BLUE_W = {empty.width}, BLUE_H = {empty.height};",
           "export const BLUE_EMPTY: string[] = ["] + [f"  '{r}'," for r in rows['_room']] + ["];", "export const BLUE_PIECES: RoomPieceArt[] = ["]
    for i, (im, (left, top)) in pieces.items():
        out.append(f"  {{ id: '{i}', name: '{spec[i]['name']}', left: {left}, top: {top}, art: [")
        out += [f"    '{r}'," for r in rows[i]]
        out.append("  ] },")
    out.append("];")
    open(f'{ROOT}/src/isoroom/room2-art.ts', 'w').write('\n'.join(out) + '\n')
    for i, (im, (left, top)) in pieces.items(): print(f'  {i}: at {left},{top} size {im.width}x{im.height}')
    print(f'{len(count)} colours -> {len(centres)} ({len(new)} new, {len(centres) - len(new)} the palette had); {len(pieces)} pieces')

if __name__ == '__main__':
    main()
