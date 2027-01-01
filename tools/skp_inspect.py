#!/usr/bin/env python3
"""skp_inspect.py - read-only inspector for SketchUp .skp files saved by SketchUp for Web (format 27.x).

Such a file is a ZIP container; model.dat inside is a nested tag-length-value tree (tag u16, length u32, payload).
Geometry (vertices, edges, faces with holes) is read straight from it - SketchUp itself is not needed.
Tested on the four hospital models of this project. Input files are only read, never modified.

Usage:  python3 skp_inspect.py A.skp [B.skp ...] [--json out.json] [--render outdir] [--section Z_INCHES]
Needs:  numpy, scipy, Pillow.
Units:  SketchUp stores lengths in inches; every "_m" value is inches * 0.0254.
"""
import argparse, collections, hashlib, json, math, os, re, struct, sys, zipfile
import numpy as np
from scipy.spatial import ConvexHull
from PIL import Image, ImageDraw

INCH = 0.0254

# ---------- tag-length-value tree ----------
def _seq(b, s, e):
    out, p = [], s
    while p < e:
        if e - p < 6: return None
        tag, ln = struct.unpack_from('<HI', b, p); q = p + 6 + ln
        if q > e: return None
        out.append((tag, p + 6, ln)); p = q
    return out

def build(b, s, e):
    seq = _seq(b, s, e)
    return None if seq is None else [(t, o, l, build(b, o, o + l) if l >= 6 else None) for t, o, l in seq]

def kids(n): return n[3] or []
def sub(n, tag): return [c for c in kids(n) if c[0] == tag]
def leaf(b, n): return b[n[1]:n[1] + n[2]]
def uint(b, n): return int.from_bytes(leaf(b, n), 'little')

def _id(b, n):
    for c in kids(n):
        if c[0] == 0x5dc:
            for d in sub(c, 0x5de): return uint(b, d)
        if c[0] == 0x7d0:
            for d in sub(c, 0x5dc):
                for e in sub(d, 0x5de): return uint(b, e)

def read_context(b, ctx):
    """Vertices {id: (x,y,z)}, edges {id: (v1,v2)}, faces [{plane, loops=[[(edge_id, flag)]]}] of one entity context."""
    V, E, F = {}, {}, []
    for blk in sub(ctx, 0x1389):
        for v in sub(blk, 0x9c4):
            pos = [struct.unpack('<3d', leaf(b, c)) for c in sub(v, 0x9c5) if c[2] == 24]
            V[_id(b, v)] = pos[0]
    for blk in sub(ctx, 0x138a):
        for e in sub(blk, 0xbb8):
            E[_id(b, e)] = (uint(b, sub(e, 0xbb9)[0]), uint(b, sub(e, 0xbba)[0]))
    for blk in sub(ctx, 0x138b):
        for f in sub(blk, 0xdac):
            plane = [struct.unpack('<4d', leaf(b, c)) for c in sub(f, 0xdad) if c[2] == 32][0]
            loops = []
            for c in sub(f, 0xdae):
                for lp in sub(c, 0x1194):
                    uses = []
                    for w in kids(lp):
                        for x in sub(w, 0xfa0):
                            fl = sub(x, 0xfa2)
                            uses.append((uint(b, sub(x, 0xfa1)[0]), leaf(b, fl[0])[0] if fl else 0))
                    loops.append(uses)
            F.append({'plane': plane, 'loops': loops})
    return V, E, F

def face_polys(f, E, V):
    return [[V[E[e][0] if fl == 0 else E[e][1]] for e, fl in lp] for lp in f['loops']]

def min_area_rect(xy):
    hp = xy[ConvexHull(xy).vertices]; best = None
    for i in range(len(hp)):
        d = hp[(i + 1) % len(hp)] - hp[i]; a = math.atan2(d[1], d[0]); c, s = math.cos(-a), math.sin(-a)
        q = hp @ np.array([[c, -s], [s, c]]).T; w, h = np.ptp(q[:, 0]), np.ptp(q[:, 1])
        if best is None or w * h < best[0]: best = (w * h, max(w, h), min(w, h), math.degrees(a) % 180)
    return best[1], best[2], best[3]

