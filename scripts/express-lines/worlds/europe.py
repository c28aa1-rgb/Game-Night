# Grand Tour: an original rail network across Europe.
ID = 'europe'
TITLE = 'Grand Tour'
SUBTITLE = 'Across Europe'
PROJ = dict(lon0=10, lat0=50, lat1=40, lat2=60)
PAD = 70
UNIT = 52
CARTOUCHE = 'top-left'
COMPASS = (0.06, 0.93)

STOPS = {
  'lisbon': ('Lisbon', 38.72, -9.14), 'porto': ('Porto', 41.15, -8.61), 'madrid': ('Madrid', 40.42, -3.70),
  'seville': ('Seville', 37.39, -5.98), 'valencia': ('Valencia', 39.47, -0.38), 'barcelona': ('Barcelona', 41.39, 2.17),
  'bilbao': ('Bilbao', 43.26, -2.93), 'bordeaux': ('Bordeaux', 44.84, -0.58), 'toulouse': ('Toulouse', 43.60, 1.44),
  'marseille': ('Marseille', 43.30, 5.37), 'lyon': ('Lyon', 45.76, 4.84), 'paris': ('Paris', 48.86, 2.35),
  'nantes': ('Nantes', 47.22, -1.55), 'brussels': ('Brussels', 50.85, 4.35), 'amsterdam': ('Amsterdam', 52.37, 4.90),
  'london': ('London', 51.51, -0.13), 'manchester': ('Manchester', 53.48, -2.24), 'edinburgh': ('Edinburgh', 55.95, -3.19),
  'dublin': ('Dublin', 53.35, -6.26), 'cologne': ('Cologne', 50.94, 6.96), 'hamburg': ('Hamburg', 53.55, 9.99),
  'berlin': ('Berlin', 52.52, 13.40), 'munich': ('Munich', 48.14, 11.58), 'frankfurt': ('Frankfurt', 50.11, 8.68),
  'zurich': ('Zurich', 47.38, 8.54), 'milan': ('Milan', 45.46, 9.19), 'turin': ('Turin', 45.07, 7.69),
  'venice': ('Venice', 45.44, 12.32), 'rome': ('Rome', 41.90, 12.50), 'naples': ('Naples', 40.85, 14.27),
  'florence': ('Florence', 43.77, 11.26), 'vienna': ('Vienna', 48.21, 16.37), 'prague': ('Prague', 50.08, 14.44),
  'budapest': ('Budapest', 47.50, 19.04), 'warsaw': ('Warsaw', 52.23, 21.01), 'krakow': ('Kraków', 50.06, 19.94),
  'copenhagen': ('Copenhagen', 55.68, 12.57), 'oslo': ('Oslo', 59.91, 10.75), 'stockholm': ('Stockholm', 59.33, 18.07),
  'gothenburg': ('Gothenburg', 57.71, 11.97), 'zagreb': ('Zagreb', 45.81, 15.98), 'belgrade': ('Belgrade', 44.79, 20.45),
  'bucharest': ('Bucharest', 44.43, 26.10), 'sofia': ('Sofia', 42.70, 23.32), 'athens': ('Athens', 37.98, 23.73),
  'thessaloniki': ('Thessaloniki', 40.64, 22.94), 'riga': ('Riga', 56.95, 24.11), 'vilnius': ('Vilnius', 54.69, 25.28),
}

ROUTES = '''
lisbon porto =
lisbon madrid =
lisbon seville
porto madrid
porto bilbao
seville madrid =
seville valencia
madrid valencia
madrid barcelona =
madrid bilbao
valencia barcelona
bilbao bordeaux
barcelona toulouse
barcelona marseille =
bordeaux toulouse
bordeaux nantes
bordeaux paris =
toulouse marseille
toulouse lyon
nantes paris =
marseille lyon =
lyon paris =
lyon zurich
lyon turin
marseille turin
paris brussels =
paris london ~
brussels london ~
amsterdam london ~
london manchester =
manchester edinburgh =
london edinburgh
manchester dublin ~
dublin edinburgh ~
brussels amsterdam =
brussels cologne
amsterdam cologne
amsterdam hamburg
cologne frankfurt =
paris frankfurt =
paris zurich =
frankfurt zurich
frankfurt munich =
frankfurt hamburg
hamburg berlin =
hamburg copenhagen =
copenhagen gothenburg =
gothenburg oslo
gothenburg stockholm
oslo stockholm
berlin prague =
berlin warsaw =
berlin munich
munich zurich
munich vienna =
munich venice
prague vienna =
prague krakow
warsaw krakow =
warsaw vilnius
vilnius riga
riga stockholm ~
krakow budapest
vienna budapest =
vienna zagreb
venice zagreb
budapest zagreb
budapest belgrade =
belgrade zagreb
belgrade sofia
belgrade bucharest
budapest bucharest
bucharest sofia
sofia thessaloniki =
thessaloniki athens =
zurich milan
turin milan =
milan venice =
milan florence
venice florence
florence rome =
rome naples =
naples athens ~
'''

TICKETS = [
  ('lisbon', 'berlin'), ('london', 'athens'), ('dublin', 'vienna'), ('madrid', 'stockholm'),
  ('edinburgh', 'rome'), ('porto', 'bucharest'),
  ('paris', 'vienna'), ('london', 'milan'), ('amsterdam', 'munich'), ('madrid', 'paris'), ('barcelona', 'rome'),
  ('berlin', 'budapest'), ('hamburg', 'zurich'), ('brussels', 'prague'), ('lyon', 'venice'), ('copenhagen', 'warsaw'),
  ('oslo', 'berlin'), ('stockholm', 'hamburg'), ('warsaw', 'vienna'), ('riga', 'berlin'), ('krakow', 'belgrade'),
  ('sofia', 'vienna'), ('athens', 'budapest'), ('bucharest', 'prague'), ('naples', 'milan'), ('florence', 'zurich'),
  ('marseille', 'frankfurt'), ('bordeaux', 'brussels'), ('seville', 'barcelona'), ('lisbon', 'toulouse'),
  ('manchester', 'paris'), ('dublin', 'london'), ('edinburgh', 'amsterdam'), ('cologne', 'munich'), ('zagreb', 'rome'),
  ('turin', 'munich'), ('valencia', 'marseille'), ('gothenburg', 'frankfurt'),
]

# Land: every country in the frame, each its own tint. Only big ones are named.
STATES = {}
COUNTRIES = None   # None: take every country that reaches the frame
FILLS = None       # None: four tints, no two neighbours alike
REGION_LABELS = {}  # placed automatically
WATER = [('Atlantic Ocean', -12.5, 46.0, -70), ('North Sea', 3.2, 56.0, 0), ('Mediterranean Sea', 5.0, 39.0, 0),
         ('Baltic Sea', 19.0, 57.2, -60), ('Bay of Biscay', -5.0, 45.3, 0), ('Adriatic', 15.4, 43.1, -40)]
