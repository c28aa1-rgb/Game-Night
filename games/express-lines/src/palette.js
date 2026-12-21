// Card and route colours. Each has a fill and an ink for the symbol on top.
export const CARD = {
  red: { name: 'Red', fill: '#D23B2E', ink: '#FFF6E6', mark: 'circle' },
  orange: { name: 'Orange', fill: '#EE8A2A', ink: '#2B1A0C', mark: 'triangle' },
  yellow: { name: 'Yellow', fill: '#F2C53D', ink: '#2B2208', mark: 'square' },
  green: { name: 'Green', fill: '#4E9A3E', ink: '#F4FBEA', mark: 'leaf' },
  teal: { name: 'Teal', fill: '#219C99', ink: '#EFFFFD', mark: 'wave' },
  blue: { name: 'Blue', fill: '#2F62B0', ink: '#EEF3FF', mark: 'star' },
  purple: { name: 'Purple', fill: '#7A4CA8', ink: '#F6EEFF', mark: 'moon' },
  black: { name: 'Black', fill: '#2B2A2E', ink: '#F2EFE6', mark: 'bolt' },
  express: { name: 'Express', fill: '#FBF3DD', ink: '#2B2A2E', mark: 'diamond' },
  gray: { name: 'Any colour', fill: '#BDB4A3', ink: '#3A2E22', mark: null },
};
export const COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'black'];

// Player pieces: painted cars, chosen to read against every route colour.
export const PLAYERS = [
  { id: 'scarlet', name: 'Scarlet', fill: '#E4473C', dark: '#8E1F18', light: '#FFB3A8' },
  { id: 'cobalt', name: 'Cobalt', fill: '#3A74D8', dark: '#173C80', light: '#B7D0FF' },
  { id: 'clover', name: 'Clover', fill: '#3FAE5A', dark: '#1B6431', light: '#B8EDC4' },
  { id: 'marigold', name: 'Marigold', fill: '#F4B42A', dark: '#94640A', light: '#FFE6A6' },
  { id: 'violet', name: 'Violet', fill: '#9A5BD3', dark: '#55257F', light: '#E4C9FF' },
];

export const LAND = {
  'new-jersey': '#E7D7AA', westchester: '#DDE2B4', connecticut: '#EBCDAE', 'long-island': '#D9E0BA',
  'staten-island': '#DCD6C3', manhattan: '#F3E6C1', bronx: '#E9D3A3', queens: '#DDD9A9', brooklyn: '#ECD2AE',
};