# ---------- analysis ----------
def inspect(path):
    raw = open(path, 'rb').read(); z = zipfile.ZipFile(path)
    meta = z.read('meta/meta.dat'); mt = build(meta, 0, len(meta))[0]
    dec = lambda b_, c: leaf(b_, c).decode('utf-8', 'replace')
    b = z.read('model.dat'); root = build(b, 0, len(b))[0]; top = {n[0]: n for n in kids(root)}
    ctx = sub(top[0x1f6], 0x1388)[0]                      # entities of the model root
    V, E, F = read_context(b, ctx)
    P = np.array(list(V.values())); mn, mx = P.min(0), P.max(0)
    L, W, ang = min_area_rect(P[:, :2])
    zc = collections.Counter(np.round(P[:, 2], 1).tolist())
    used = {e for f in F for lp in f['loops'] for e, _ in lp}
    loose = sorted((float(np.linalg.norm(np.array(V[E[e][0]]) - np.array(V[E[e][1]]))) * INCH for e in E if e not in used), reverse=True)
    cls = collections.Counter(); tris = holes = 0
    for f in F:
        c = f['plane'][2]; cls['horizontal' if abs(c) > .99 else 'vertical' if abs(c) < .01 else 'sloped'] += 1
        n = sum(len(l) for l in f['loops']); h = len(f['loops']) - 1; holes += h; tris += n + 2 * h - 2
    tags, defs = [], []
    def walk(nodes, path):
        for t, o, l, k in nodes:
            if t == 0x3c8d and k is None and path and path[-1] == 0x3c8c: tags.append(b[o:o + l].decode('utf-8', 'replace'))
            if t == 0x157c: defs.append(next((dec(b, c) for c in sub((t, o, l, k), 0x157e)), None) or '?'); 
            if k: walk(k, path + [t])
    walk(kids(top[0x1f8]), []); walk(kids(top[0x1f9]), [])
    def_bytes = top[0x1f9][2]
    inst = sum(len(sub(c, 0x1964)) for c in sub(ctx, 0x138c))
    tex = [{'file': n, 'bytes': z.getinfo(n).file_size} for n in z.namelist()
           if n.startswith('materials/') and n.lower().endswith(('.jpg', '.jpeg', '.png')) and not n.endswith('/thumbnail.jpg')]
    r = lambda a: [round(float(x), 3) for x in a]
    return {
        'file': os.path.basename(path), 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
        'skp_format': next((dec(meta, c) for c in kids(mt) if c[0] == 0x75), None),
        'display_units': next((dec(meta, c) for c in kids(mt) if c[0] == 0x6d), None),
        'counts': {'vertices': len(V), 'edges': len(E), 'faces': len(F), 'faces_by_orientation': dict(cls), 'holes': holes,
                   'est_triangles': tris, 'loose_edges': len(loose), 'loose_edges_longest_m': [round(x, 2) for x in loose[:4]]},
        'bbox_raw_inches': {'min': r(mn), 'max': r(mx), 'size': r(mx - mn)},
        'size_m_if_inches': r((mx - mn) * INCH),
        'footprint_min_rect': {'long_m': round(L * INCH, 2), 'short_m': round(W * INCH, 2), 'ratio': round(L / W, 2), 'angle_deg': round(ang, 1)},
        'height_m': round(float(mx[2] - mn[2]) * INCH, 2),
        'frequent_vertex_z_inches': {str(k): v for k, v in sorted(zc.most_common(12))},
        'tags': tags, 'leftover_definitions': defs, 'leftover_definition_bytes': def_bytes, 'model_dat_bytes': len(b),
        'definition_instances_in_model': inst, 'textures': tex,
    }, (V, E, F)

# ---------- pictures ----------
def _basis(f, up):
    f = np.array(f, float); f /= np.linalg.norm(f); r = np.cross(f, up); r /= np.linalg.norm(r); return f, r, np.cross(r, f)

def _panel(faces, size, fdir, up, title):
    W, H = size; img = Image.new('RGB', size, (246, 242, 233)); d = ImageDraw.Draw(img); f, r, u = _basis(fdir, up)
    allp = np.vstack([np.array(fa['p'][0]) for fa in faces]); sx, sy = allp @ r, allp @ u
    sc = min((W - 80) / np.ptp(sx), (H - 100) / np.ptp(sy)); ox = (W - sc * np.ptp(sx)) / 2 - sc * sx.min(); oy = H - 40 + sc * sy.min() - ((H - 100) - sc * np.ptp(sy)) / 2
    pr = lambda p: (ox + sc * float(np.dot(p, r)), oy - sc * float(np.dot(p, u)))
    light = np.array([.35, -.55, .75]); light /= np.linalg.norm(light)
    for fa in sorted(faces, key=lambda q: -np.mean([np.dot(p, f) for p in q['p'][0]])):
        n = fa['n']; sh = .4 + .6 * abs(float(n @ light))
        base = (205, 200, 190) if abs(n[2]) > .99 else (222, 206, 172) if abs(n[2]) < .01 else (176, 104, 84)
        if len(fa['p'][0]) >= 3: d.polygon([pr(p) for p in fa['p'][0]], fill=tuple(int(c * sh) for c in base), outline=(70, 60, 50))
        for h in fa['p'][1:]:
            if len(h) >= 3: d.polygon([pr(p) for p in h], fill=(70, 78, 88), outline=(40, 40, 40))
    d.text((10, 8), title, fill=(40, 40, 40)); return img

