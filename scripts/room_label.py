#!/usr/bin/env python3
"""Which furniture each pixel of the recreated room belongs to, the way a magic wand would do it.

The room is pixel art: flat patches of colour edged with a black line. The patches (faces) are found first; each piece of furniture in
inspo/room-pieces.json names points on some of its faces (seeds); the faces nobody named go to the piece they share the most edge with,
and the black line goes to the piece it edges (the front one, when it edges two). Writes the label map for room_pieces.py and a picture
of it to check (inspo/room-labels-x4.png).
"""
import json
from collections import Counter
from PIL import Image

ROOT = __file__.rsplit('/scripts/', 1)[0]
import os
ROOM = os.environ.get('ROOM', 'room')      # which room: 'room' (the living room) or 'room2' (the blue room); its files are inspo/<ROOM>-*
lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
dist = lambda a, b: sum(abs(x - y) for x, y in zip(a, b))
N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))

def outlined():
    """The blue room: each piece is drawn round by hand, in the room's own directions (inspo/room2-pieces.json, back to front: a piece nearer
    the front takes what its outline holds from those behind). What shows through inside an outline (the wall, the floor and its tiles,
    reached from the outline's edge without crossing anything else) is not the piece."""
    from PIL import ImageDraw
    room = Image.open(f'{ROOT}/inspo/{ROOM}-recreated.png').convert('RGBA')
    empty = Image.open(f'{ROOT}/inspo/{ROOM}-empty.png').convert('RGBA')
    W, H = room.size
    spec = json.load(open(f'{ROOT}/inspo/{ROOM}-pieces.json'))
    tiles = [(225, 217, 209), (252, 242, 238), (236, 228, 222), (194, 166, 162)]
    rug = [(252, 242, 238), (114, 137, 169), (147, 170, 200), (190, 205, 225), (236, 228, 222), (223, 232, 245), (200, 200, 211), (225, 217, 209)]
    def background(q, over_rug=None, no_tiles=False):
        c, e = room.getpixel(q), empty.getpixel(q)
        if not c[3]: return False
        if dist(c[:3], e[:3]) <= 35 or (not no_tiles and e[:3] == tiles[0] and min(dist(c[:3], t) for t in tiles) <= 25): return True
        return over_rug is not None and q[1] >= over_rug and lum(c[:3]) >= 58 and min(dist(c[:3], t) for t in rug) <= 30   # (the rug under a piece, below the row given: it is made again whole)
    lab = {}
    for p in spec:
        m = Image.new('L', (W, H), 0)
        for poly in p.get('polys') or [p['poly']]: ImageDraw.Draw(m).polygon([tuple(v) for v in poly], fill=255)   # (a piece may be several shapes: a chair's legs)
        inside = {(x, y) for y in range(H) for x in range(W) if m.getpixel((x, y)) and room.getpixel((x, y))[3]}
        edge = [q for q in inside if any((q[0] + dx, q[1] + dy) not in inside for dx, dy in N4)]
        ov, nt = p.get('over_rug'), p.get('no_tiles', False)   # (no_tiles: a white top that is the floor tiles' colour)
        gone, st = set(), ([] if p.get('tight') else [q for q in edge if background(q, ov, nt)])   # (drawn tight round it: all of it is the piece)
        while st:
            q = st.pop()
            if q in gone or q not in inside or not background(q, ov, nt): continue
            gone.add(q); st += [(q[0] + dx, q[1] + dy) for dx, dy in N4]
        dr = p.get('drop')                                            # (colours of what is behind it, within a box: the sofa round the table's back)
        if dr: gone |= {q for q in inside if q[0] >= dr['above'][0] and q[1] < dr['above'][1] + (q[0] - dr['above'][0]) * dr['above'][2] and min(dist(room.getpixel(q)[:3], c) for c in dr['colours']) <= 12}
        keep = inside - gone
        for _ in range(p.get('trim', 0)):                             # (a wall piece: the pale fringe outside its dark line goes)
            keep -= {q for q in keep if lum(room.getpixel(q)[:3]) >= 58 and any((q[0] + dx, q[1] + dy) not in keep for dx, dy in N4)}
        for q in keep: lab[q] = p.get('part_of', p['id'])   # (the chair goes with the table: one piece)
    return lab, room, (W, H)

