# Coast to Coast: an original rail network across the United States.
# A few north-eastern cities sit a little off their true spots, to give the
# crowded corridor room.
ID = 'usa'
TITLE = 'Coast to Coast'
SUBTITLE = 'Across the United States'
PROJ = dict(lon0=-96, lat0=37.5, lat1=29.5, lat2=45.5)
PAD = 70
UNIT = 50          # board pixels per car
CARTOUCHE = 'bottom-left'
COMPASS = (0.93, 0.63)

STOPS = {
  'seattle': ('Seattle', 47.61, -122.33), 'portland': ('Portland', 45.52, -122.68),
  'spokane': ('Spokane', 47.66, -117.43), 'boise': ('Boise', 43.62, -116.20),
  'san-francisco': ('San Francisco', 37.77, -122.42), 'sacramento': ('Sacramento', 38.58, -121.49),
  'reno': ('Reno', 39.53, -119.81), 'los-angeles': ('Los Angeles', 34.05, -118.24),
  'san-diego': ('San Diego', 32.72, -117.16), 'las-vegas': ('Las Vegas', 36.17, -115.14),
  'phoenix': ('Phoenix', 33.45, -112.07), 'tucson': ('Tucson', 32.22, -110.97),
  'salt-lake': ('Salt Lake City', 40.76, -111.89), 'billings': ('Billings', 45.78, -108.50),
  'denver': ('Denver', 39.74, -104.99), 'albuquerque': ('Albuquerque', 35.08, -106.65),
  'el-paso': ('El Paso', 31.76, -106.49), 'rapid-city': ('Rapid City', 44.08, -103.23),
  'fargo': ('Fargo', 46.88, -96.79), 'minneapolis': ('Minneapolis', 44.98, -93.27),
  'omaha': ('Omaha', 41.26, -95.94), 'kansas-city': ('Kansas City', 39.10, -94.58),
  'oklahoma-city': ('Oklahoma City', 35.47, -97.52), 'dallas': ('Dallas', 32.78, -96.80),
  'austin': ('Austin', 30.27, -97.74), 'houston': ('Houston', 29.76, -95.37),
  'san-antonio': ('San Antonio', 29.42, -98.49), 'new-orleans': ('New Orleans', 29.95, -90.07),
  'memphis': ('Memphis', 35.15, -90.05), 'st-louis': ('St. Louis', 38.63, -90.20),
  'chicago': ('Chicago', 41.88, -87.63), 'detroit': ('Detroit', 42.33, -83.05),
  'cincinnati': ('Cincinnati', 39.0, -84.8), 'nashville': ('Nashville', 36.16, -86.78),
  'atlanta': ('Atlanta', 33.75, -84.39), 'jacksonville': ('Jacksonville', 30.33, -81.66),
  'miami': ('Miami', 25.76, -80.19), 'tampa': ('Tampa', 27.95, -82.46),
  'charlotte': ('Charlotte', 35.0, -81.3), 'washington': ('Washington', 38.15, -77.7),
  'pittsburgh': ('Pittsburgh', 40.7, -80.1), 'philadelphia': ('Philadelphia', 39.9, -76.2),
  'new-york': ('New York', 41.75, -73.5), 'boston': ('Boston', 43.55, -70.9),
  'buffalo': ('Buffalo', 43.6, -78.9),
}

ROUTES = '''
seattle portland =
seattle spokane =
portland spokane
portland boise
spokane boise
spokane billings
portland sacramento =
san-francisco sacramento =
sacramento reno
san-francisco los-angeles
los-angeles san-diego =
los-angeles las-vegas =
san-diego phoenix
los-angeles phoenix =
reno salt-lake
reno las-vegas
boise salt-lake
las-vegas salt-lake
las-vegas phoenix
phoenix tucson
tucson el-paso
phoenix albuquerque =
salt-lake denver =
salt-lake billings
billings rapid-city
billings fargo
rapid-city denver
rapid-city fargo
rapid-city omaha
denver albuquerque
albuquerque el-paso
denver omaha =
denver kansas-city =
albuquerque oklahoma-city
el-paso san-antonio
el-paso dallas =
fargo minneapolis
minneapolis omaha
minneapolis chicago =
omaha kansas-city =
omaha chicago
kansas-city st-louis =
kansas-city oklahoma-city =
oklahoma-city dallas =
dallas austin
austin san-antonio
san-antonio houston
dallas houston =
houston new-orleans
dallas memphis
oklahoma-city memphis
st-louis chicago =
st-louis memphis
st-louis nashville
st-louis cincinnati
memphis new-orleans =
memphis nashville
chicago detroit =
chicago cincinnati =
detroit cincinnati
detroit buffalo =
detroit pittsburgh
cincinnati pittsburgh
cincinnati nashville
nashville atlanta =
new-orleans atlanta
new-orleans jacksonville
atlanta jacksonville =
atlanta charlotte =
jacksonville tampa
jacksonville miami =
tampa miami
charlotte washington
nashville charlotte
pittsburgh washington =
pittsburgh buffalo
washington philadelphia =
philadelphia new-york =
pittsburgh philadelphia
buffalo new-york =
new-york boston =
buffalo boston
jacksonville charlotte
'''

