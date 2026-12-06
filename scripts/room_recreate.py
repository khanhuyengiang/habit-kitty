#!/usr/bin/env python3
"""Recreates the pixel-art room in inspo/ pixel for pixel: inspo/room-recreated.png (and a 4x copy).

The room picture is pixel art enlarged by a little under 3, so each of its pixels is read back from the middle of its cell. Where the
pixels are (and which are the black line) is read from the sharper, colour-enhanced copy; the colours from the original. Then it is
tidied: the floor is one colour with no specks, and nothing is left outside the room's black outline.
"""
from PIL import Image

ROOT = __file__.rsplit('/scripts/', 1)[0]
SHARP, ORIG = f'{ROOT}/inspo/12-10874181.jpg', f'{ROOT}/inspo/11-53a09725.jpg'
P, OX, OY = 11.04, 10.83 - 11.04, 3.42        # the sharp copy's pixel grid (the original is the same, 4 times smaller)
FLOOR_SEED = (140, 197)                       # a pixel of open floor

def cells(im, p, ox, oy, nw, nh, pick):
    return [[pick(im, ox + (i + 0.5) * p, oy + (j + 0.5) * p) for i in range(nw)] for j in range(nh)]

def median5(im, cx, cy):
    ps = [im.getpixel((x, y)) for x in range(int(cx) - 2, int(cx) + 3) for y in range(int(cy) - 2, int(cy) + 3) if 0 <= x < im.width and 0 <= y < im.height]
    ps.sort(key=sum)
    return ps[len(ps) // 2]

dist = lambda a, b: sum(abs(x - y) for x, y in zip(a, b))

def main():
    sharp, orig = Image.open(SHARP).convert('RGB'), Image.open(ORIG).convert('RGB')
    nw, nh = int((sharp.width - OX) // P), int((sharp.height - OY) // P)
    s = cells(sharp, P, OX, OY, nw, nh, median5)
    dark = [[sum(c) < 150 for c in row] for row in s]
    def og(im, cx, cy):
        near = [im.getpixel((x, y)) for x in (int(cx - 0.5), int(cx + 0.5)) for y in (int(cy - 0.5), int(cy + 0.5)) if 0 <= x < im.width and 0 <= y < im.height]
        return near
    o = cells(orig, P / 4, OX / 4, OY / 4, nw, nh, og)
    px = [[min(o[j][i], key=sum) if dark[j][i] else o[j][i][0] for i in range(nw)] for j in range(nh)]

    # outside the room: everything the border reaches without crossing the black line
    outside, st = set(), [(x, y) for x in range(nw) for y in (0, nh - 1)] + [(x, y) for y in range(nh) for x in (0, nw - 1)]
    while st:
        x, y = st.pop()
        if (x, y) in outside or not (0 <= x < nw and 0 <= y < nh) or dark[y][x]: continue
        outside.add((x, y)); st += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]

    # the floor: one colour, reached from open floor through colours close to it; specks in it become floor too
    seed = px[FLOOR_SEED[1]][FLOOR_SEED[0]]
    floor, st = set(), [FLOOR_SEED]
    while st:
        x, y = st.pop()
        if (x, y) in floor or not (0 <= x < nw and 0 <= y < nh) or (x, y) in outside or dark[y][x] or dist(px[y][x], seed) > 45: continue
        floor.add((x, y)); st += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    colour = max(set(px[y][x] for x, y in floor), key=lambda c: sum(1 for x, y in floor if dist(px[y][x], c) < 12))
    seen = set(floor) | outside
    for y in range(nh):                       # a small patch (up to 6 pixels) with only floor round it is a speck
        for x in range(nw):
            if (x, y) in seen: continue
            comp, st, edge = [], [(x, y)], set()
            while st:
                q = st.pop()
                if q in comp: continue
                if not (0 <= q[0] < nw and 0 <= q[1] < nh) or q in outside: edge.add('out'); continue
                if q in floor: continue
                comp.append(q)
                if len(comp) > 6: break
                st += [(q[0] + 1, q[1]), (q[0] - 1, q[1]), (q[0], q[1] + 1), (q[0], q[1] - 1)]
            seen |= set(comp)
            if len(comp) <= 6 and 'out' not in edge and not st: floor |= set(comp)

    out = Image.new('RGBA', (nw, nh), (0, 0, 0, 0))
    for y in range(nh):
        for x in range(nw):
            if (x, y) in outside: continue
            out.putpixel((x, y), (colour if (x, y) in floor else px[y][x]) + (255,))
    out.save(f'{ROOT}/inspo/room-recreated.png')
    out.resize((nw * 4, nh * 4), Image.NEAREST).save(f'{ROOT}/inspo/room-recreated-x4.png')
    print(f'{nw}x{nh}, floor {len(floor)} pixels in {colour}, outside {len(outside)}')

if __name__ == '__main__':
    main()
