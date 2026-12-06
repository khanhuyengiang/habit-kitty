#!/usr/bin/env python3
"""The blue room (inspo/13) as pixel art at the Isometric Room's scale: inspo/room2-recreated.png (and a 4x copy).

The picture is a smooth drawing, not pixel art. It is shrunk so that its floor is the living room's floor (14 x 14 tiles of 32 x 16
pixels, 2:1), each pixel the average of what it covers; the colours are brought down to a few dozen (k-means), and the dark line that
edges everything is thinned to a single pixel (what the thinning takes off becomes the colour beside it). The background is cut away.
"""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from collections import Counter
from PIL import Image
from room_art import kmeans
from trace_inspo import lab

ROOT = __file__.rsplit('/scripts/', 1)[0]
SRC = f'{ROOT}/inspo/13-0c2d27c5.jpg'
# the floor's left and right corners (inside the frame) in the picture, and where they go: the living room's floor is 440 pixels across
FLOOR_L, FLOOR_R = (60, 512), (674, 512)
SCALE = 440 / (FLOOR_R[0] - FLOOR_L[0])
K = 44
INK = 70          # darker than this is the line

def thin(mask, w, h):
    """Zhang-Suen thinning of a set of pixels to lines one pixel wide."""
    m = set(mask)
    nb = lambda x, y: [(x, y - 1), (x + 1, y - 1), (x + 1, y), (x + 1, y + 1), (x, y + 1), (x - 1, y + 1), (x - 1, y), (x - 1, y - 1)]
    changed = True
    while changed:
        changed = False
        for step in (0, 1):
            gone = []
            for (x, y) in m:
                p = [q in m for q in nb(x, y)]
                b = sum(p)
                if b < 2 or b > 6: continue
                a = sum(1 for i in range(8) if not p[i] and p[(i + 1) % 8])
                if a != 1: continue
                if step == 0 and (p[0] and p[2] and p[4] or p[2] and p[4] and p[6]): continue
                if step == 1 and (p[0] and p[2] and p[6] or p[0] and p[4] and p[6]): continue
                gone.append((x, y))
            if gone: changed = True; m -= set(gone)
    return m

def main():
    im = Image.open(SRC).convert('RGB')
    W, H = round(im.width * SCALE), round(im.height * SCALE)
    small = im.resize((W, H), Image.BOX)
    px = small.load()
    bg = px[2, 2]
    # the background: what the edge reaches through colours close to its own (light blue, with paler chairs drawn on it)
    out, st = set(), [(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)]
    while st:
        x, y = st.pop()
        if (x, y) in out or not (0 <= x < W and 0 <= y < H): continue
        c = px[x, y]
        if sum(abs(a - b) for a, b in zip(c, bg)) > 60: continue
        out.add((x, y)); st += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    keep = {(x, y) for y in range(H) for x in range(W) if (x, y) not in out}
    seen, best = set(), set()                # the room is the biggest piece left: specks of the background's pattern go
    for s0 in keep:
        if s0 in seen: continue
        comp, st2 = set(), [s0]
        while st2:
            q0 = st2.pop()
            if q0 in comp or q0 not in keep: continue
            comp.add(q0); st2 += [(q0[0] + 1, q0[1]), (q0[0] - 1, q0[1]), (q0[0], q0[1] + 1), (q0[0], q0[1] - 1)]
        seen |= comp
        if len(comp) > len(best): best = comp
    keep = sorted(best)
    count = Counter(px[q] for q in keep)
    centres = kmeans(count, K)
    cl = [lab(c) for c in centres]
    near = {}
    def q(c):
        if c not in near: near[c] = centres[min(range(len(cl)), key=lambda j: sum((a - b) ** 2 for a, b in zip(lab(c), cl[j])))]
        return near[c]
    col = {p: q(px[p]) for p in keep}
    lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
    ink = {p for p, c in col.items() if lum(c) < INK}
    line = thin(ink, W, H)
    for p in ink - line:                     # the thinned-off line takes the colour beside it
        x, y = p
        around = Counter(col[r] for r in ((x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)) if r in col and r not in ink)
        col[p] = around.most_common(1)[0][0] if around else col[p]
    lc = Counter(col[p] for p in line).most_common(1)[0][0]
    res = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for p, c in col.items(): res.putpixel(p, (lc if p in line else c) + (255,))
    res.save(f'{ROOT}/inspo/room2-recreated.png')
    res.resize((W * 2, H * 2), Image.NEAREST).save(f'{ROOT}/inspo/room2-recreated-x2.png')
    print(W, H, len(centres), 'colours', len(line), 'line pixels')

if __name__ == '__main__':
    main()
