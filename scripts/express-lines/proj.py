import math
LON0, LON1, LAT0, LAT1 = -74.30, -73.36, 40.545, 41.085
CLON, CLAT = -73.975, 40.76          # Midtown: the board is drawn around it
K = math.cos(math.radians(40.8))
W = 1600
S = W / ((LON1 - LON0) * K)
def fish(x, y, a=1.0, r=0.075):
    """Give the dense core more room, like a transit diagram, without tearing the coast."""
    dx, dy = x - CLON, y - CLAT
    d = math.hypot(dx * K, dy)
    f = 1 + a * math.exp(-(d / r) ** 2)
    return CLON + dx * f, CLAT + dy * f
def project(lon, lat):
    lon, lat = fish(lon, lat)
    return ((lon - LON0) * K * S, (LAT1 - lat) * S)
H = round((LAT1 - LAT0) * S)
