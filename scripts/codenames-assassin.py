"""Models, lights and renders the Codenames assassin in Blender (pip install bpy pillow).

    python3 scripts/codenames-assassin.py OUT walk:0-23 aim2:0-12 [--size 720] [--samples 36]
    python3 scripts/codenames-assassin.py OUT --pack

The first renders frames into the folder OUT (all of them: walk:0-23 and
aim0:0-12 to aim4:0-12, about eight minutes). The second packs them into the
sheets the game plays and prints MUZZLES for games/codenames/static/assassin.js.

Everything is built here from formulas: no outside models. He faces +x, the
board is the wall behind him (+y) and the camera stands in the room (-y).
"""
import math, sys, os
import numpy as np
import bpy

WALK = 24           # frames in one two-step cycle
STRIDE = .62        # metres a foot travels while planted
RAISE = 10          # frames from mid-step to taking aim
PITCHES = [0, 8, 16, 24, 32]   # degrees down to the card

pi, tau = math.pi, math.tau
V = lambda *a: np.array(a, float)
clamp = lambda n, a=0., b=1.: max(a, min(b, n))
mix = lambda a, b, p: a + (b - a) * p
smooth = lambda p: (lambda q: q * q * (3 - 2 * q))(clamp(p))
def rot(axis, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return {'x': np.array([[1,0,0],[0,c,-s],[0,s,c]]), 'y': np.array([[c,0,s],[0,1,0],[-s,0,c]]), 'z': np.array([[c,-s,0],[s,c,0],[0,0,1]])}[axis]
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)