def labels():
    if ROOM == 'room2': return outlined()
    room = Image.open(f'{ROOT}/inspo/{ROOM}-recreated.png').convert('RGBA')
    empty = Image.open(f'{ROOT}/inspo/{ROOM}-empty.png').convert('RGBA')
    W, H = room.size
    spec = json.load(open(f'{ROOT}/inspo/{ROOM}-pieces.json'))
    order = {p['id']: i for i, p in enumerate(spec)}                 # later is nearer
    on = lambda q: 0 <= q[0] < W and 0 <= q[1] < H and room.getpixel(q)[3] > 0
    top = {x: min((y for y in range(H) if on((x, y))), default=H) for x in range(W)}
    def furn(q):
        if not on(q) or q[1] - top[q[0]] <= 5 or any(not on((q[0] + dx, q[1] + dy)) for dx, dy in N4): return False
        return dist(room.getpixel(q)[:3], empty.getpixel(q)[:3]) > 40
    F = {(x, y) for y in range(H) for x in range(W) if furn((x, y))}
    col = {q: room.getpixel(q)[:3] for q in F}
    line = {q for q in F if lum(col[q]) < 58}
    # faces
    face, faces = {}, []
    for q0 in F - line:
        if q0 in face: continue
        fid, st, members = len(faces), [q0], []
        face[q0] = fid
        while st:
            q = st.pop(); members.append(q)
            for dx, dy in N4:
                r = (q[0] + dx, q[1] + dy)
                if r in F and r not in line and r not in face and dist(col[r], col[q]) <= 36: face[r] = fid; st.append(r)
        faces.append(members)
    owner = {}
    for p in spec:                                                   # seeds, back to front (a face named twice goes to the front piece)
        for s in p.get('seeds', []):
            s = tuple(s)
            if s in face: owner[face[s]] = p['id']
    # the blue room's floor tiles (faint stars, left out of its empty room) are floor, not furniture: an unnamed face in their colours that
    # touches the bare floor is nobody's
    # The blue room's walls and floor are patterned, and the pattern made again in its empty room is a pixel off here and there; its floor's
    # faint tiles are left out of the empty room altogether. So a face nobody named is the room's own (nobody's) when no black line edges it
    # (furniture is drawn with one; what is inside a piece comes back as a hole filled in), or when it is the colour the empty room has there.
    if ROOM == 'room2':
        ecol = {q: empty.getpixel(q)[:3] for q in F}
        for fid, members in enumerate(faces):
            if fid in owner: continue
            edged = any((q[0] + dx, q[1] + dy) in line for q in members for dx, dy in N4)
            like = sum(dist(col[q], ecol[q]) for q in members) / len(members) <= 30
            if not edged or like: owner[fid] = ''
    # a piece can also take every face of a kind of colour inside its box (a plant's leaves in front of the curtains)
    RULES = {'leaf': lambda c: c[1] > c[2] + 35 and c[0] > 110 and lum(c) > 95}
    for p in spec:
        g = p.get('grab')
        if not g: continue
        x0, y0, x1, y1 = g['box']
        for fid, members in enumerate(faces):
            if all(x0 <= q[0] <= x1 and y0 <= q[1] <= y1 for q in members):
                mean = tuple(sum(col[q][k] for q in members) / len(members) for k in range(3))
                if RULES[g['rule']](mean): owner[fid] = p['id']
    # faces nobody named: to the neighbour piece they touch most (across a line of up to 2 pixels), smallest faces first
    def touching(fid):
        c = Counter()
        for q in faces[fid]:
            for dx in range(-3, 4):
                for dy in range(-3, 4):
                    r = (q[0] + dx, q[1] + dy)
                    if r in face and face[r] != fid and owner.get(face[r]) and abs(dx) + abs(dy) <= 3: c[owner[face[r]]] += 1
        return c
    changed = True
    while changed:
        changed = False
        for fid in sorted(range(len(faces)), key=lambda f: len(faces[f])):
            if fid in owner: continue
            c = touching(fid)
            if c: owner[fid] = c.most_common(1)[0][0]; changed = True
    lab = {q: owner.get(face[q]) for q in face}
    # the line goes with the faces right beside it (the front piece, when it lies between two)
    for q in line:
        near = Counter(lab[r] for r in ((q[0] + dx, q[1] + dy) for dx, dy in N4) if lab.get(r))
        if near:
            best = max(near.values())
            lab[q] = max((i for i in near if near[i] == best), key=lambda i: order[i])
    for _ in range(2):                                                 # a thick line, from the line beside it
        for q in line:
            if lab.get(q): continue
            near = Counter(lab[r] for r in ((q[0] + dx, q[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)) if lab.get(r))
            if near: lab[q] = near.most_common(1)[0][0]
    # a leg: an upright run of line (3 or more) standing on something else belongs to what it hangs from
    for x in range(W):
        y = 0
        while y < H:
            if (x, y) not in line: y += 1; continue
            y0 = y
            while (x, y) in line: y += 1
            if y - y0 >= 3:
                above = (x, y0 - 1)
                for dy in range(1, 3):                                 # what is just above the run (or beside its top)
                    cands = [lab.get((x + dx, y0 - dy)) for dx in (0, -1, 1)]
                    hang = next((c for c in cands if c), None)
                    if hang: break
                if hang and hang != 'rug':
                    for yy in range(y0, y): lab[(x, yy)] = hang
    # places drawn round by hand, in the room's own directions: whatever is there is this piece. A place is a polygon (its sides along
    # the 2:1 lines and the uprights), or a band along a wall: x - 2y (the right-hand wall) or x + 2y (the left one) between two values,
    # and x between two values.
    from PIL import ImageDraw
    for p in spec:
        for f in p.get('force', []):
            if 'poly' in f:
                m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon([tuple(v) for v in f['poly']], fill=255)
                inside = lambda q, m=m: m.getpixel(q) > 0
            else:
                key = (lambda q: q[0] - 2 * q[1]) if 'u' in f else (lambda q: q[0] + 2 * q[1])
                lo, hi = f.get('u') or f.get('v')
                inside = lambda q, key=key, lo=lo, hi=hi, f=f: lo <= key(q) <= hi and f['x'][0] <= q[0] <= f['x'][1]
            for q in list(lab):
                if lab[q] and inside(q): lab[q] = p['id']
    return lab, room, (W, H)

PALETTE_VIEW = [(230, 25, 75), (60, 180, 75), (255, 225, 25), (0, 130, 200), (245, 130, 48), (145, 30, 180), (70, 240, 240), (240, 50, 230),
                (210, 245, 60), (250, 190, 212), (0, 128, 128), (220, 190, 255), (170, 110, 40), (255, 250, 200), (128, 0, 0), (170, 255, 195),
                (128, 128, 0), (255, 215, 180), (0, 0, 128), (128, 128, 128), (255, 255, 255), (0, 0, 0), (100, 60, 200), (200, 100, 60)]

if __name__ == '__main__':
    lab, room, (W, H) = labels()
    ids = sorted({v for v in lab.values() if v})
    view = Image.new('RGB', (W, H), (40, 40, 40))
    for (x, y), i in lab.items():
        view.putpixel((x, y), PALETTE_VIEW[ids.index(i) % len(PALETTE_VIEW)] if i else (90, 90, 90))
    blend = Image.blend(room.convert('RGB'), view, 0.6).resize((W * 4, H * 4), Image.NEAREST)
    from PIL import ImageDraw
    out = Image.new('RGB', (W * 4 + 170, H * 4), (30, 30, 30)); out.paste(blend, (0, 0))
    d = ImageDraw.Draw(out)
    for k, i in enumerate(ids):
        d.rectangle([W * 4 + 8, 8 + k * 22, W * 4 + 26, 26 + k * 22], fill=PALETTE_VIEW[k % len(PALETTE_VIEW)])
        d.text((W * 4 + 32, 12 + k * 22), i, fill=(255, 255, 255))
    out.save(f'{ROOT}/inspo/{ROOM}-labels-x4.png')
    json.dump({f'{x},{y}': i for (x, y), i in lab.items() if i}, open(f'{ROOT}/inspo/{ROOM}-labels.json', 'w'))
    print(len(ids), 'pieces;', sum(1 for v in lab.values() if not v), 'pixels with no piece')
