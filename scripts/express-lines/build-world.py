"""
Builds the larger Ticket to Ride maps (games/express-lines/maps/<id>.json) from
the definitions in worlds/<id>.py: projected coastlines, stops, routes, colours,
tickets, and where every label goes.

    pip install shapely
    python3 scripts/express-lines/build-world.py usa europe

Coastlines and borders: Natural Earth 1:50m (public domain), downloaded once
into a cache folder.
"""
import heapq, importlib, json, math, os, random, sys, urllib.request
from collections import Counter, defaultdict
from shapely.geometry import shape, box, Point, LineString
from shapely.ops import unary_union, transform
import warnings; warnings.filterwarnings("ignore")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(HERE, 'worlds'))
CACHE = os.path.join(HERE, '.cache')
BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
W = 1600
COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'black']
TINTS = ['#E7D7AA', '#DDE2B4', '#EBCDAE', '#D9E0BA', '#E9D3A3', '#DDD9A9']


def load(name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        urllib.request.urlretrieve(BASE + name, path)
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def albers(lon0, lat0, lat1, lat2):
    r = math.radians
    n = (math.sin(r(lat1)) + math.sin(r(lat2))) / 2
    c = math.cos(r(lat1)) ** 2 + 2 * n * math.sin(r(lat1))
    rho0 = math.sqrt(c - 2 * n * math.sin(r(lat0))) / n
    def f(lon, lat):
        rho = math.sqrt(max(c - 2 * n * math.sin(r(lat)), 0)) / n
        th = n * r(lon - lon0)
        return rho * math.sin(th), -(rho0 - rho * math.cos(th))  # y grows downward
    return f


def build(world_id):
    cfg = importlib.import_module(world_id)
    geo = albers(**cfg.PROJ)

    # Fit the stops to the board, with room around the edge.
    raw = {sid: geo(lon, lat) for sid, (name, lat, lon) in cfg.STOPS.items()}
    xs = [p[0] for p in raw.values()]; ys = [p[1] for p in raw.values()]
    # Every board has the TV frame's shape (1424x1080), so it fills it edge to
    # edge: a wide map gets more sea and land above and below, a tall one more
    # at the sides.
    pad = cfg.PAD
    H = round(W * 1080 / 1424)
    bw, bh = max(xs) - min(xs), max(ys) - min(ys)
    s = min((W - 2 * pad) / bw, (H - 2 * pad) / bh)
    padx = (W - bw * s) / 2
    pady = (H - bh * s) / 2
    ox, oy = min(xs), min(ys)
    def px(lon, lat):
        x, y = geo(lon, lat)
        return (x - ox) * s + padx, (y - oy) * s + pady
    frame = box(0, 0, W, H)
    def proj(g):
        return transform(lambda x, y, z=None: px(x, y), g)
    def d_of(g, tol=0.9):
        g = g.simplify(tol)
        out = []
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type != 'Polygon' or p.area < 30:
                continue
            for ring in [p.exterior, *p.interiors]:
                out.append('M' + 'L'.join('%.1f,%.1f' % c for c in ring.coords[:-1]) + 'Z')
        return ''.join(out)

    # ---- land -------------------------------------------------------------
    # Natural Earth geometry is in lon/lat; keep only what lands near the board.
    lonlat_frame = None
    countries = load('ne_50m_admin_0_countries.geojson')['features']
    regions = []  # (id, name, projected geometry)
    def near(g):
        try:
            pg = proj(g)
        except Exception:
            return None
        pg = pg.buffer(0).intersection(frame)
        return None if pg.is_empty else pg
    if cfg.STATES:
        states = load('ne_50m_admin_1_states_provinces_lakes.geojson')['features']
        by_name = {f['properties']['name']: shape(f['geometry']) for f in states
                   if f['properties'].get('admin') == 'United States of America'}
        for rid, (name, members) in cfg.STATES.items():
            g = near(unary_union([by_name[m] for m in members]))
            if g is not None:
                regions.append((rid, name, g))
    if cfg.COUNTRIES:
        for rid, (name, members) in cfg.COUNTRIES.items():
            parts = [shape(f['geometry']) for f in countries
                     if f['properties']['NAME'] in members or f['properties'].get('ADMIN') in members]
            g = near(unary_union(parts)) if parts else None
            if g is not None:
                regions.append((rid, name, g))
    else:
        for f in countries:
            name = f['properties']['NAME']
            lon_min, lat_min, lon_max, lat_max = shape(f['geometry']).bounds
            if lon_max < -40 or lon_min > 60 or lat_max < 25 or lat_min > 75:
                continue
            g = near(shape(f['geometry']))
            if g is None or g.area < 60:
                continue
            rid = name.lower().replace(' ', '-').replace('.', '')
            regions.append((rid, name, g))

    # Tints: given, or four colours with no two neighbours alike.
    fills = {}
    if cfg.FILLS:
        fills = dict(cfg.FILLS)
    else:
        order = sorted(regions, key=lambda r: -r[2].area)
        for rid, name, g in order:
            near_cols = {fills[o] for o, _, og in regions if o in fills and g.buffer(3).intersects(og)}
            fills[rid] = next((t for t in TINTS if t not in near_cols), TINTS[0])

    land = []
    for rid, name, g in regions:
        entry = {'id': rid, 'name': name, 'd': d_of(g), 'fill': fills.get(rid, TINTS[0])}
        if rid in cfg.REGION_LABELS:
            lon, lat, rot = cfg.REGION_LABELS[rid]
            x, y = px(lon, lat)
            entry['label'] = {'x': round(x), 'y': round(y), 'rot': rot}
        elif not cfg.STATES and name and g.area > 9000:
            inside = g.intersection(box(60, 60, W - 60, H - 60))
            if not inside.is_empty and inside.area > 6000:
                big = max(getattr(inside, 'geoms', [inside]), key=lambda p: p.area)
                pt = big.representative_point()
                size = 24 if big.area < 25000 else 32
                entry['label'] = {'x': round(pt.x), 'y': round(pt.y), 'rot': 0, 'size': size}
        if entry['d']:
            land.append(entry)

    water = []
    for name, lon, lat, rot in cfg.WATER:
        x, y = px(lon, lat)
        water.append({'name': name, 'x': round(x), 'y': round(y), 'rot': rot})

    # ---- stops and routes ---------------------------------------------------
    stops = {}
    for sid, (name, lat, lon) in cfg.STOPS.items():
        x, y = px(lon, lat)
        stops[sid] = {'name': name, 'x': round(x, 1), 'y': round(y, 1)}

    rnd = random.Random(7)
    routes = []
    for line in cfg.ROUTES.strip().splitlines():
        a, b, *kind = line.split()
        kind = kind[0] if kind else ''
        for st in (a, b):
            if st not in stops:
                raise SystemExit('Unknown stop ' + st)
        d = math.dist((stops[a]['x'], stops[a]['y']), (stops[b]['x'], stops[b]['y']))
        length = max(1, min(6, round(d / cfg.UNIT)))
        lanes = [-1, 1] if kind == '=' else [0]
        for i, lane in enumerate(lanes):
            rid = f'{a}~{b}' + (f'~{i + 1}' if len(lanes) > 1 else '')
            partner = f'{a}~{b}~{2 - i}' if len(lanes) > 1 else None
            routes.append({'id': rid, 'a': a, 'b': b, 'length': length, 'lane': lane,
                           'pair': partner, 'ferry': kind == '~', 'color': 'gray' if kind == '~' else None})

    load_ = Counter(); at = defaultdict(set)
    grays = [r for r in routes if r['color'] == 'gray']
    target_gray = round(len(routes) * 0.30)
    for r in sorted([r for r in routes if not r['color']], key=lambda r: (-r['length'], rnd.random())):
        partner = next((x for x in routes if x['id'] == r['pair']), None)
        banned = {partner['color']} if partner and partner['color'] else set()
        best = None
        for c in COLORS + ['gray']:
            if c in banned:
                continue
            if c == 'gray':
                if len(grays) >= target_gray or (partner and partner['color'] == 'gray'):
                    continue
                score = 6 + rnd.random() * 18
            else:
                score = ((c in at[r['a']]) + (c in at[r['b']])) * 60 + load_[c] + rnd.random() * 3
            if best is None or score < best[0]:
                best = (score, c)
        r['color'] = best[1]
        if best[1] == 'gray':
            grays.append(r)
        else:
            load_[best[1]] += r['length']; at[r['a']].add(best[1]); at[r['b']].add(best[1])

    # ---- tickets --------------------------------------------------------------
    adj = defaultdict(list)
    for r in routes:
        adj[r['a']].append((r['b'], r['length'])); adj[r['b']].append((r['a'], r['length']))
    def shortest(src):
        best = {src: 0}; q = [(0, src)]
        while q:
            w, u = heapq.heappop(q)
            if w > best[u]:
                continue
            for v, l in adj[u]:
                if w + l < best.get(v, 1e9):
                    best[v] = w + l; heapq.heappush(q, (w + l, v))
        return best
    tickets = []
    for i, (a, b) in enumerate(cfg.TICKETS):
        dist = shortest(a)
        if b not in dist:
            raise SystemExit(f'No path {a} {b}')
        tickets.append({'id': f't{i + 1}', 'a': a, 'b': b, 'points': dist[b], 'long': dist[b] >= 20})

    # ---- stop labels: try eight spots, keep the one that hits least ----------
    CHAR = 12.5   # rough width of a TV-size letter
    segs = [LineString([(stops[r['a']]['x'], stops[r['a']]['y']), (stops[r['b']]['x'], stops[r['b']]['y'])]).buffer(9)
            for r in routes if r['lane'] in (0, -1)]
    seg_union = unary_union(segs)
    dots = unary_union([Point(p['x'], p['y']).buffer(16) for p in stops.values()])
    SPOTS = [(17, 7, 'start'), (-17, 7, 'end'), (0, -21, 'middle'), (0, 34, 'middle'),
             (16, -12, 'start'), (16, 24, 'start'), (-16, -12, 'end'), (-16, 24, 'end')]
    placed = []
    labels = {}
    for sid in sorted(stops, key=lambda k: -len(adj[k])):
        p = stops[sid]
        w = len(p['name']) * CHAR
        best = None
        for k, (dx, dy, anchor) in enumerate(SPOTS):
            x0 = p['x'] + dx - (w if anchor == 'end' else w / 2 if anchor == 'middle' else 0)
            rect = box(x0, p['y'] + dy - 20, x0 + w, p['y'] + dy + 3)
            score = rect.intersection(seg_union).area * 1.0 + rect.intersection(dots).area * 4
            score += sum(rect.intersection(o).area for o in placed) * 8
            if x0 < 24 or x0 + w > W - 24 or p['y'] + dy - 20 < 24 or p['y'] + dy > H - 24:
                score += 1e6
            score += k * 2  # prefer the usual spots when it's a tie
            if best is None or score < best[0]:
                best = (score, (dx, dy, anchor), rect)
        labels[sid] = list(best[1])
        placed.append(best[2])

    corners = {'top-left': (44, 40), 'top-right': (W - 414, 40), 'bottom-left': (44, H - 198),
               'bottom-right': (W - 414, H - 198)}
    cx, cy = cfg.COMPASS
    out = {'id': cfg.ID, 'title': cfg.TITLE, 'subtitle': cfg.SUBTITLE, 'width': W, 'height': H,
           'land': land, 'parks': [], 'water': water, 'stops': stops, 'routes': routes, 'tickets': tickets,
           'colors': COLORS, 'labels': labels,
           'cartouche': dict(zip(('x', 'y'), corners[cfg.CARTOUCHE])),
           'compass': {'x': round(cx * W), 'y': round(cy * H)}}
    os.makedirs(os.path.join(ROOT, 'games', 'express-lines', 'maps'), exist_ok=True)
    path = os.path.join(ROOT, 'games', 'express-lines', 'maps', cfg.ID + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'))
    total = sum(r['length'] for r in routes)
    print(f'{cfg.ID}: {W}x{H}, {len(stops)} stops, {len(routes)} routes, {total} cars, '
          f'{len(tickets)} tickets, {os.path.getsize(path) // 1024} KB')
    print('  lengths', sorted(Counter(r['length'] for r in routes).items()))
    print('  tickets', sorted(t['points'] for t in tickets))


for world in sys.argv[1:] or ['usa', 'europe']:
    build(world)
