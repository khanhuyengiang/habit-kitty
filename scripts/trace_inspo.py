#!/usr/bin/env python3
"""Turns the pictures in inspo/ into pixel art for Kitty Isometric Room.

    python3 scripts/trace_inspo.py inspo/furniture.json [--sheet out.png]

Each entry of the spec says which picture, which box of it (loose is fine: the biggest thing in the box is kept) and how wide the pixel
art should be. The picture's background (and the white sticker edge) is cut away, the rest is cut into cells, each cell takes the palette
colour most of its pixels are nearest to, and the result is written as rows of letters to src/isoroom/furniture-art.ts.
The colours are only ever the palette's (src/shared/palette.ts), so the art follows the pictures, not the other way round.
"""
import json, math, re, sys
from collections import Counter
from PIL import Image, ImageDraw

ROOT = __file__.rsplit('/scripts/', 1)[0]
pal_src = open(f'{ROOT}/src/shared/palette.ts').read()
body = pal_src[pal_src.index('export const PALETTE = {'):pal_src.index('} as const;')]
PALETTE = {n: h for n, h in re.findall(r"(\w+): '(#[0-9a-fA-F]{6})'", body)}
LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
NAMES = list(PALETTE)
INK = 42   # a colour darker than this (lightness) is the line round a thing

def lab(rgb):
    def f(c):
        c /= 255
        c = c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        return c
    r, g, b = map(f, rgb)
    x, y, z = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    g2 = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = g2(x), g2(y), g2(z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))
PLAB = {n: lab(tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))) for n, h in PALETTE.items()}
cache = {}
def nearest(rgb):
    q = (rgb[0] >> 2, rgb[1] >> 2, rgb[2] >> 2)
    if q not in cache:
        l = lab(rgb)
        cache[q] = min(NAMES, key=lambda n: sum((a - b) ** 2 for a, b in zip(l, PLAB[n])))
    return cache[q]

