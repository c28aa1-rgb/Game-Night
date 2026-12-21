import math
LON0, LON1, LAT0, LAT1 = -74.30, -73.36, 40.527, 41.067
CLON, CLAT = -73.965, 40.745         # Midtown and LIC: the board is drawn around them
K = math.cos(math.radians(40.8))
W = 1600
S = W / ((LON1 - LON0) * K)
def fish(x, y, R=0.30, p=0.72):
    """Spread the city out like a transit diagram: distances from Midtown grow as
    d^p inside radius R (in degrees), so the core gets room without a crowded ring
    around it. Beyond R the map is untouched and the coast stays continuous."""
    dx, dy = x - CLON, y - CLAT
    d = math.hypot(dx * K, dy)
    if d == 0 or d >= R: return x, y
    f = (d / R) ** (p - 1)
    return CLON + dx * f, CLAT + dy * f
def project(lon, lat):
    lon, lat = fish(lon, lat)
    return ((lon - LON0) * K * S, (LAT1 - lat) * S)
H = round((LAT1 - LAT0) * S)
