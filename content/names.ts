// Word lists for generated names. Names are simulation data: they are drawn with the seeded RNG and
// stored in the World, so the lists and their order are part of "same seed, same game". Never reorder.
import type { ClientType } from './catalog';

// Client names, e.g. "Redland Bay Plumbing", "PixelForge Studios".
export const PLACES = [
  'Redland Bay', 'Northside', 'Harbour', 'Blue Gum', 'Ironbark', 'Cedar Creek', 'Riverside', 'Westgate',
  'Summit', 'Coral Coast', 'Granite Hill', 'Maple', 'Kingsford', 'Bayview', 'Oakridge', 'Silverlake',
] as const;
export const PREFIXES = ['Pixel', 'Byte', 'Cloud', 'Hyper', 'Data', 'Quantum', 'Nova', 'Echo', 'Lumen', 'Vector', 'Sky', 'Bright'] as const;
export const SUFFIXES = ['Forge', 'Works', 'Stack', 'Grid', 'Wave', 'Path', 'Loop', 'Spark', 'Nest', 'Hub'] as const;
export const SOLO = ['Nimbus', 'Atlas', 'Orbit', 'Zenith', 'Apex', 'Vertex', 'Helix', 'Cobalt', 'Juniper', 'Aurora'] as const;
export const BUSINESSES = [
  'Plumbing', 'Studios', 'Analytics', 'Logistics', 'Bakery', 'Legal', 'Robotics', 'Media', 'Labs',
  'Accounting', 'Games', 'Realty', 'Florists', 'Fitness', 'Pharmacy', 'Architects', 'Motors', 'Brewing',
  'Insurance', 'Vet Clinic', 'Travel', 'Fintech', 'Health', 'Bookstore', 'Security', 'Energy',
] as const;
export const TYPE_BUSINESSES: Record<Exclude<ClientType, 'web'>, readonly string[]> = {
  game: ['Games', 'Studios', 'Interactive', 'Arcade', 'Esports', 'Play', 'Guildhall', 'Quests'],
  streaming: ['Media', 'Studios', 'Games', 'Radio', 'TV', 'Music', 'Esports', 'Pictures'],
  research: ['Labs', 'Analytics', 'Robotics', 'Institute', 'Genomics', 'Climate Lab', 'AI Research', 'Physics'],
  fintech: ['Fintech', 'Insurance', 'Capital', 'Payments', 'Trading', 'Bank', 'Credit Union', 'Exchange'],
  ai: ['AI', 'Neural', 'Machine Learning', 'Vision', 'Models', 'Inference', 'Robotics', 'Language Lab'],
};

/** Your friend's MMO (the anchor client, V22) and your friend's handle, picked from the company's seed. */
export const MMO_TITLES = ['Emberfall Online', 'Moonhollow', 'Ashen Reach', 'Lanternfall', 'Thornkeep Online', 'Starwake', 'The Drowned Crown', 'Hollowmere', 'Wyrmsong Online', 'Saltmarch'] as const;
export const FIRST_PLAYERS = ['moss_witch', 'Grimfang', 'tavrin_the_slow', 'pixelpaladin', 'Odessa_K', 'nightjar77', 'bramblebard', 'xX_Ashlord_Xx'] as const;
/** Salts that turn the company seed into those two picks without touching an RNG stream. */
export const SEED_PICK = { mmoTitle: 0x6a3e, firstPlayer: 0x51f7, hash: 2654435761 } as const;

/** Research staff (V21, DESIGN §27.8.2): a candidate is a first name and a family name, drawn on the staff stream. */
export const STAFF_FIRST = ['Ada', 'Bram', 'Celia', 'Dev', 'Esme', 'Farid', 'Greta', 'Hollis', 'Ines', 'Jun', 'Kofi', 'Lena', 'Milo', 'Noor', 'Otto', 'Priya', 'Quinn', 'Rosa', 'Soren', 'Tamsin', 'Uma', 'Viktor', 'Wren', 'Yusuf'] as const;
export const STAFF_LAST = ['Achterberg', 'Bellweather', 'Castellan', 'Dunmore', 'Ekwueme', 'Fairbrook', 'Galloway', 'Halvorsen', 'Ibarra', 'Jansky', 'Kowalczyk', 'Lindqvist', 'Marchetti', 'Nakamura', 'Okonjo', 'Petrov', 'Quintero', 'Ravensworth', 'Sandoval', 'Thorne', 'Underhill', 'Varga', 'Whitlock', 'Zeller'] as const;