def cut(im, poly=None):
    """The thing in the picture `im`: its pixels as a dict, the background (white or cream, and the sticker's edge) cut away.
    `poly` (corners in `im`'s pixels) says where the thing is when its background is not plain."""
    w, h = im.size
    px = im.load()
    light = lambda p: min(p) >= 205 and max(p) - min(p) <= 40
    out = [[False] * w for _ in range(h)]
    stack = [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    if poly:
        m = Image.new('L', (w, h), 0)
        ImageDraw.Draw(m).polygon(poly, fill=255)
        mp = m.load()
        out = [[mp[x, y] == 0 for x in range(w)] for y in range(h)]
        stack = []
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h or out[y][x] or not light(px[x, y]): continue
        out[y][x] = True
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    fg = {(x, y) for y in range(h) for x in range(w) if not out[y][x]}
    # keep the biggest piece
    seen, best = set(), set()
    for s0 in fg:
        if s0 in seen: continue
        comp, st = set(), [s0]
        while st:
            p = st.pop()
            if p in comp or p not in fg: continue
            comp.add(p)
            x, y = p
            st += [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
        seen |= comp
        if len(comp) > len(best): best = comp
    xs, ys = [p[0] for p in best], [p[1] for p in best]
    x0, y0 = min(xs), min(ys)
    return {(x - x0, y - y0): px[x, y] for x, y in best}, max(xs) - x0 + 1, max(ys) - y0 + 1

# ---- straightening: the room's edges run one way (2 across for 1 down, either way) and straight up and down ----
def measure(im):
    """The directions of the picture's strong edges: (down-right, down-left, upright) in degrees, None where there are none."""
    w, h = im.size
    g = [[0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] for p in (im.getpixel((x, y)) for x in range(w))] for y in range(h)]
    hist = [0.0] * 180
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            gx = (g[y - 1][x + 1] + 2 * g[y][x + 1] + g[y + 1][x + 1]) - (g[y - 1][x - 1] + 2 * g[y][x - 1] + g[y + 1][x - 1])
            gy = (g[y + 1][x - 1] + 2 * g[y + 1][x] + g[y + 1][x + 1]) - (g[y - 1][x - 1] + 2 * g[y - 1][x] + g[y - 1][x + 1])
            m = math.hypot(gx, gy)
            if m < 60: continue
            hist[int((math.degrees(math.atan2(gy, gx)) + 90) % 180) % 180] += m
    def peak(lo, hi):
        best, tot = None, 0
        for a in range(lo, hi):
            wgt = sum(hist[(a + d) % 180] for d in range(-3, 4))
            if best is None or wgt > best[0]: best = (wgt, a)
        wgt, a = best
        ws = [(hist[(a + d) % 180], a + d) for d in range(-6, 7)]
        tw = sum(v for v, _ in ws)
        return (sum(v * ang for v, ang in ws) / tw if tw else None), wgt
    return peak(14, 46), peak(134, 166), peak(80, 100)

def straighten_map(im):
    """The linear map that turns the picture's edge directions into the room's, or None when it has too few edges to tell."""
    (t1, w1), (t2, w2), (tv, wv) = measure(im)
    top = max(w1, w2)
    if top < 400: return None
    if t1 is None or w1 < 0.2 * top: t1 = 180 - t2
    if t2 is None or w2 < 0.2 * top: t2 = 180 - t1
    if tv is None or wv < 0.2 * top: tv = 90
    u = lambda a: (math.cos(math.radians(a)), math.sin(math.radians(a)))
    (x1, y1), (x2, y2), (xv, yv) = u(t1), u(t2), u(tv)
    det = x1 * y2 - x2 * y1
    if abs(det) < 1e-3: return None
    a_, b_ = (xv * y2 - x2 * yv) / det, (x1 * yv - xv * y1) / det      # upright = a * down-right + b * down-left
    if a_ <= 0 or b_ <= 0: return None
    tt1, tt2 = 1.0, a_ / b_                                            # so that upright comes out straight up
    # A [u1 u2] = [tt1 (2, 1)  tt2 (-2, 1)]
    ti = ((y2 / det, -x2 / det), (-y1 / det, x1 / det))               # inverse of [[x1, x2], [y1, y2]]
    tg = ((2 * tt1, -2 * tt2), (tt1, tt2))
    A = tuple(tuple(sum(tg[r][k] * ti[k][c] for k in range(2)) for c in range(2)) for r in range(2))
    dt = abs(A[0][0] * A[1][1] - A[0][1] * A[1][0])
    k = 1 / math.sqrt(dt)
    return tuple(tuple(v * k for v in row) for row in A)

def warp(im, A):
    w, h = im.size
    pts = [(A[0][0] * x + A[0][1] * y, A[1][0] * x + A[1][1] * y) for x, y in ((0, 0), (w, 0), (0, h), (w, h))]
    ox, oy = min(p[0] for p in pts), min(p[1] for p in pts)
    W, H = math.ceil(max(p[0] for p in pts) - ox), math.ceil(max(p[1] for p in pts) - oy)
    d = A[0][0] * A[1][1] - A[0][1] * A[1][0]
    inv = ((A[1][1] / d, -A[0][1] / d), (-A[1][0] / d, A[0][0] / d))
    # output (x, y) -> input = inv * ((x, y) + (ox, oy))
    coef = (inv[0][0], inv[0][1], inv[0][0] * ox + inv[0][1] * oy, inv[1][0], inv[1][1], inv[1][0] * ox + inv[1][1] * oy)
    out = im.transform((W, H), Image.AFFINE, coef, Image.BICUBIC, fillcolor=(255, 255, 255))
    return out, lambda x, y: (A[0][0] * x + A[0][1] * y - ox, A[1][0] * x + A[1][1] * y - oy)

# ---- straight lines in the pixel art: every run of ink that is nearly 2:1 (or upright) becomes exactly that ----
FAMILIES = {'V': lambda x, y: x, 'D1': lambda x, y: x - 2 * y, 'D2': lambda x, y: x + 2 * y}
def ideal(fam, c, y):
    """The pixels of the ideal line c in row y: one for an upright line, two (the 2 of 2:1) for a slanting one."""
    return [c] if fam == 'V' else [2 * y + c, 2 * y + c + 1] if fam == 'D1' else [c - 2 * y - 1, c - 2 * y]
def snap(rows, need=6, spread=3):
    h, w = len(rows), len(rows[0])
    dark = lambda n: n is not None and PLAB[n][0] < INK
    out = [r[:] for r in rows]
    for fam, key in FAMILIES.items():
        ink = {(x, y) for y in range(h) for x in range(w) if dark(out[y][x])}
        ks = sorted({key(*p) for p in ink})
        clusters, cur = [], []
        for k in ks:                                   # lines that lie side by side are one line that wobbles
            if cur and k - cur[-1] > 1: clusters.append(cur); cur = []
            cur.append(k)
        if cur: clusters.append(cur)
        lines = []
        for cl in clusters:
            lo, hi = cl[0], cl[-1]
            by_row = {}
            for (x, y) in ink:
                if lo <= key(x, y) <= hi: by_row.setdefault(y, []).append((x, y))
            ys = sorted(by_row)
            runs, run = [], []
            for y in ys:                               # a run of rows, a gap of one row does not end it
                if run and y - run[-1] > 2: runs.append(run); run = []
                run.append(y)
            if run: runs.append(run)
            for run in runs:
                pts = [p for y in run for p in by_row[y]]
                if run[-1] - run[0] + 1 < need or len(run) < 0.6 * (run[-1] - run[0] + 1): continue
                mean = sum(key(*p) for p in pts) / len(pts)
                c = round(mean) if fam == 'V' else round(mean - 0.5)
                mid = c if fam == 'V' else c + 0.5
                if max(abs(key(*p) - mid) for p in pts) > spread: continue
                lines.append((len(run), c, run[0], run[-1], pts))
        lines.sort(key=lambda l: -l[0])
        for n, c, y0, y1, pts in lines:
            want = {(x, y) for y in range(y0, y1 + 1) for x in ideal(fam, c, y) if 0 <= x < w}
            colour = Counter(out[y][x] for x, y in pts).most_common(1)[0][0]
            for x, y in pts:
                if (x, y) in want: continue
                edge = any(not (0 <= y + dy < h and 0 <= x + dx < w) or rows[y + dy][x + dx] is None for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                around = Counter(out[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= y + dy < h and 0 <= x + dx < w
                                 and out[y + dy][x + dx] is not None and not dark(out[y + dy][x + dx]))
                out[y][x] = None if edge or not around else around.most_common(1)[0][0]   # a line on the edge that moves in leaves the edge behind it
            for x, y in want: out[y][x] = colour
    return out

# ---- the outline as a polygon whose sides are exactly the room's directions ----
def contour(rows):
    """The outer edge of the drawn pixels as a closed list of corners (clockwise, y down)."""
    h, w = len(rows), len(rows[0])
    on = lambda x, y: 0 <= x < w and 0 <= y < h and rows[y][x] is not None
    nxt = {}
    for y in range(h):
        for x in range(w):
            if not on(x, y): continue
            if not on(x, y - 1): nxt.setdefault((x, y), []).append((x + 1, y))
            if not on(x + 1, y): nxt.setdefault((x + 1, y), []).append((x + 1, y + 1))
            if not on(x, y + 1): nxt.setdefault((x + 1, y + 1), []).append((x, y + 1))
            if not on(x - 1, y): nxt.setdefault((x, y + 1), []).append((x, y))
    best = []
    seen = set()
    for start in list(nxt):
        if start in seen: continue
        loop, cur, prev = [start], start, None
        while True:
            outs = nxt.get(cur, [])
            if not outs: break
            if len(outs) > 1 and prev:                       # a pinch: turn right, to stay on the same piece
                dx, dy = cur[0] - prev[0], cur[1] - prev[1]
                outs = sorted(outs, key=lambda o: -((o[0] - cur[0]) * -dy + (o[1] - cur[1]) * dx))
            n = outs[0]
            nxt[cur] = [o for o in nxt[cur] if o != n]
            prev, cur = cur, n
            if cur == start: break
            loop.append(cur)
        seen |= set(loop)
        if len(loop) > len(best): best = loop
    return best

def rdp(pts, eps):
    if len(pts) < 3: return pts
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    dx, dy = x1 - x0, y1 - y0
    n = math.hypot(dx, dy) or 1
    dist = [abs(dy * (x - x0) - dx * (y - y0)) / n for x, y in pts]
    i = max(range(len(pts)), key=lambda k: dist[k])
    if dist[i] <= eps: return [pts[0], pts[-1]]
    return rdp(pts[:i + 1], eps)[:-1] + rdp(pts[i:], eps)

def kind_of(a, b):
    """V (upright), D1 (down-right, 2:1), D2 (down-left, 2:1) or None, for a side from corner a to corner b."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    if math.hypot(dx, dy) < 4: return None
    ang = math.degrees(math.atan2(dy, dx)) % 180
    for fam, centre, tol in (('V', 90, 11), ('D1', 26.57, 9), ('D2', 153.43, 9)):
        if abs(ang - centre) <= tol: return fam
    return None

def line_of(fam, a, b):
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    return (fam, round(mx) if fam == 'V' else round(mx - 2 * my) if fam == 'D1' else round(mx + 2 * my))

def cross(l1, l2):
    """Where two of those lines meet."""
    (f1, c1), (f2, c2) = l1, l2
    eq = {'V': (1, 0), 'D1': (1, -2), 'D2': (1, 2)}      # a x + b y = c
    (a1, b1), (a2, b2) = eq[f1], eq[f2]
    d = a1 * b2 - a2 * b1
    return None if d == 0 else ((c1 * b2 - c2 * b1) / d, (a1 * c2 - a2 * c1) / d)

def regularize(rows):
    """Every long straight side of the thing's outline made exactly 2:1 (or upright), the thing's pixels moved to fit."""
    h, w = len(rows), len(rows[0])
    loop = contour(rows)
    if len(loop) < 8: return rows
    far = max(range(len(loop)), key=lambda i: (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2)
    poly = rdp(loop[:far + 1], 1.4)[:-1] + rdp(loop[far:] + [loop[0]], 1.4)[:-1]
    while True:                                            # a side that kinks a little, or has a nick in it, is one side
        n = len(poly)
        kinds = [kind_of(poly[i], poly[(i + 1) % n]) for i in range(n)]
        lines = [line_of(k, poly[i], poly[(i + 1) % n]) if k else None for i, k in enumerate(kinds)]
        drop = None
        for i in range(n):
            a, b, c = lines[i - 1], lines[i], lines[(i + 1) % n]
            if a and b and a[0] == b[0] and abs(a[1] - b[1]) <= 2: drop = [i]; break                                  # two sides, one line: lose the corner between
            side = math.hypot(poly[(i + 1) % n][0] - poly[i][0], poly[(i + 1) % n][1] - poly[i][1])
            if not b and side < 5 and a and c and a[0] == c[0] and abs(a[1] - c[1]) <= 3: drop = [i, (i + 1) % n]; break   # a nick between two sides of one line
            nx = (i + 1) % n
            side2 = math.hypot(poly[(nx + 1) % n][0] - poly[nx][0], poly[(nx + 1) % n][1] - poly[nx][1])
            if not b and not c and side < 5 and side2 < 5: drop = [nx]; break                                          # little zigzags: one little side
            if not b and side < 7 and a and c and a[0] != c[0]:                                                        # a little side between two long ones: they meet
                q = cross(a, c)
                if q and math.hypot(q[0] - (poly[i][0] + poly[nx][0]) / 2, q[1] - (poly[i][1] + poly[nx][1]) / 2) < 6:
                    poly = [pt for j, pt in enumerate(poly) if j not in (i, nx)]
                    poly.insert(min(i, len(poly)), (round(q[0]), round(q[1])))
                    drop = []; break
        if drop is None or n - len(drop) < 4: break
        poly = [pt for j, pt in enumerate(poly) if j not in drop]
    pts = []
    for i in range(n):                                     # corner i joins side i-1 and side i
        a, b = lines[i - 1], lines[i]
        p = cross(a, b) if a and b and a[0] != b[0] else None
        if p and math.hypot(p[0] - poly[i][0], p[1] - poly[i][1]) < 6: pts.append(p)
        else: pts.append(poly[i])
    # the new shape: which pixels are inside (by their centres)
    img = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(img).polygon([(x * 4, y * 4) for x, y in pts], fill=255)
    inside = [[img.getpixel((x * 4 + 2, y * 4 + 2)) > 0 for x in range(w)] for y in range(h)]
    near = lambda x, y: [(xx, yy) for yy in range(max(0, y - 3), min(h, y + 4)) for xx in range(max(0, x - 3), min(w, x + 4)) if rows[yy][xx] is not None and PLAB[rows[yy][xx]][0] >= INK]
    out = [[None] * w for _ in range(h)]
    rim = lambda x, y: any(not (0 <= y + dy < h and 0 <= x + dx < w) or rows[y + dy][x + dx] is None for dx in range(-2, 3) for dy in range(-2, 3))   # within 2 pixels of the old edge
    for y in range(h):
        for x in range(w):
            if not inside[y][x]: continue
            n0 = rows[y][x]
            if n0 is not None and (PLAB[n0][0] >= INK or not rim(x, y)): out[y][x] = n0   # lines inside the thing stay
            else:                                          # the old line, or beyond the old edge: the nearest colour that is not a line
                c = sorted(near(x, y), key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)
                out[y][x] = rows[c[0][1]][c[0][0]] if c else n0
    ink = Counter(n for r in rows for n in r if n and PLAB[n][0] < INK)
    line = ink.most_common(1)[0][0] if ink else None
    if line:
        for y in range(h):
            for x in range(w):
                if inside[y][x] and any(not (0 <= y + dy < h and 0 <= x + dx < w) or not inside[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))): out[y][x] = line
    return out

# ---- the lines inside the thing: found in the picture itself, drawn again as exact lines ----
def find_lines(pix, k, ink_lum=90, reach=2, gap=6, longest=12, minpeak=14):
    """Straight dark lines of the (straightened) picture: (family, position, first row, last row) in the pixel art's own cells."""
    dark = [(x, y) for (x, y), (r, g, b) in pix.items() if 0.299 * r + 0.587 * g + 0.114 * b < ink_lum]
    found = []
    for fam, key in FAMILIES.items():
        count = Counter(key(x, y) for x, y in dark)
        near = lambda kk: sum(count.get(kk + d, 0) for d in range(-reach, reach + 1))
        left = set(count)
        while left:
            peak = max(left, key=near)
            if near(peak) < minpeak: break
            pts = sorted(((x, y) for x, y in dark if abs(key(x, y) - peak) <= reach), key=lambda p: p[1])
            left -= {kk for kk in left if abs(kk - peak) <= reach + 2}
            seg = []
            for p in pts + [None]:
                if p is not None and (not seg or p[1] - seg[-1][1] <= gap): seg.append(p); continue
                if len(seg) and seg[-1][1] - seg[0][1] >= longest:
                    mk = sum(key(*q) for q in seg) / len(seg)
                    found.append((fam, mk / k, seg[0][1] / k, seg[-1][1] / k))
                seg = [p] if p is not None else []
    return found

def draw_lines(rows, lines, ink_name):
    """Those lines as exact lines (two pixels across for one down, or upright), the old ink inside the thing wiped first."""
    h, w = len(rows), len(rows[0])
    out = [r[:] for r in rows]
    rim = lambda x, y: any(not (0 <= y + dy < h and 0 <= x + dx < w) or rows[y + dy][x + dx] is None for dx in range(-3, 4) for dy in range(-3, 4))
    for y in range(h):                                   # the old lines inside go: the colour next to them takes their place
        for x in range(w):
            n = rows[y][x]
            if n is None or PLAB[n][0] >= INK or rim(x, y): continue
            near = Counter(rows[yy][xx] for yy in range(max(0, y - 2), min(h, y + 3)) for xx in range(max(0, x - 2), min(w, x + 3)) if rows[yy][xx] and PLAB[rows[yy][xx]][0] >= INK)
            out[y][x] = near.most_common(1)[0][0] if near else n
    for fam, pos, y0, y1 in lines:
        for y in range(max(0, int(y0)), min(h, int(y1) + 1)):
            if fam == 'V': cells = [int(pos)]
            elif fam == 'D1': C = round(pos + 1); cells = [2 * y + C - 1, 2 * y + C]
            else: C = round(pos - 1); cells = [C - 2 * y - 1, C - 2 * y]
            for x in cells:
                if 0 <= x < w and rows[y][x] is not None and not rim(x, y): out[y][x] = ink_name
    return out

def native(im, box, p, ox, oy):
    """A picture that is already pixel art, enlarged: its own pixels, one cell each (the middle of each, so the JPEG's blur is not in them)."""
    i0, i1 = math.ceil((box[0] - ox) / p), math.floor((box[2] - ox) / p)
    j0, j1 = math.ceil((box[1] - oy) / p), math.floor((box[3] - oy) / p)
    out = Image.new('RGB', (i1 - i0, j1 - j0), (255, 255, 255))
    for j in range(j0, j1):
        for i in range(i0, i1):
            cx, cy = int(ox + (i + 0.5) * p), int(oy + (j + 0.5) * p)
            ps = [im.getpixel((x, y)) for x in range(cx - 1, cx + 2) for y in range(cy - 1, cy + 2) if 0 <= x < im.width and 0 <= y < im.height]
            ps.sort(key=lambda c: c[0] + c[1] + c[2])
            out.putpixel((i - i0, j - j0), ps[len(ps) // 2])
    return out

# ---- the edges between the colours inside the thing, too ----
def regions(rows, big=30):
    """Label the flat patches of colour (4-connected, one colour); returns {pixel: label} for the big ones, and the sizes."""
    h, w = len(rows), len(rows[0])
    lab, size = {}, {}
    for y in range(h):
        for x in range(w):
            n = rows[y][x]
            if n is None or PLAB[n][0] < INK or (x, y) in lab: continue
            st, comp = [(x, y)], []
            lab[(x, y)] = len(size)
            while st:
                px_, py_ = st.pop(); comp.append((px_, py_))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    q = (px_ + dx, py_ + dy)
                    if 0 <= q[0] < w and 0 <= q[1] < h and q not in lab and rows[q[1]][q[0]] == n: lab[q] = lab[(x, y)]; st.append(q)
            size[lab[(x, y)]] = len(comp)
    return {p: l for p, l in lab.items() if size[l] >= big}

def snap_regions(rows, need=4, spread=3):
    """Every long straight edge, whether it is a drawn line or only where one colour meets another, made exactly 2:1 (or upright)."""
    h, w = len(rows), len(rows[0])
    dark = lambda n: n is not None and PLAB[n][0] < INK
    out = [r[:] for r in rows]
    lab = regions(rows)
    ink = {(x, y) for y in range(h) for x in range(w) if dark(rows[y][x])}
    meet = set()                                             # where two big patches of colour touch: the pixels on both sides of the meeting
    for (x, y), l in lab.items():
        for dx, dy in ((1, 0), (0, 1)):
            q = (x + dx, y + dy)
            if q in lab and lab[q] != l: meet |= {(x, y), q}
    for fam, key in FAMILIES.items():
        for edge, drawn in ((ink, True), (meet, False)):
            ks = sorted({key(*p) for p in edge})
            clusters, cur = [], []
            for kk in ks:
                if cur and kk - cur[-1] > 1: clusters.append(cur); cur = []
                cur.append(kk)
            if cur: clusters.append(cur)
            lines = []
            for cl in clusters:
                lo, hi = cl[0], cl[-1]
                by_row = {}
                for (x, y) in edge:
                    if lo <= key(x, y) <= hi: by_row.setdefault(y, []).append((x, y))
                runs, run = [], []
                for y in sorted(by_row):
                    if run and y - run[-1] > 2: runs.append(run); run = []
                    run.append(y)
                if run: runs.append(run)
                for run in runs:
                    pts = [p for y in run for p in by_row[y]]
                    if run[-1] - run[0] + 1 < need or len(run) < 0.6 * (run[-1] - run[0] + 1): continue
                    mean = sum(key(*p) for p in pts) / len(pts)
                    c = round(mean) if fam == 'V' else round(mean - 0.5)
                    if max(abs(key(*p) - (c if fam == 'V' else c + 0.5)) for p in pts) > spread: continue
                    lines.append((len(run), c, run[0], run[-1], pts))
            lines.sort(key=lambda l: -l[0])
            for n, c, y0, y1, pts in lines:
                for y in range(y0, y1 + 1):
                    row = [x for x in range(w) if rows[y][x] is not None]
                    if not row: continue
                    side = lambda lo_, hi_: Counter(out[y][x] for x in row if lo_ <= key(x, y) <= hi_ and out[y][x] and not dark(out[y][x])).most_common(1)
                    left, right = side(c - 7, c - 3), side(c + (4 if fam != 'V' else 3), c + 8)
                    for x in row:
                        kk = key(x, y)
                        if not (c - 2 <= kk <= c + 3) or ((x, y) not in edge and not (c - 1 <= kk <= c + 2)): continue
                        on_line = (kk == c) if fam == 'V' else (c <= kk <= c + 1)
                        if drawn and on_line: out[y][x] = Counter(out[yy][xx] for xx, yy in pts).most_common(1)[0][0]
                        elif kk < c or (fam == 'V' and kk <= c) or (fam != 'V' and kk < c + (0 if drawn else 1)):
                            if left: out[y][x] = left[0][0]
                        elif right: out[y][x] = right[0][0]
    return out

def trace(im, box, tw, flip=False, colours=8, poly=None, fill=(), straight=True, regular=False, nat=None):
    im = im.convert('RGB').copy()
    for f in fill:
        ImageDraw.Draw(im).rectangle(f['box'], fill=im.getpixel(tuple(f['from'])))
    lines_with, hough = {}, bool(nat and nat.get('hough'))
    if nat:
        crop, straight = native(im, box, nat['p'], nat['ox'], nat['oy']), nat.get('straight', False)
        lines_with = dict(ink_lum=nat.get('ink', 80), reach=1, gap=2, longest=4, minpeak=5)
    else: crop = im.crop(box)
    pts = [(x - box[0], y - box[1]) for x, y in poly] if poly else None
    A = straighten_map(crop) if straight else None
    w0 = cut(crop, pts)[1] if A else 0
    if A:
        crop, to = warp(crop, A)
        if pts: pts = [to(x, y) for x, y in pts]
    pix, w, h = cut(crop, pts)
    if A: tw = max(8, round(tw * w / w0))   # straightening changes the width: keep the picture's pixel size, not its width
    k = w / tw
    th = max(1, round(h / k))
    cells = {}
    for (x, y), rgb in pix.items():
        cx, cy = min(tw - 1, int(x / k)), min(th - 1, int(y / k))
        cells.setdefault((cx, cy), []).append(nearest(rgb))
    rows = [[None] * tw for _ in range(th)]
    area = k * k
    for (cx, cy), names in cells.items():
        if len(names) < 0.45 * area: continue                  # mostly empty: not drawn
        # ink (the dark line) wins when there is a fair share of it, so thin outlines survive the shrinking
        c = Counter(names)
        dark = [n for n in c if PLAB[n][0] < INK]
        if dark and sum(c[n] for n in dark) >= 0.2 * len(names): pick = max(dark, key=lambda n: c[n])
        else: pick = c.most_common(1)[0][0]
        rows[cy][cx] = pick
    rows = outline(tidy(rows, colours))
    if regular:                                     # the lines inside from the picture's own straight lines, then the outline last, so nothing moves it
        ink = Counter(n for r in rows for n in r if n and PLAB[n][0] < INK)
        if hough: rows = draw_lines(rows, find_lines(pix, k, **lines_with), ink.most_common(1)[0][0] if ink else 'umberDark')
        else: rows = snap_regions(rows)
        rows = regularize(rows)
    else: rows = snap(rows, need=5)
    if flip: rows = [r[::-1] for r in rows]
    return rows

def outline(rows):
    """A line all the way round the thing: a pixel on its edge that is not ink yet becomes ink."""
    h, w = len(rows), len(rows[0])
    ink = Counter(n for r in rows for n in r if n and PLAB[n][0] < INK)
    if not ink: return rows
    line = ink.most_common(1)[0][0]
    out = [r[:] for r in rows]
    for y in range(h):
        for x in range(w):
            n = rows[y][x]
            if not n or PLAB[n][0] < INK: continue
            if any(not (0 <= y + dy < h and 0 <= x + dx < w) or rows[y + dy][x + dx] is None for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))): out[y][x] = line
    return out
def d2(a, b): return sum((x - y) ** 2 for x, y in zip(PLAB[a], PLAB[b]))
def tidy(rows, colours):
    """Fewer colours (the main ones of this piece), then stray pixels folded into what is round them."""
    h, w = len(rows), len(rows[0])
    count = Counter(n for r in rows for n in r if n)
    ink = [n for n in count if PLAB[n][0] < INK]
    keep = set(ink) | {n for n, _ in count.most_common(colours)}
    for y in range(h):
        for x in range(w):
            n = rows[y][x]
            if n and n not in keep: rows[y][x] = min(keep, key=lambda k: d2(n, k))
    for _ in range(2):
        nxt = [r[:] for r in rows]
        for y in range(h):
            for x in range(w):
                n = rows[y][x]
                if not n or n in ink: continue
                around = [rows[y + dy][x + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dx or dy) and 0 <= y + dy < h and 0 <= x + dx < w]
                same = sum(1 for a in around if a == n)
                if same <= 1:
                    c = Counter(a for a in around if a and a not in ink)
                    if c and c.most_common(1)[0][1] >= 3: nxt[y][x] = c.most_common(1)[0][0]
        rows = nxt
    return rows

def sheet(rows_by_id, path, scale=5):
    pad = 6
    W = sum(len(r[0]) * scale + pad for r in rows_by_id.values()) + pad
    H = max(len(r) for r in rows_by_id.values()) * scale + 2 * pad
    out = Image.new('RGB', (W, H), (255, 250, 253))
    px = out.load()
    x0 = pad
    for rows in rows_by_id.values():
        for y, row in enumerate(rows):
            for x, n in enumerate(row):
                if n:
                    c = tuple(int(PALETTE[n][i:i + 2], 16) for i in (1, 3, 5))
                    for dy in range(scale):
                        for dx in range(scale): px[x0 + x * scale + dx, pad + y * scale + dy] = c
        x0 += len(rows[0]) * scale + pad
    out.save(path)

if __name__ == '__main__':
    spec = json.load(open(sys.argv[1]))
    sheet_path = sys.argv[sys.argv.index('--sheet') + 1] if '--sheet' in sys.argv else None
    only = set(sys.argv[sys.argv.index('--only') + 1].split(',')) if '--only' in sys.argv else None
    images, traced = {}, {}
    for e in spec:
        if only and e['id'] not in only: continue
        f = f"{ROOT}/inspo/{e['img']}"
        images.setdefault(f, Image.open(f))
        traced[e['id']] = trace(images[f], e['box'], e['w'], e.get('flip', False), e.get('colours', 8), e.get('poly'), e.get('fill', ()), e.get('straight', True), e.get('regular', False), e.get('native'))
    if sheet_path: sheet(traced, sheet_path)
    if only and '--write' in sys.argv:      # --only: the other pieces stay as they are in the file now
        try: old = open(f'{ROOT}/src/isoroom/furniture-art.ts').read()
        except FileNotFoundError: old = ''
        names = dict(re.findall(r"^  (\w): '(\w+)',$", old.split('export interface')[0], re.M))
        kept = {}
        for m in re.finditer(r"^  (\w+): \{ w: \d+, h: \d+, rows: \[(.*?)\] \},$", old.split('FURNITURE_ART')[1] if 'FURNITURE_ART' in old else '', re.M | re.S):
            kept[m.group(1)] = [[names.get(c) for c in row] for row in re.findall(r"'([^']*)'", m.group(2))]
        order = [e['id'] for e in spec]
        traced = {i: traced.get(i) or kept[i] for i in order if i in traced or i in kept}
    used = sorted({n for rows in traced.values() for r in rows for n in r if n})
    letter = {n: LETTERS[i] for i, n in enumerate(used)}
    meta = {e['id']: e for e in spec}
    ts = ["// Furniture of Kitty Isometric Room, traced from the pictures in inspo/ by scripts/trace_inspo.py (spec: inspo/furniture.json).",
          "// Rows of letters, one per pixel; '.' is empty. The letters are palette colours (names from src/shared/palette.ts).",
          "export const LETTER_COLOURS: Record<string, string> = {"]
    ts += [f"  {l}: '{n}'," for n, l in letter.items()]
    ts += ["};", "export interface TracedArt { w: number; h: number; rows: string[] }", "export const FURNITURE_ART: Record<string, TracedArt> = {"]
    for i, rows in traced.items():
        rs = [''.join(letter[n] if n else '.' for n in r) for r in rows]
        ts.append(f"  {i}: {{ w: {len(rs[0])}, h: {len(rs)}, rows: [")
        ts += [f"    '{r}'," for r in rs]
        ts.append("  ] },")
    ts.append("};")
    if '--write' in sys.argv: open(f'{ROOT}/src/isoroom/furniture-art.ts', 'w').write('\n'.join(ts) + '\n')
    print('traced', ', '.join(f"{i} {len(r[0])}x{len(r)}" for i, r in traced.items()))
