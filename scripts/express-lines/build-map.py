"""
Builds games/express-lines/map.json: the painted land, the stops, the routes
and the destination tickets for Ticket to Ride.

    pip install shapely
    python3 scripts/express-lines/build-map.py

Coastlines: NYC borough outlines (github.com/dwillis/nyc-maps) and Natural
Earth 1:10m states (public domain), downloaded once into a cache folder.
"""
import heapq, itertools, json, math, os, random, sys, urllib.request
from collections import Counter, defaultdict
from shapely.geometry import shape, box, Polygon, LineString, Point
from shapely.ops import unary_union
import warnings; warnings.filterwarnings("ignore")
from shapely.ops import transform as _transform

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from proj import project, W, H, LON0, LON1, LAT0, LAT1
from stops import STOPS
from routes import ROUTES

CACHE = os.path.join(HERE, '.cache')
SOURCES = {
    'boroughs.json': 'https://raw.githubusercontent.com/dwillis/nyc-maps/master/boroughs.geojson',
    'states.json': 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces_lakes.geojson',
}
def load(name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        urllib.request.urlretrieve(SOURCES[name], path)
    with open(path, encoding='utf-8') as f:
        return json.load(f)

FRAME = box(LON0 - 0.15, LAT0 - 0.1, LON1 + 0.15, LAT1 + 0.1)
def proj(geom):
    return _transform(lambda x, y, z=None: project(x, y), geom)
def d_of(geom, tol=0.7):
    geom = geom.simplify(tol)
    polys = getattr(geom, 'geoms', [geom])
    out = []
    for p in polys:
        if p.geom_type != 'Polygon' or p.area < 4: continue
        for ring in [p.exterior, *p.interiors]:
            out.append('M' + 'L'.join('%.1f,%.1f' % c for c in ring.coords[:-1]) + 'Z')
    return ''.join(out)

# ---- land -----------------------------------------------------------------
states = {f['properties']['name']: shape(f['geometry']).intersection(FRAME)
          for f in load('states.json')['features']
          if f['properties'].get('admin') == 'United States of America'
          and f['properties'].get('name') in ('New York', 'New Jersey', 'Connecticut')}
boroughs = {f['properties']['BoroName']: shape(f['geometry']).buffer(0)
            for f in load('boroughs.json')['features']}
city = unary_union(list(boroughs.values()))
# The 1:10m state outline is far coarser than the boroughs. Keep only the big
# pieces of it outside the city, so it never paints over the East River.
rest = states['New York'].difference(city.buffer(0.002))
rest = unary_union([p for p in getattr(rest, 'geoms', [rest]) if p.area > 0.0004])
westchester = rest.intersection(box(-74.3, 40.87, -73.0, 41.3))
long_island = rest.difference(westchester)

# Water the coarse New Jersey outline leaves out.
newark_bay = Polygon([(-74.170, 40.640), (-74.140, 40.643), (-74.118, 40.668), (-74.108, 40.700),
                      (-74.116, 40.716), (-74.134, 40.706), (-74.150, 40.684), (-74.168, 40.660)])
hackensack = LineString([(-74.112, 40.712), (-74.098, 40.742), (-74.080, 40.770), (-74.062, 40.800),
                         (-74.052, 40.835), (-74.040, 40.870), (-74.030, 40.910)]).buffer(0.0045)
passaic = LineString([(-74.140, 40.710), (-74.160, 40.732), (-74.162, 40.760), (-74.148, 40.800),
                      (-74.150, 40.850), (-74.170, 40.905)]).buffer(0.0035)
kill_van_kull = LineString([(-74.170, 40.643), (-74.120, 40.643), (-74.070, 40.648), (-74.040, 40.660)]).buffer(0.006)
nj = states['New Jersey'].difference(unary_union([newark_bay.buffer(0.006), kill_van_kull]))

REGIONS = [
    ('new-jersey', 'New Jersey', nj),
    ('westchester', 'Westchester', westchester),
    ('connecticut', 'Connecticut', states['Connecticut']),
    ('long-island', 'Long Island', long_island),
    ('staten-island', 'Staten Island', boroughs['Staten Island']),
    ('manhattan', 'Manhattan', boroughs['Manhattan']),
    ('bronx', 'The Bronx', boroughs['Bronx']),
    ('queens', 'Queens', boroughs['Queens']),
    ('brooklyn', 'Brooklyn', boroughs['Brooklyn']),
]
land = []
for rid, name, geom in REGIONS:
    g = proj(geom.intersection(FRAME))
    land.append({'id': rid, 'name': name, 'd': d_of(g)})

def ellipse(lon, lat, rx, ry, rot=0):
    pts = []
    for i in range(28):
        t = 2 * math.pi * i / 28
        x, y = rx * math.cos(t), ry * math.sin(t)
        c, s = math.cos(rot), math.sin(rot)
        pts.append((lon + x * c - y * s, lat + x * s + y * c))
    return Polygon(pts)
PARKS = {
    'Central Park': Polygon([(-73.9819, 40.7681), (-73.9580, 40.8005), (-73.9492, 40.7969), (-73.9731, 40.7644)]),
    'Prospect Park': ellipse(-73.969, 40.661, 0.008, 0.007),
    'Flushing Meadows': ellipse(-73.844, 40.738, 0.006, 0.014, 0.2),
    'Van Cortlandt Park': ellipse(-73.886, 40.897, 0.007, 0.009),
    'Pelham Bay Park': ellipse(-73.807, 40.868, 0.008, 0.012, -0.4),
    'Jamaica Bay': None,
}
parks = [{'name': k, 'd': d_of(proj(v), 0.4)} for k, v in PARKS.items() if v is not None]

# ---- stops and routes --------------------------------------------------------
stops = {}
for sid, (name, lat, lon, region) in STOPS.items():
    x, y = project(lon, lat)
    stops[sid] = {'name': name, 'x': round(x, 1), 'y': round(y, 1), 'region': region}

UNIT = 58  # board pixels per car
COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'black']
rnd = random.Random(11)
routes = []
for line in ROUTES.strip().splitlines():
    a, b, *kind = line.split()
    kind = kind[0] if kind else ''
    for s in (a, b):
        if s not in stops: raise SystemExit('Unknown stop ' + s)
    d = math.dist((stops[a]['x'], stops[a]['y']), (stops[b]['x'], stops[b]['y']))
    length = max(1, min(6, round(d / UNIT)))
    lanes = [-1, 1] if kind == '=' else [0]
    for i, lane in enumerate(lanes):
        rid = f'{a}~{b}' + (f'~{i + 1}' if len(lanes) > 1 else '')
        partner = f'{a}~{b}~{2 - i}' if len(lanes) > 1 else None
        routes.append({'id': rid, 'a': a, 'b': b, 'length': length, 'lane': lane,
                       'pair': partner, 'ferry': kind == '~', 'color': 'gray' if kind == '~' else None})