TICKETS = [
  ('seattle', 'new-york'), ('los-angeles', 'boston'), ('san-francisco', 'atlanta'), ('portland', 'miami'),
  ('san-diego', 'new-york'), ('seattle', 'houston'),
  ('denver', 'chicago'), ('los-angeles', 'denver'), ('seattle', 'salt-lake'), ('phoenix', 'dallas'),
  ('boise', 'kansas-city'), ('las-vegas', 'albuquerque'), ('san-francisco', 'phoenix'), ('portland', 'reno'),
  ('billings', 'minneapolis'), ('fargo', 'chicago'), ('omaha', 'nashville'), ('denver', 'el-paso'),
  ('salt-lake', 'omaha'), ('dallas', 'atlanta'), ('houston', 'memphis'), ('austin', 'new-orleans'),
  ('kansas-city', 'detroit'), ('st-louis', 'washington'), ('chicago', 'new-york'), ('minneapolis', 'st-louis'),
  ('memphis', 'charlotte'), ('atlanta', 'new-york'), ('new-orleans', 'miami'), ('tampa', 'charlotte'),
  ('detroit', 'boston'), ('cincinnati', 'philadelphia'), ('nashville', 'pittsburgh'), ('oklahoma-city', 'chicago'),
  ('el-paso', 'houston'), ('rapid-city', 'kansas-city'), ('spokane', 'denver'), ('tucson', 'san-antonio'),
  ('buffalo', 'washington'), ('jacksonville', 'washington'),
]

# Land: groups of US states, plus the neighbours, each tinted on its own.
STATES = {
  'pacific': ('Pacific Coast', ['Washington', 'Oregon', 'California']),
  'mountain': ('Mountain West', ['Idaho', 'Montana', 'Wyoming', 'Nevada', 'Utah', 'Colorado']),
  'southwest': ('Southwest', ['Arizona', 'New Mexico', 'Texas', 'Oklahoma']),
  'plains': ('Great Plains', ['North Dakota', 'South Dakota', 'Nebraska', 'Kansas', 'Minnesota', 'Iowa', 'Missouri']),
  'midwest': ('Midwest', ['Wisconsin', 'Illinois', 'Michigan', 'Indiana', 'Ohio', 'Kentucky']),
  'south': ('The South', ['Arkansas', 'Louisiana', 'Mississippi', 'Alabama', 'Tennessee', 'Georgia', 'Florida',
                          'South Carolina', 'North Carolina']),
  'northeast': ('Northeast', ['Virginia', 'West Virginia', 'Maryland', 'Delaware', 'Pennsylvania', 'New Jersey',
                              'New York', 'Connecticut', 'Rhode Island', 'Massachusetts', 'Vermont',
                              'New Hampshire', 'Maine', 'District of Columbia']),
}
COUNTRIES = {'canada': ('Canada', ['Canada']), 'mexico': ('Mexico', ['Mexico']),
             'islands': ('', ['Cuba', 'The Bahamas', 'Bahamas'])}
FILLS = {'pacific': '#DDE2B4', 'mountain': '#E7D7AA', 'southwest': '#EBCDAE', 'plains': '#E9DFAE',
         'midwest': '#D9E0BA', 'south': '#ECD2AE', 'northeast': '#DDD9A9',
         'canada': '#D8D3C2', 'mexico': '#D8D3C2', 'islands': '#D8D3C2'}
REGION_LABELS = {  # lon, lat, rotation
  'pacific': (-120.6, 41.2, -70), 'mountain': (-113.5, 42.6, 0), 'southwest': (-101.5, 31.2, 0),
  'plains': (-99.8, 43.0, 0), 'midwest': (-86.8, 40.3, 0), 'south': (-87.2, 32.0, 0), 'northeast': (-75.5, 42.9, 0),
  'canada': (-101.0, 50.6, 0), 'mexico': (-104.5, 27.2, 0),
}
WATER = [('Pacific Ocean', -127.0, 35.0, -70), ('Atlantic Ocean', -68.0, 34.0, -20), ('Gulf of Mexico', -90.0, 26.2, 0)]