def render(name, geom, outdir):
    V, E, F = geom; faces = []
    for f in F:
        a, bb, c, _ = f['plane']; n = np.array([a, bb, c]); faces.append({'p': face_polys(f, E, V), 'n': n / (np.linalg.norm(n) + 1e-12)})
    W, H = 800, 600; s = math.radians(35)
    views = [((math.sin(s) * .8, math.cos(s) * .8, -.55), (0, 0, 1), 'isometric'), ((0, 0, -1), (0, 1, 0), 'plan (top view)'),
             ((0, 1, 0), (0, 0, 1), 'front (XZ)'), ((-1, 0, 0), (0, 0, 1), 'side (YZ)')]
    sheet = Image.new('RGB', (2 * W, 2 * H))
    for i, (fd, up, t) in enumerate(views): sheet.paste(_panel(faces, (W, H), fd, up, f'{name}: {t}'), ((i % 2) * W, (i // 2) * H))
    p = os.path.join(outdir, f'{name}_views.png'); sheet.save(p); return p

def section(name, geom, z, outdir):
    """Plan of vertical faces cut by the plane z (inches): shows walls/partitions at that level."""
    V, E, F = geom; segs = []
    for f in F:
        a, bb, c, _ = f['plane']
        if abs(c) > .2: continue
        poly = np.array(face_polys(f, E, V)[0]); s = poly[:, 2] - z; pts = []
        for i in range(len(poly)):
            j = (i + 1) % len(poly)
            if s[i] * s[j] < 0: pts.append(poly[i] + s[i] / (s[i] - s[j]) * (poly[j] - poly[i]))
        if len(pts) >= 2:
            pts = np.array(pts); pts = pts[np.argsort(pts[:, 0] * -bb + pts[:, 1] * a)]
            segs += [(pts[k][:2], pts[k + 1][:2]) for k in range(0, len(pts) - 1, 2)]
    a = np.array([p for s_ in segs for p in s_]); mn, mx = a.min(0), a.max(0); W, H = 800, 700
    sc = min((W - 80) / np.ptp(a[:, 0]), (H - 100) / np.ptp(a[:, 1])); img = Image.new('RGB', (W, H), (246, 242, 233)); d = ImageDraw.Draw(img)
    for p, q in segs: d.line([(40 + sc * (p[0] - mn[0]), 60 + sc * (mx[1] - p[1])), (40 + sc * (q[0] - mn[0]), 60 + sc * (mx[1] - q[1]))], fill=(40, 40, 40), width=2)
    d.text((10, 10), f'{name}: wall plan at z={z} in ({z * INCH:.2f} m)', fill=(30, 30, 30))
    p = os.path.join(outdir, f'{name}_section_z{int(z)}.png'); img.save(p); return p

if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('files', nargs='+'); ap.add_argument('--json'); ap.add_argument('--render'); ap.add_argument('--section', type=float)
    a = ap.parse_args(); res = {}
    for p in a.files:
        name = (re.search(r'\d{3,}', os.path.basename(p)) or re.search(r'.+', os.path.basename(p))).group(0)
        info, geom = inspect(p); res[name] = info
        print(f"{name}: {info['counts']['vertices']} verts / {info['counts']['faces']} faces / ~{info['counts']['est_triangles']} triangles; "
              f"{info['size_m_if_inches'][0]:.1f} x {info['size_m_if_inches'][1]:.1f} x {info['size_m_if_inches'][2]:.1f} m (if inches)")
        if a.render: os.makedirs(a.render, exist_ok=True); print('  ', render(name, geom, a.render))
        if a.section is not None: os.makedirs(a.render or '.', exist_ok=True); print('  ', section(name, geom, a.section, a.render or '.'))
    if a.json: json.dump(res, open(a.json, 'w'), ensure_ascii=False, indent=2)