GRAY_SHARE = 0.40
load_ = Counter(); at = defaultdict(set)
grays = [r for r in routes if r['color'] == 'gray']
target_gray = round(len(routes) * GRAY_SHARE)
for r in sorted([r for r in routes if not r['color']], key=lambda r: (-r['length'], rnd.random())):
    partner = next((x for x in routes if x['id'] == r['pair']), None)
    banned = {partner['color']} if partner and partner['color'] else set()
    best = None
    for c in COLORS + ['gray']:
        if c in banned: continue
        if c == 'gray':
            if len(grays) >= target_gray or (partner and partner['color'] == 'gray'): continue
            score = 6 + rnd.random() * 18
        else:
            clash = (c in at[r['a']]) + (c in at[r['b']])
            score = clash * 60 + load_[c] + rnd.random() * 3
        if best is None or score < best[0]: best = (score, c)
    c = best[1]; r['color'] = c
    if c == 'gray': grays.append(r)
    else:
        load_[c] += r['length']; at[r['a']].add(c); at[r['b']].add(c)

# ---- tickets ------------------------------------------------------------------
adj = defaultdict(list)
for r in routes: adj[r['a']].append((r['b'], r['length'])); adj[r['b']].append((r['a'], r['length']))
def shortest(s):
    best = {s: 0}; q = [(0, s)]
    while q:
        w, u = heapq.heappop(q)
        if w > best[u]: continue
        for v, l in adj[u]:
            if w + l < best.get(v, 1e9): best[v] = w + l; heapq.heappush(q, (w + l, v))
    return best
dist = {s: shortest(s) for s in stops}
from tickets import TICKETS
tickets = []
for i, (a, b) in enumerate(TICKETS):
    tickets.append({'id': f't{i + 1}', 'a': a, 'b': b, 'points': dist[a][b], 'long': dist[a][b] >= 17})

out = {'width': W, 'height': round(H), 'land': land, 'parks': parks, 'stops': stops,
       'routes': routes, 'tickets': tickets, 'colors': COLORS}
path = os.path.join(ROOT, 'games', 'express-lines', 'map.json')
with open(path, 'w', encoding='utf-8') as f:
    json.dump(out, f, separators=(',', ':'))
total = sum(r['length'] for r in routes)
print(f'{len(stops)} stops, {len(routes)} routes, {total} cars, {len(tickets)} tickets, {os.path.getsize(path) // 1024} KB')
print('colour loads', dict(load_), 'gray', len(grays), sum(r['length'] for r in grays))
print('lengths', sorted(Counter(r['length'] for r in routes).items()))
print('tickets', sorted(t['points'] for t in tickets))
if '--dist' in sys.argv:
    for a, b in itertools.combinations(sorted(stops), 2):
        print(dist[a][b], a, b)