# ── Materials ────────────────────────────────────────────────
def material(name, color, rough=.7, metal=0, sheen=0, bump=0, scale=60, weave=False, coat=0, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if sheen: b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .45; b.inputs['Sheen Tint'].default_value = (.75, .8, 1, 1)
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .2
    if emit: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit
    if bump:
        uv = n.new('ShaderNodeUVMap'); big = n.new('ShaderNodeTexNoise'); fine = n.new('ShaderNodeTexNoise'); add = n.new('ShaderNodeMath'); bp = n.new('ShaderNodeBump')
        big.inputs['Scale'].default_value = 7; big.inputs['Detail'].default_value = 4; big.inputs['Distortion'].default_value = .6
        fine.inputs['Scale'].default_value = scale; fine.inputs['Detail'].default_value = 3
        add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = .22
        l.new(uv.outputs[0], big.inputs['Vector']); l.new(uv.outputs[0], fine.inputs['Vector'])
        l.new(fine.outputs[0], add.inputs[0]); l.new(big.outputs[0], add.inputs[2]); l.new(add.outputs[0], bp.inputs['Height'])
        bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .03; l.new(bp.outputs[0], b.inputs['Normal'])
    return m

# ── Mesh helpers ─────────────────────────────────────────────
made = []
def grid(P, mat, closed=False, thick=0, uv=(1, 1), sub=0):
    P = np.asarray(P, float); nu, nv = P.shape[:2]; faces = []; uvs = []
    for i in range(nu if closed else nu - 1):
        for j in range(nv - 1):
            k = (i + 1) % nu; faces.append((i*nv+j, k*nv+j, k*nv+j+1, i*nv+j+1))
            a, b, c, d = i/nu*uv[0], (i+1)/nu*uv[0], j/nv*uv[1], (j+1)/nv*uv[1]; uvs += [(a, c), (b, c), (b, d), (a, d)]
    me = bpy.data.meshes.new('m'); me.from_pydata(P.reshape(-1, 3).tolist(), [], faces)
    layer = me.uv_layers.new(name='UVMap'); layer.data.foreach_set('uv', np.array(uvs).ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(faces)); me.materials.append(mat)
    o = bpy.data.objects.new('o', me); bpy.context.collection.objects.link(o); made.append(o)
    if thick: s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick; s.offset = 0
    if sub: s = o.modifiers.new('d', 'SUBSURF'); s.levels = s.render_levels = sub
    return o

def tube(path, radii, mat, n=28, squash=1., wrinkle=None, uv=(1, 3), cap=True, up=V(0, 1, 0)):
    """A sleeve round a path. Radii per point; wrinkle(i, angle) scales them."""
    path = np.asarray(path, float); rings = []
    pts, rad = list(path), list(radii)
    if cap:
        a, b = unit(path[0] - path[1]), unit(path[-1] - path[-2])
        pts = [path[0] + a * rad[0] * .45, path[0] + a * rad[0] * .35] + pts + [path[-1] + b * rad[-1] * .35, path[-1] + b * rad[-1] * .45]
        rad = [rad[0] * .02, rad[0] * .75] + rad + [rad[-1] * .75, rad[-1] * .02]
    side = up
    for i, p in enumerate(pts):
        d = unit(pts[min(i+1, len(pts)-1)] - pts[max(i-1, 0)]); s = unit(side - d * side.dot(d)); side = s; t = np.cross(d, s)
        rings.append([p + (s * math.cos(a) * squash + t * math.sin(a)) * rad[i] * (wrinkle(i / len(pts), a) if wrinkle else 1) for a in np.linspace(0, tau, n, False)])
    return grid(np.array(rings).transpose(1, 0, 2), mat, closed=True, uv=uv)

def bend(points, n=9, r=.32):
    """Rounds the corners of a polyline."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        p, q = mix(b, a, r), mix(b, c, r)
        out += [mix(mix(p, b, t), mix(b, q, t), t) for t in np.linspace(0, 1, n)]
    out.append(points[-1]); dense = []
    for a, b in zip(out, out[1:]):
        k = max(1, int(np.linalg.norm(b - a) / .025)); dense += [mix(a, b, t) for t in np.linspace(0, 1, k, False)]
    return dense + [out[-1]]

def blob(center, size, mat, R=np.eye(3), power=2., n=20, uv=(2, 2)):
    """A rounded box (high power) or an egg (power 2)."""
    e = 2 / power; f = lambda v: math.copysign(abs(v) ** e, v)
    P = [[center + R @ (V(f(math.cos(b)) * f(math.cos(a)), f(math.cos(b)) * f(math.sin(a)), f(math.sin(b))) * size)
          for b in np.linspace(-pi/2, pi/2, n)] for a in np.linspace(0, tau, n * 2, False)]
    return grid(P, mat, closed=True, uv=uv)

def curve(z, table):
    zs = [t[0] for t in table]; return [np.interp(z, zs, [t[k] for t in table]) for k in range(1, len(table[0]))]

# ── Pose ─────────────────────────────────────────────────────
def foot(phase):
    """Heel strike at 0, planted to .5, swinging back to 1. Returns x, lift, pitch (toes up)."""
    p = phase % 1; s = STRIDE / 2
    if p < .54:
        q = p / .54; return mix(s, -s, q), 0, mix(18, 0, smooth(q / .16)) - 38 * smooth((q - .66) / .34)
    q = (p - .54) / .46; e = smooth(q); return mix(-s, s, e), .10 * math.sin(pi * q) ** 1.2, mix(-38, 18, smooth(q * 1.15))

def pose(kind, i, pitch):
    w = dict(yaw=-24, twist=0, lean=4, bob=0, head=0, nod=4, aim=0., pitch=pitch, kick=0., flash=0., wind=1., phase=0., stand=0.)
    if kind == 'walk':
        p = i / WALK; w.update(phase=p)
    else:
        q = i / (RAISE - 1)
        turn = smooth(q / .55); arm = smooth((q - .22) / .78)
        w.update(stand=smooth(q / .6), yaw=mix(-24, 9, turn), head=mix(0, 9, turn) * (1 - arm * .3), nod=mix(4, 4 + pitch * .6, turn), aim=arm, lean=mix(4, -1, arm), wind=mix(1, .55, turn))
        if i >= RAISE:  # the shot, then two frames settling
            k = [1, .62, .22][i - RAISE]; w.update(kick=k, flash=1. if i == RAISE else 0, lean=-1 - 3 * k, stand=1, yaw=9, head=6.3, nod=4 + pitch * .6 - 2 * k, aim=1, wind=.55 + .3 * k)
    p = w['phase'] * tau
    w['twist'] = 9 * math.cos(p) * (1 - w['stand']) + 14 * w['aim'] + 5 * w['kick'] * -1
    w['bob'] = -.012 - .017 * math.cos(2 * p) * (1 - w['stand'])
    return w

def build(w, M):
    for o in made: bpy.data.meshes.remove(o.data, do_unlink=True)
    made.clear()
    ph, st = w['phase'], w['stand']
    # Legs: right one (y<0) is nearest the camera
    hipz = .955 + w['bob']; legs = {}
    for side, off in ((1, 0.), (-1, .5)):     # left foot leads at frame 0
        x, lift, pit = foot(ph + off); x = mix(x, .19 if side > 0 else -.21, st); pit = mix(pit, 0, st); lift *= 1 - st
        y = side * mix(.075, .12, st); toe = rot('z', side * mix(4, 14, st)); F = toe @ rot('y', -pit)
        ankle = V(x, y, lift + .095)
        if pit < 0: ankle = V(x, y, lift) + toe @ V(.13, 0, 0) + F @ V(-.13, 0, .095)
        elif pit > 0: ankle = V(x, y, lift) + toe @ V(-.06, 0, 0) + F @ V(.06, 0, .095)
        hip = V(0, side * .09, hipz); d = ankle - hip; L = np.linalg.norm(d); a = .452
        if L > 2 * a - .004: d = d / L * (2 * a - .004); L = 2 * a - .004; ankle = hip + d
        fwd = unit(V(1, side * .06, 0) - unit(d) * unit(d).dot(V(1, side * .06, 0))); knee = hip + d / 2 + fwd * math.sqrt(max(0, a * a - L * L / 4))
        legs[side] = (hip, knee, ankle, F)
        path = bend([hip, knee, ankle + V(0, 0, -.015)], r=.22)
        tube(path, [np.interp(t, [0, .45, .55, .9, 1], [.098, .074, .068, .066, .07]) for t in np.linspace(0, 1, len(path))], M['trouser'],
             wrinkle=lambda t, a: 1 + .035 * math.sin(t * 46 + 2 * math.sin(a)) * (math.exp(-((t - .5) / .09) ** 2) + math.exp(-((t - .95) / .1) ** 2)) + .05 * math.cos(a) ** 8)
        # Shoe: a sole outline swept up into an instep
        ring = []
        for u in np.linspace(0, 1, 30):
            X = mix(-.075, .205, u); wd = .043 * (1 - .28 * math.exp(-((u - .36) / .2) ** 2)) * min(1, (u / .1 + .01) ** .5, ((1 - u) / .17 + .01) ** .5) + .001
            h = np.interp(u, [0, .1, .35, .55, .8, 1], [.085, .1, .098, .064, .045, .024])
            ring.append([ankle + F @ V(X, math.copysign(abs(math.cos(b)) ** .8, math.cos(b)) * wd, -.095 + (h * (math.sin(b) ** .8) if math.sin(b) > 0 else 0) + (.006 if .33 < u < .44 else 0)) for b in np.linspace(0, tau, 26, False)])
        grid(np.array(ring).transpose(1, 0, 2), M['shoe'], closed=True)

    # Coat: rings of (front-back, side-side) round the body
    T = [(.40, .25, .285), (.70, .205, .245), (.92, .162, .205), (1.02, .137, .178), (1.08, .13, .17), (1.15, .134, .176), (1.30, .152, .206), (1.42, .144, .232),
         (1.475, .124, .226), (1.51, .10, .185), (1.54, .083, .13), (1.565, .072, .085), (1.6, .066, .07)]
    top = lambda z: smooth((z - 1.0) / .45)
    def xf(p, z=None):
        z = p[2] if z is None else z; k = top(z); q = p - V(0, 0, 1.0)
        q = rot('z', w['twist'] * k) @ q; q = rot('y', w['lean'] * k) @ q
        return q + V(0, 0, 1.0 + w['bob'])
    def surf(th, z, out=0.):
        a, b = curve(z, T); c, s = math.cos(th), math.sin(th); e = 2.5
        r = (abs(c / a) ** e + abs(s / b) ** e) ** (-1 / e); low = clamp((1.02 - z) / .6)
        cx = -.03 * low * w['wind'] * 1.6 * (1 - .4 * st)
        if low > 0:
            for hip, knee, ankle, _ in legs.values():
                zz = z + w['bob']; c0 = mix(knee, hip, clamp((zz - knee[2]) / (hip[2] - knee[2] + 1e-6))) if zz > knee[2] else mix(ankle, knee, clamp((zz - ankle[2]) / (knee[2] - ankle[2] + 1e-6)))
                d = math.hypot(c0[0] - cx, c0[1]); ang = (th - math.atan2(c0[1], c0[0] - cx) + pi) % tau - pi
                need = (d + .098) * math.exp(-(ang / .8) ** 2); r = math.log(math.exp(r * 30) + math.exp(need * 30)) / 30 if need > r - .15 else r
            sway = w['phase'] * tau
            r *= 1 + low ** 1.3 * (.06 * math.sin(th * 7 + 1.2 + .7 * math.sin(sway)) + .035 * math.sin(th * 12 + 2.4 * z * 2 - sway) + .02 * math.sin(th * 19 + 1))
        else:
            r *= 1 + .012 * math.sin(th * 5 + z * 22) * math.exp(-((z - 1.12) / .1) ** 2) + .008 * math.sin(th * 3 + z * 31)
        r *= 1 + .02 * math.exp(-((z - 1.17) / .05) ** 2) - .015 * math.exp(-((z - 1.075) / .03) ** 2)
        r += out; p = V(cx + c * r, s * r, z)
        lag = low ** 1.6 * w['wind']; p += V(-.085 * lag, .02 * lag * math.sin(w['phase'] * tau), .035 * lag * max(0, -c))
        return xf(p, z)
    zs = np.concatenate([np.linspace(.42, 1.0, 40), np.linspace(1.015, 1.6, 44)])
    gap = lambda z: .02 + .5 * clamp((1.03 - z) / .6) ** .9
    grid([[surf(mix(gap(z), tau - gap(z), u), z, .006 * (1 if u < .5 else 0) * (z > 1.02)) for z in zs] for u in np.linspace(0, 1, 170)], M['coat'], thick=.009, uv=(6, 4))
    # Overlapping front, lapels, belt, buttons, pocket flaps, shoulder yoke
    patch = lambda f, n, m, mat, th=.007, uv=(2, 2): grid([[f(u, v) for v in np.linspace(0, 1, m)] for u in np.linspace(0, 1, n)], mat, thick=th, uv=uv)
    patch(lambda u, v: surf(mix(-.62, .12, u), mix(1.035, 1.33, v), .009), 18, 20, M['coat'])
    for s in (1, -1):
        def lapel(u, v):  # notched, folded back over the chest
            z = mix(1.29, 1.545, v); wide = np.interp(v, [0, .55, .7, .74, 1], [.02, .62, .86, .60, .72]); inner = np.interp(v, [0, 1], [.03, .42])
            return surf(s * mix(inner, inner + wide, u), z, .012 + .016 * math.sin(pi * clamp(u * .9)) )
        patch(lapel, 14, 30, M['coat2'], .008)
        patch(lambda u, v: surf(s * mix(1.05, 1.75, u), mix(.875, .935, v), .016 - .004 * v), 14, 6, M['coat2'], .008)
        for z in (1.12, 1.215, 1.305): blob(surf(s * .34 - .24, z, .019), V(.0125, .0125, .0125), M['button'], n=8)
    belt = grid([[surf(th, z, .0135) for z in np.linspace(1.052, 1.098, 5)] for th in np.linspace(0, tau, 90, False)], M['belt'], closed=True, thick=.008, uv=(8, .3))
    for th in np.linspace(-.13, .13, 2): patch(lambda u, v: surf(th + mix(-.022, .022, u), mix(1.043, 1.107, v), .021), 3, 5, M['brass'], .006)
    for z in (1.043, 1.107): patch(lambda u, v: surf(mix(-.15, .15, u), z + mix(-.004, .004, v), .021), 8, 3, M['brass'], .006)

    # Neck and head share one frame
    neck = xf(V(.005, 0, 1.56)); H = rot('z', w['twist'] * .25 + w['head']) @ rot('y', w['nod'])
    hd = lambda x, y, z: neck + H @ V(x, y, z)
    tube([neck + V(0, 0, -.05), hd(.005, 0, .06)], [.055, .052], M['skin'])
    rings = []
    for v in np.linspace(-pi/2, pi/2, 40):
        ring = []
        for a in np.linspace(0, tau, 56, False):
            c, s, z = math.cos(v) * math.cos(a), math.cos(v) * math.sin(a), math.sin(v)
            x, y = c * .098, s * .077; zz = z * .122
            if z < 0: y *= 1 - .24 * z * z; x *= 1 - .06 * z * z            # jaw
            front = max(0, c) ** 6
            x += .022 * front * math.exp(-((z + .02) / .20) ** 2) * math.exp(-(s / .16) ** 2)  # nose
            x -= .011 * front * math.exp(-((z - .22) / .10) ** 2) ; x += .008 * front * math.exp(-((z - .38) / .1) ** 2)
            x += .010 * front * math.exp(-((z + .82) / .16) ** 2)
            ring.append(hd(x + .012, y, zz + .165))
        rings.append(ring)
    grid(np.array(rings).transpose(1, 0, 2), M['skin'], closed=True)
    for s in (1, -1):
        blob(hd(.098, s * .031, .188), V(.006, .0135, .0036), M['eye'], H @ rot('z', s * 18) @ rot('x', s * 12), n=10)
        blob(hd(.004, s * .078, .165), V(.018, .008, .03), M['skin'], H, n=10)
    hair = [[hd(.012 + math.cos(v) * math.cos(a) * .104, math.cos(v) * math.sin(a) * .082, .165 + math.sin(v) * .127 + .003 * math.sin(a * 23)) for v in np.linspace(mix(-.62, .05, smooth((abs(pi - a) - .9) / .5)), pi / 2, 20)] for a in np.linspace(1.35, tau - 1.35, 60)]
    grid(hair, M['hair'], uv=(5, 2))
    # Fedora: pinched crown, dipped brim
    tilt = rot('y', 5)
    hat = lambda x, y, z: hd(*(tilt @ V(x, y, z) + V(.004, 0, .208)))
    crown = []
    for a in np.linspace(0, tau, 72, False):
        col = []
        for v in np.linspace(0, 1, 30):
            c, s = math.cos(a), math.sin(a); k = v / .72
            if v < .72: r, z = mix(1, .86, k ** 1.5), .118 * k
            else: k = (v - .72) / .28; r, z = .86 * math.cos(k * pi / 2) ** .8, .118 + .022 * math.sin(k * pi / 2)
            x, y = .118 * c * r, .094 * s * r
            y *= 1 - .30 * max(0, c) ** 1.5 * smooth((z - .05) / .07)                                   # front pinch
            z -= .034 * math.exp(-(y / .03) ** 2) * smooth((z - .08) / .05) * (1 if abs(x) < .1 else .6)  # centre crease
            col.append(hat(x, y, z))
        crown.append(col)
    grid(crown, M['felt'], closed=True, uv=(3, 1))
    grid([[hat(.121 * math.cos(a) * mix(1, .975, v), .097 * math.sin(a) * mix(1, .975, v), mix(.002, .034, v)) for v in np.linspace(0, 1, 4)] for a in np.linspace(0, tau, 72, False)], M['band'], closed=True, thick=.004)
    brim = []
    for a in np.linspace(0, tau, 90, False):
        c, s = math.cos(a), math.sin(a)
        brim.append([hat(c * mix(.114, .205, v), s * mix(.09, .178, v), .004 + v * v * (.036 * s * s - .030 * max(0, c) ** 2 + .012 * max(0, -c) ** 2) + .004 * v * math.sin(3 * a)) for v in np.linspace(0, 1, 12)])
    grid(brim, M['felt'], closed=True, thick=.006, uv=(4, 1))
    # Turned-up collar
    def collar(u, v):
        a = mix(.62, tau - .62, u); r = mix(.078, .118 + .018 * math.cos(a * 2), v); back = .5 - .5 * math.cos(a)
        return xf(V(-.004, 0, 1.535)) + rot('z', w['twist']) @ V(math.cos(a) * r * 1.04 + .008 * v, math.sin(a) * r, v * mix(.085, .135, back) - .01)
    patch(collar, 50, 14, M['coat2'], .010, (4, 1))
    # Scarf: wound over the chin, tails on the wind
    for k, (z, r, fat) in enumerate(((.022, .088, .030), (.062, .084, .029), (.098, .089, .024))):
        path = [neck + rot('z', w['twist'] * .5 + w['head'] * .6) @ V(math.cos(a) * r * 1.12 + .012 + .006 * k, math.sin(a) * r, z + .010 * math.sin(a * 2 + k * 2) - .012 * math.cos(a)) for a in np.linspace(0, tau, 40)]
        tube(path, [fat * (1 + .12 * math.sin(i * 1.3 + k)) for i in range(40)], M['scarf'], n=16, squash=.62, up=V(0, 0, 1), wrinkle=lambda t, a: 1 + .1 * math.sin(3 * a + t * 60))
    W = w['wind']; ph2 = (ph + st * .15) * tau + w['kick'] * .8
    for k, (ln, wd, dy, off) in enumerate(((.72, .062, -.03, 0), (.56, .055, .03, 1.3))):
        root = neck + V(-.085, dy, .045)
        def tail(u, v):
            d = u * ln; amp = .075 * u ** 1.1
            return root + V(-d * mix(.35, .93, W) , dy * u * 2 + amp * math.sin(u * 7 - ph2 + off) * .9, -d * mix(.88, .30, W) + amp * .9 * math.sin(u * 6.3 - ph2 + off + .8)) \
                + V(.012 * math.sin(v * 5 + u * 9), (v - .5) * wd * mix(.45, .8, u), (v - .5) * wd * mix(1.0, 1.75, u) + .008 * math.sin(v * 9 + u * 14))
        patch(tail, 46, 12, M['scarf'], .007, (3, .6))

    # Arms. Right hand holds the pistol.
    for s in (1, -1):
        S = xf(V(0, s * .196, 1.44)); sw = math.cos(ph * tau) * (1 - st) * (-1 if s > 0 else 1)
        body = rot('z', w['twist'] * .8)
        ua, fa = sw * 17 - 3, sw * 13 + 15 + 6 * abs(sw)
        dirn = lambda deg, out: body @ V(math.sin(math.radians(deg)), s * out, -math.cos(math.radians(deg)))
        E = S + unit(dirn(ua, .20)) * .292; Wr = E + unit(dirn(fa, .05)) * .262
        G = rot('y', 90 - fa + 6)            # which way the hand points
        if s < 0 and w['aim'] > 0:
            a = w['aim']; up = w['kick'] * 15; down = w['pitch'] - up
            R = rot('z', -w['yaw'] + 6) @ rot('y', down)          # straight at the card, whatever the body does
            tgt = S + rot('z', -w['yaw'] + 6) @ rot('y', w['pitch'] - up * .55) @ V(.545 - .05 * w['kick'], .015, .012)
            ang = mix(-100, 0, a); swing = S + rot('z', (-w['yaw'] + 6) * a) @ rot('y', mix(86 - fa * .5, w['pitch'], smooth(a))) @ V(mix(.52, .545, a), 0, .012 * a)
            Wr = tgt if a >= 1 else swing
            d = Wr - S; L = min(np.linalg.norm(d), .55); Wr = S + unit(d) * L
            pole = unit(V(-.15, -.45, -1)); pole = unit(pole - unit(d) * pole.dot(unit(d))); E = S + unit(d) * L * .527 + pole * math.sqrt(max(0, .292 ** 2 - (L * .527) ** 2))
            G = R if a >= 1 else rot('z', (-w['yaw'] + 6) * a) @ rot('y', mix(90 - fa + 6, w['pitch'], smooth(a)))
        path = bend([S + (S - E) * .16 + V(0, -s * .03, .012), S + (E - S) * .1, E, Wr], r=.26)
        tube(path, [np.interp(t, [0, .12, .35, .55, .9, 1], [.066, .083, .071, .061, .053, .056]) for t in np.linspace(0, 1, len(path))], M['coat'], n=36, uv=(2, 4),
             wrinkle=lambda t, a: 1 + .05 * math.sin(t * 58 + 1.6 * math.sin(a + s)) * math.exp(-((t - .56) / .12) ** 2) + .03 * math.sin(t * 40 + 2 * a) * math.exp(-((t - .9) / .1) ** 2) + .02 * math.sin(a * 3 + t * 11))
        d = unit(Wr - E); tube([Wr - d * .062, Wr - d * .004], [.0605, .0615], M['coat2'], n=30, cap=False).modifiers.new('s', 'SOLIDIFY').thickness = .007
        h = lambda x, y, z: Wr + G @ V(x, y, z)
        blob(h(.045, 0, -.004), V(.052, .021, .040), M['glove'], G, 2.8, 14)
        tube([h(-.03, 0, 0), h(.02, 0, 0)], [.036, .034], M['glove'], n=18, squash=.8)
        if s < 0:
            for k in range(4):                                     # fingers round the grip
                z = .012 - k * .0205; q = .003 * (k == 1)
                if k == 0: tube([h(.07, -.016, z + .006), h(.112, -.017, z + .008), h(.128, -.006, z + .008)], [.0105, .0098, .009], M['glove'], n=10)
                else: tube(bend([h(.06, -.020, z), h(.103 + q, -.020, z), h(.108 + q, .013, z), h(.078, .020, z)], 4), [.0108] * len(bend([h(.06, -.020, z), h(.103 + q, -.020, z), h(.108 + q, .013, z), h(.078, .020, z)], 4)), M['glove'], n=10)
            tube([h(.03, .018, .022), h(.07, .021, .034), h(.105, .018, .034)], [.013, .011, .0095], M['glove'], n=10)
            # Pistol, a little oversized so it reads across a room
            g = lambda x, y, z: h(x + .06, y, z + .040); slide = -.030 * w['kick']
            blob(g(.10 + slide, 0, .014), V(.125, .0155, .0185), M['steel'], G, 7, 14); blob(g(.105, 0, -.010), V(.112, .0135, .012), M['gun'], G, 6, 12)
            tube([g(.20, 0, .013), g(.238, 0, .013)], [.0098, .0098], M['steel'], n=16); blob(g(.214 + slide, 0, .036), V(.006, .003, .005), M['steel'], G, 4, 8); blob(g(-.01 + slide, 0, .036), V(.007, .009, .005), M['steel'], G, 4, 8)
            for k in range(5): blob(g(-.012 + k * .009 + slide, 0, .014), V(.0022, .0165, .015), M['gun'], G, 6, 6)
            blob(g(.013, 0, -.058), V(.021, .0135, .056), M['gun'], G @ rot('y', 14), 5, 12)
            tube(bend([g(.035, 0, -.02), g(.04, 0, -.047), g(.082, 0, -.047), g(.088, 0, -.02)], 5), [.0036] * len(bend([g(.035, 0, -.02), g(.04, 0, -.047), g(.082, 0, -.047), g(.088, 0, -.02)], 5)), M['gun'], n=8)
            w['muzzle'] = g(.25, 0, .013)
        else:
            for k in range(4):
                z = .018 - k * .0165; b = .012 + .004 * k
                pts = bend([h(.085, 0, z), h(.118, -.004, z), h(.138, -.018 - b * .4, z - .002), h(.140, -.036 - b * .3, z - .004)], 4); tube(pts, list(np.linspace(.0105, .008, len(pts))), M['glove'], n=10)
            tube([h(.03, -.01, .034), h(.066, -.022, .046), h(.092, -.03, .044)], [.0125, .011, .009], M['glove'], n=10)
    R = rot('z', w['yaw'])
    for o in made:
        co = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', co); o.data.vertices.foreach_set('co', (co.reshape(-1, 3) @ R.T).ravel()); o.data.update()
    return R @ w['muzzle']

# ── Studio ───────────────────────────────────────────────────
FRAME = dict(walk=(-.98, .62), aim=(-.80, 1.10)); TOP, FLOOR = 2.03, -.05
def studio(size, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.cycles.use_adaptive_sampling = True
    sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.use_persistent_data = False
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.10, .14, .24, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .14
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens_unit = 'FOV'; co.location = (0, -6.2, 1.12); co.rotation_euler = (pi / 2, 0, 0); sc.render.resolution_y = size
    def area(at, to, power, color, sz):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.color = color; l.size = sz; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = at
        import mathutils; o.rotation_euler = (mathutils.Vector(to) - mathutils.Vector(at)).to_track_quat('-Z', 'Y').to_euler(); return o
    area((2.3, -1.2, 2.4), (0, 0, 1.25), 130, (1, .60, .34), .9)      # warm key from the card's side
    area((-2.4, 1.2, 2.6), (0, 0, 1.2), 420, (.36, .56, 1), .8)      # cold rim behind him
    area((1.6, 1.9, 2.2), (0, 0, 1.2), 260, (1, .30, .20), .7)       # red rim off the board
    area((-1.2, -3.4, 2.5), (0, 0, 1.1), 14, (.62, .74, 1), 2.2)     # dim fill from the room
    fl = bpy.data.lights.new('f', 'POINT'); fl.color = (1, .62, .25); fl.shadow_soft_size = .05; f = bpy.data.objects.new('f', fl); sc.collection.objects.link(f)
    M = dict(coat=material('coat', (.034, .037, .047), .78, sheen=.35, bump=.5, scale=130), coat2=material('coat2', (.027, .029, .037), .72, sheen=.35, bump=.4, scale=130),
             trouser=material('trouser', (.022, .023, .03), .8, sheen=.2, bump=.4, scale=130), shoe=material('shoe', (.012, .010, .010), .22, coat=.8), belt=material('belt', (.03, .02, .016), .38, bump=.15),
             brass=material('brass', (.62, .42, .18), .3, 1), button=material('button', (.05, .04, .035), .25, coat=.5), skin=material('skin', (.075, .05, .042), .6),
             hair=material('hair', (.012, .010, .010), .5, bump=.5, scale=50), felt=material('felt', (.026, .027, .034), .9, sheen=.5, bump=.25, scale=160), band=material('band', (.16, .008, .010), .5), scarf=material('scarf', (.36, .006, .010), .75, sheen=.08, bump=.7, scale=90),
             glove=material('glove', (.013, .012, .013), .36, bump=.35, scale=70, coat=.25), steel=material('steel', (.30, .31, .34), .27, 1), gun=material('gun', (.035, .036, .04), .42, .7), eye=material('eye', (1, .62, .18), emit=9))
    return sc, cam, co, f, M

def pack(out):
    import json
    from PIL import Image
    to = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'games', 'codenames', 'static', 'assassin'); os.makedirs(to, exist_ok=True)
    for name, count, across in [('walk', WALK, 6)] + [(f'aim{i}', RAISE + 3, 5) for i in range(len(PITCHES))]:
        frames = [Image.open(os.path.join(out, f'{name}-{i:02d}.png')) for i in range(count)]; w, h = frames[0].size
        sheet = Image.new('RGBA', (w * across, h * math.ceil(count / across)))
        for i, f in enumerate(frames): sheet.paste(f, (i % across * w, i // across * h))
        # Grade: a deeper coat, and the scarf stays red where the blue light hits it
        px = np.asarray(sheet, float) / 255; c = px[..., :3] ** 1.14; r, g, b = c[..., 0], c[..., 1], c[..., 2]
        pink = np.clip((r / (g + .02) - 1.18) * 5, 0, 1) * np.clip((b / (g + .02) - .98) * 8, 0, 1)
        c = np.stack([r, g * (1 - .55 * pink), b * (1 - pink) + g * .5 * pink], -1)
        sheet = Image.fromarray((np.concatenate([np.clip(c, 0, 1), px[..., 3:]], -1) * 255).round().astype('uint8'), 'RGBA')
        sheet.save(os.path.join(to, name + '.webp'), quality=80, alpha_quality=88, method=5)
    tips = json.load(open(os.path.join(out, 'muzzles.json')))
    print('const MUZZLES = ' + json.dumps([[tips[f'aim{p}-{i}'] for i in range(RAISE - 1, RAISE + 3)] for p in range(len(PITCHES))]).replace('0.', '.') + ';')

def main():
    out = sys.argv[1]
    if '--pack' in sys.argv: return pack(out)
    jobs = [a for a in sys.argv[2:] if ':' in a]; opt = lambda n, d: int(sys.argv[sys.argv.index(n) + 1]) if n in sys.argv else d
    size, samples = opt('--size', 720), opt('--samples', 48); os.makedirs(out, exist_ok=True)
    sc, cam, co, fl, M = studio(size, samples); import json
    notes = os.path.join(out, 'muzzles.json'); tips = json.load(open(notes)) if os.path.exists(notes) else {}
    for job in jobs:
        name, span = job.split(':'); a, b = (span.split('-') + [span])[:2]; kind = name.rstrip('01234'); pitch = PITCHES[int(name[-1])] if name != 'walk' else 0
        x0, x1 = FRAME[kind]; sc.render.resolution_x = round(size * (x1 - x0) / (TOP - FLOOR) / 2) * 2
        hgt = TOP - FLOOR; big = max(hgt, x1 - x0); cam.angle = 2 * math.atan(big / 2 / 6.2); cam.shift_x = (x0 + x1) / 2 / big; cam.shift_y = ((TOP + FLOOR) / 2 - 1.12) / big
        for i in range(int(a), int(b) + 1):
            w = pose(kind, i, pitch); mz = build(w, M); fl.location = mz + V(.05, -.06, .03); fl.data.energy = 190 * w['flash']
            k = 6.2 / (6.2 + mz[1]); tips[f'{name}-{i}'] = [round((mz[0] * k - x0) / (x1 - x0), 3), round((TOP - (1.12 + (mz[2] - 1.12) * k)) / hgt, 3)]; json.dump(tips, open(notes, 'w'))
            sc.render.filepath = os.path.join(out, f'{name}-{i:02d}.png'); bpy.ops.render.render(write_still=True)
if __name__ == '__main__': main()
