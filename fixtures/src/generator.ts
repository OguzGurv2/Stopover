import {
  AMENITY_CODES,
  type Accommodation,
  type AmenityCode,
  type CancellationPolicy,
  type Catalog,
  type Destination,
  type PropertyType,
  type Review,
  type RoomType,
} from '@stopover/contracts';
import { addDays, createRng, type Rng } from '@stopover/domain';
import { CATALOG_ANCHOR_DATE, CATALOG_SEED } from './seeds.js';

/**
 * Builds the synthetic catalog. Real city and neighbourhood names; every property, review and
 * reviewer is invented. Each property draws from its own seeded stream, so editing one city
 * does not reshuffle the others.
 */

interface CitySpec {
  destination: Destination;
  code: string;
  /** Price multiplier relative to an average European city. */
  priceLevel: number;
  /** Warm-climate cities get more pools and air conditioning. */
  warm: boolean;
  neighbourhoods: readonly string[];
}

const CITIES: readonly CitySpec[] = [
  {
    code: 'ams',
    priceLevel: 1.35,
    warm: false,
    neighbourhoods: ['Jordaan', 'De Pijp', 'Oud-West', 'Centrum', 'Oost', 'Noord'],
    destination: {
      id: 'amsterdam',
      name: 'Amsterdam',
      country: 'Netherlands',
      countryCode: 'NL',
      taxRateBps: 1250,
      summary: 'Canal-ring centre that is easiest to cover on foot, by bike or by tram.',
    },
  },
  {
    code: 'ath',
    priceLevel: 0.85,
    warm: true,
    neighbourhoods: ['Plaka', 'Koukaki', 'Psyrri', 'Kolonaki', 'Exarchia', 'Pangrati'],
    destination: {
      id: 'athens',
      name: 'Athens',
      country: 'Greece',
      countryCode: 'GR',
      taxRateBps: 1300,
      summary: 'Ancient sites within walking distance of the central neighbourhoods; hot summers.',
    },
  },
  {
    code: 'bcn',
    priceLevel: 1.1,
    warm: true,
    neighbourhoods: ['Gràcia', 'El Born', 'Eixample', 'Barceloneta', 'Poble-sec', 'Sant Antoni'],
    destination: {
      id: 'barcelona',
      name: 'Barcelona',
      country: 'Spain',
      countryCode: 'ES',
      taxRateBps: 1000,
      summary: 'Grid-planned Eixample, an old town and a city beach, linked by metro.',
    },
  },
  {
    code: 'ber',
    priceLevel: 0.95,
    warm: false,
    neighbourhoods: [
      'Kreuzberg',
      'Mitte',
      'Prenzlauer Berg',
      'Neukölln',
      'Friedrichshain',
      'Charlottenburg',
    ],
    destination: {
      id: 'berlin',
      name: 'Berlin',
      country: 'Germany',
      countryCode: 'DE',
      taxRateBps: 700,
      summary: 'Spread-out city of distinct districts; the U-Bahn and S-Bahn cover most trips.',
    },
  },
  {
    code: 'lis',
    priceLevel: 0.95,
    warm: true,
    neighbourhoods: ['Alfama', 'Baixa', 'Príncipe Real', 'Graça', 'Belém', 'Cais do Sodré'],
    destination: {
      id: 'lisbon',
      name: 'Lisbon',
      country: 'Portugal',
      countryCode: 'PT',
      taxRateBps: 600,
      summary: 'Hilly riverside city; trams and funiculars help with the steepest streets.',
    },
  },
  {
    code: 'par',
    priceLevel: 1.4,
    warm: false,
    neighbourhoods: [
      'Le Marais',
      'Montmartre',
      'Saint-Germain-des-Prés',
      'Canal Saint-Martin',
      'Bastille',
      'Batignolles',
    ],
    destination: {
      id: 'paris',
      name: 'Paris',
      country: 'France',
      countryCode: 'FR',
      taxRateBps: 1000,
      summary: 'Dense central arrondissements with a metro station every few hundred metres.',
    },
  },
  {
    code: 'rom',
    priceLevel: 1.15,
    warm: true,
    neighbourhoods: ['Trastevere', 'Monti', 'Testaccio', 'Prati', 'Centro Storico', 'San Lorenzo'],
    destination: {
      id: 'rome',
      name: 'Rome',
      country: 'Italy',
      countryCode: 'IT',
      taxRateBps: 1000,
      summary: 'Historic centre best explored on foot; buses and two metro lines beyond it.',
    },
  },
  {
    code: 'vie',
    priceLevel: 1.1,
    warm: false,
    neighbourhoods: ['Innere Stadt', 'Leopoldstadt', 'Neubau', 'Wieden', 'Josefstadt', 'Mariahilf'],
    destination: {
      id: 'vienna',
      name: 'Vienna',
      country: 'Austria',
      countryCode: 'AT',
      taxRateBps: 1000,
      summary: 'Ring-road centre surrounded by residential districts with frequent trams.',
    },
  },
];

export const PROPERTIES_PER_CITY = 12;

/** Per city: five hotels, four apartments, two guesthouses, one hostel (order shuffled). */
const PROPERTY_MIX: readonly PropertyType[] = [
  'hotel',
  'hotel',
  'hotel',
  'hotel',
  'hotel',
  'apartment',
  'apartment',
  'apartment',
  'apartment',
  'guesthouse',
  'guesthouse',
  'hostel',
];

/** Name stems. Invented combinations; one stem per property across the whole catalog. */
const NAME_STEMS = [
  'Alder',
  'Amber',
  'Anchor',
  'Aster',
  'Basil',
  'Beacon',
  'Birch',
  'Bramble',
  'Brook',
  'Cedar',
  'Clove',
  'Cobble',
  'Copper',
  'Cypress',
  'Dune',
  'Elm',
  'Ember',
  'Fennel',
  'Fern',
  'Fig',
  'Finch',
  'Flint',
  'Garnet',
  'Hazel',
  'Heron',
  'Holly',
  'Indigo',
  'Iris',
  'Ivy',
  'Jasmine',
  'Juniper',
  'Kestrel',
  'Lantern',
  'Larch',
  'Lark',
  'Laurel',
  'Lichen',
  'Linden',
  'Lupin',
  'Magpie',
  'Maple',
  'Marram',
  'Meadow',
  'Mint',
  'Moss',
  'Myrtle',
  'Nettle',
  'Oak',
  'Ochre',
  'Olive',
  'Orchard',
  'Osprey',
  'Pebble',
  'Pine',
  'Plover',
  'Poplar',
  'Quarry',
  'Quill',
  'Raven',
  'Reed',
  'Ridge',
  'Robin',
  'Rook',
  'Rowan',
  'Saffron',
  'Sage',
  'Salt',
  'Sandpiper',
  'Sedge',
  'Shale',
  'Slate',
  'Sorrel',
  'Sparrow',
  'Spruce',
  'Starling',
  'Stone',
  'Swift',
  'Sycamore',
  'Tamarisk',
  'Teal',
  'Tern',
  'Thistle',
  'Thyme',
  'Tide',
  'Timber',
  'Umber',
  'Vale',
  'Verbena',
  'Vetch',
  'Walnut',
  'Wharf',
  'Willow',
  'Wren',
  'Yarrow',
  'Yew',
  'Zephyr',
  'Bluebell',
  'Cormorant',
  'Heather',
  'Kelp',
] as const;

const NAME_PATTERNS: Readonly<Record<PropertyType, readonly ((stem: string) => string)[]>> = {
  hotel: [(s) => `${s} Hotel`, (s) => `Hotel ${s}`, (s) => `The ${s}`],
  apartment: [(s) => `${s} Apartments`, (s) => `${s} Residences`, (s) => `${s} Flats`],
  guesthouse: [(s) => `${s} House`, (s) => `${s} Guesthouse`, (s) => `${s} Rooms`],
  hostel: [(s) => `${s} Hostel`, (s) => `${s} Bunkhouse`],
};

interface RoomTemplate {
  name: string;
  maxGuests: number;
  bedConfiguration: string;
  sqm: readonly [number, number];
  rateFactor: number;
  inventory: readonly [number, number];
  description: string;
}

/** The first template of each type is always included so every property has a core room. */
const ROOM_TEMPLATES: Readonly<Record<PropertyType, readonly RoomTemplate[]>> = {
  hotel: [
    {
      name: 'Standard Double Room',
      maxGuests: 2,
      bedConfiguration: '1 double bed',
      sqm: [15, 20],
      rateFactor: 1,
      inventory: [6, 14],
      description: 'Compact double room with a private bathroom.',
    },
    {
      name: 'Single Room',
      maxGuests: 1,
      bedConfiguration: '1 single bed',
      sqm: [11, 14],
      rateFactor: 0.75,
      inventory: [2, 6],
      description: 'Small room for one with a private shower room.',
    },
    {
      name: 'Twin Room',
      maxGuests: 2,
      bedConfiguration: '2 single beds',
      sqm: [16, 21],
      rateFactor: 1,
      inventory: [3, 8],
      description: 'Two separate beds and a private bathroom.',
    },
    {
      name: 'Superior King Room',
      maxGuests: 2,
      bedConfiguration: '1 king-size bed',
      sqm: [22, 28],
      rateFactor: 1.3,
      inventory: [2, 6],
      description: 'Larger room with a king-size bed and a seating area.',
    },
    {
      name: 'Family Room',
      maxGuests: 4,
      bedConfiguration: '1 double bed and 2 single beds',
      sqm: [28, 34],
      rateFactor: 1.6,
      inventory: [1, 4],
      description: 'Room for up to four with a double bed and two singles.',
    },
    {
      name: 'Junior Suite',
      maxGuests: 3,
      bedConfiguration: '1 king-size bed and 1 sofa bed',
      sqm: [32, 40],
      rateFactor: 1.9,
      inventory: [1, 3],
      description: 'Separate sitting area with a sofa bed.',
    },
  ],
  apartment: [
    {
      name: 'One-Bedroom Apartment',
      maxGuests: 3,
      bedConfiguration: '1 double bed and 1 sofa bed',
      sqm: [40, 55],
      rateFactor: 1.15,
      inventory: [1, 3],
      description: 'Bedroom, living room with sofa bed, full kitchen.',
    },
    {
      name: 'Studio Apartment',
      maxGuests: 2,
      bedConfiguration: '1 double bed',
      sqm: [25, 32],
      rateFactor: 0.9,
      inventory: [1, 3],
      description: 'Open-plan studio with a kitchenette.',
    },
    {
      name: 'Two-Bedroom Apartment',
      maxGuests: 4,
      bedConfiguration: '1 double bed and 2 single beds',
      sqm: [60, 80],
      rateFactor: 1.6,
      inventory: [1, 2],
      description: 'Two bedrooms, one bathroom, full kitchen.',
    },
    {
      name: 'Three-Bedroom Apartment',
      maxGuests: 6,
      bedConfiguration: '2 double beds and 2 single beds',
      sqm: [85, 110],
      rateFactor: 2.1,
      inventory: [1, 1],
      description: 'Three bedrooms and two bathrooms for larger groups.',
    },
  ],
  guesthouse: [
    {
      name: 'Double Room with Private Bathroom',
      maxGuests: 2,
      bedConfiguration: '1 double bed',
      sqm: [14, 18],
      rateFactor: 0.9,
      inventory: [2, 4],
      description: 'Double room with its own bathroom.',
    },
    {
      name: 'Double Room with Shared Bathroom',
      maxGuests: 2,
      bedConfiguration: '1 double bed',
      sqm: [12, 15],
      rateFactor: 0.7,
      inventory: [1, 3],
      description: 'Double room; bathroom shared with one other room.',
    },
    {
      name: 'Triple Room',
      maxGuests: 3,
      bedConfiguration: '3 single beds',
      sqm: [18, 22],
      rateFactor: 1.1,
      inventory: [1, 2],
      description: 'Three single beds and a private bathroom.',
    },
    {
      name: 'Quadruple Room',
      maxGuests: 4,
      bedConfiguration: '2 bunk beds',
      sqm: [20, 26],
      rateFactor: 1.3,
      inventory: [1, 2],
      description: 'Two bunk beds and a private bathroom.',
    },
  ],
  hostel: [
    {
      name: 'Bed in 8-Bed Dormitory',
      maxGuests: 1,
      bedConfiguration: '1 bunk bed in a shared dormitory',
      sqm: [28, 34],
      rateFactor: 0.45,
      inventory: [8, 16],
      description: 'One bed in a mixed dormitory with lockers.',
    },
    {
      name: 'Private Twin Room',
      maxGuests: 2,
      bedConfiguration: '2 single beds',
      sqm: [11, 14],
      rateFactor: 1,
      inventory: [2, 4],
      description: 'Private room with two single beds; shared bathrooms.',
    },
    {
      name: 'Bed in 4-Bed Female Dormitory',
      maxGuests: 1,
      bedConfiguration: '1 bunk bed in a shared dormitory',
      sqm: [16, 20],
      rateFactor: 0.55,
      inventory: [4, 8],
      description: 'One bed in a four-bed dormitory for women.',
    },
    {
      name: 'Private Quadruple Room',
      maxGuests: 4,
      bedConfiguration: '2 bunk beds',
      sqm: [16, 20],
      rateFactor: 1.6,
      inventory: [1, 3],
      description: 'Private room with two bunk beds and an en-suite shower.',
    },
  ],
};

/** Baseline nightly rate in cents for a `rateFactor` of 1 at price level 1. */
const BASE_RATE: Readonly<Record<PropertyType, number>> = {
  hotel: 9_500,
  apartment: 10_000,
  guesthouse: 8_000,
  hostel: 6_000,
};

type AmenityOdds = Partial<Record<AmenityCode, number>>;

const AMENITY_ODDS: Readonly<Record<PropertyType, AmenityOdds>> = {
  hotel: {
    wifi: 1,
    'air-conditioning': 0.8,
    breakfast: 0.75,
    workspace: 0.4,
    balcony: 0.2,
    parking: 0.35,
    pool: 0.08,
    gym: 0.35,
    'pet-friendly': 0.2,
    'wheelchair-accessible': 0.55,
    'airport-shuttle': 0.15,
    'washing-machine': 0.05,
  },
  apartment: {
    wifi: 1,
    kitchen: 1,
    'air-conditioning': 0.5,
    'washing-machine': 0.75,
    workspace: 0.5,
    balcony: 0.4,
    parking: 0.2,
    'pet-friendly': 0.25,
    'wheelchair-accessible': 0.15,
  },
  guesthouse: {
    wifi: 1,
    breakfast: 0.6,
    'air-conditioning': 0.4,
    kitchen: 0.2,
    balcony: 0.2,
    parking: 0.25,
    'pet-friendly': 0.3,
    'wheelchair-accessible': 0.15,
  },
  hostel: {
    wifi: 1,
    breakfast: 0.5,
    kitchen: 0.7,
    'washing-machine': 0.3,
    'air-conditioning': 0.3,
    'wheelchair-accessible': 0.3,
    'pet-friendly': 0.05,
  },
};

const TYPE_LABEL: Readonly<Record<PropertyType, string>> = {
  hotel: 'Hotel',
  apartment: 'Self-catering apartments',
  guesthouse: 'Family-run guesthouse',
  hostel: 'Hostel',
};

const FIRST_NAMES = [
  'Ana',
  'Lukas',
  'Sofia',
  'Mateo',
  'Emma',
  'Noah',
  'Ines',
  'Jonas',
  'Chloe',
  'Marco',
  'Elif',
  'Pieter',
  'Zoe',
  'Tomas',
  'Leila',
  'Hugo',
  'Maja',
  'Daniel',
  'Amira',
  'Felix',
  'Clara',
  'Omar',
  'Nora',
  'Pablo',
  'Freya',
  'Kenji',
  'Lucia',
  'Arjun',
  'Hanna',
  'Diego',
  'Yara',
  'Elias',
  'Mina',
  'Rafael',
  'Ida',
  'Sami',
  'Julia',
  'Oskar',
  'Aisha',
  'Bruno',
  'Lea',
  'Mehmet',
  'Alba',
  'Theo',
  'Rosa',
  'Viktor',
  'Nadia',
  'Liam',
] as const;

interface ReviewBand {
  min: number;
  titles: readonly string[];
  positives: number;
  negatives: number;
}

const REVIEW_BANDS: readonly ReviewBand[] = [
  {
    min: 9,
    titles: [
      'Would stay again',
      'Excellent base for the city',
      'Spotless and well run',
      'Better than expected',
    ],
    positives: 2,
    negatives: 0,
  },
  {
    min: 7,
    titles: [
      'Good value for the area',
      'Solid choice',
      'Comfortable stay',
      'Pleasant and practical',
    ],
    positives: 1,
    negatives: 1,
  },
  {
    min: 5,
    titles: ['Fine for a short stay', 'Mixed experience', 'Okay, with caveats'],
    positives: 1,
    negatives: 1,
  },
  {
    min: 1,
    titles: ['Not for us', 'Disappointing', 'Would not book again'],
    positives: 0,
    negatives: 2,
  },
];

const POSITIVES = [
  'The bed was comfortable and the room stayed quiet at night.',
  'Check-in took a couple of minutes and the instructions were clear.',
  'Easy walk to public transport, with plenty of cafés nearby.',
  'Very clean, including the bathroom.',
  'They stored our bags after check-out at no charge.',
  'The neighbourhood felt safe walking back late.',
  'Good value compared with what we saw elsewhere in the area.',
  'Replies to messages were quick and helpful.',
  'Blackout curtains meant we slept well.',
  'The location made it easy to see the main sights on foot.',
] as const;

const NEGATIVES = [
  'The walls are thin and we could hear the corridor.',
  'Street noise carried on until late on Friday.',
  'Wi-Fi dropped out a few times in the evening.',
  'The room was smaller than we expected.',
  'The shower took a while to run hot.',
  'Towels were only changed on request.',
  'The final total was clear, but the deposit process could be explained better.',
  'Hard to find the entrance the first time.',
] as const;

const TRAVELLER_WEIGHTS: Readonly<Record<PropertyType, readonly Review['travellerType'][]>> = {
  hotel: ['couple', 'couple', 'business', 'business', 'solo', 'friends', 'family'],
  apartment: ['family', 'family', 'couple', 'friends', 'friends', 'business'],
  guesthouse: ['couple', 'couple', 'solo', 'friends', 'family'],
  hostel: ['solo', 'solo', 'solo', 'friends', 'friends', 'couple'],
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const pad = (n: number, width: number) => String(n).padStart(width, '0');

function cancellationPolicyFor(type: PropertyType, rng: Rng): CancellationPolicy {
  const freeShare = { hotel: 0.7, apartment: 0.5, guesthouse: 0.6, hostel: 0.6 }[type];
  if (!rng.chance(freeShare)) return { type: 'non-refundable' };
  const days = { hotel: [1, 2, 3, 7], apartment: [7, 14], guesthouse: [1, 2, 3], hostel: [1, 2] }[
    type
  ];
  return { type: 'free-cancellation', freeCancellationDaysBefore: rng.pick(days) };
}

function starRatingFor(type: PropertyType, rng: Rng): number | null {
  if (type !== 'hotel') return null;
  return rng.pick([2, 3, 3, 3, 3, 4, 4, 4, 5, 5]);
}

function amenitiesFor(
  type: PropertyType,
  city: CitySpec,
  stars: number | null,
  rooms: readonly RoomType[],
  rng: Rng,
): AmenityCode[] {
  const odds: AmenityOdds = { ...AMENITY_ODDS[type] };
  if (city.warm) {
    odds['air-conditioning'] = Math.min(1, (odds['air-conditioning'] ?? 0) + 0.3);
    if (type === 'hotel') odds.pool = 0.25;
  }
  if (stars !== null && stars >= 4) {
    odds.gym = 0.65;
    odds.spa = stars === 5 ? 0.6 : 0.2;
  }
  const result = new Set<AmenityCode>();
  for (const code of AMENITY_CODES) {
    if (code === 'family-rooms' || code === 'ev-charging') continue;
    if (rng.chance(odds[code] ?? 0)) result.add(code);
  }
  if (result.has('parking') && rng.chance(0.35)) result.add('ev-charging');
  // Derived, so the label is always true: some room sleeps four or more.
  if (rooms.some((r) => r.maxGuests >= 4)) result.add('family-rooms');
  return AMENITY_CODES.filter((code) => result.has(code));
}

function roomTypesFor(
  accommodationId: string,
  type: PropertyType,
  city: CitySpec,
  stars: number | null,
  rng: Rng,
): RoomType[] {
  const [core, ...optional] = ROOM_TEMPLATES[type];
  const count = rng.int(1, Math.min(3, optional.length));
  const chosen = [core!, ...rng.sample(optional, count)];
  chosen.sort((a, b) => a.rateFactor - b.rateFactor || a.name.localeCompare(b.name));
  const starFactor = stars === null ? 1 : 1 + 0.18 * (stars - 3);
  const propertyFactor = 0.9 + 0.2 * rng.next();
  return chosen.map((template, i) => ({
    id: `${accommodationId}-r${i + 1}`,
    accommodationId,
    name: template.name,
    description: template.description,
    maxGuests: template.maxGuests,
    bedConfiguration: template.bedConfiguration,
    sizeSqm: rng.int(template.sqm[0], template.sqm[1]),
    baseRateCents: Math.max(
      1_500,
      roundTo(
        BASE_RATE[type] * template.rateFactor * city.priceLevel * starFactor * propertyFactor,
        100,
      ),
    ),
    baseInventory: rng.int(template.inventory[0], template.inventory[1]),
  }));
}

function describe(
  type: PropertyType,
  neighbourhood: string,
  amenities: readonly AmenityCode[],
  rng: Rng,
): string {
  const minutes = rng.int(2, 12);
  const transport = rng.pick(['metro station', 'tram stop', 'bus stop']);
  const features: string[] = [];
  if (amenities.includes('kitchen'))
    features.push(type === 'hostel' ? 'a shared guest kitchen' : 'a fully equipped kitchen');
  if (amenities.includes('breakfast')) features.push('breakfast for an extra charge');
  if (amenities.includes('workspace')) features.push('a desk suitable for laptop work');
  if (amenities.includes('balcony')) features.push('balconies in some units');
  if (amenities.includes('wheelchair-accessible'))
    features.push('step-free access from the street');
  const featureText = features.length > 0 ? ` Offers ${features.slice(0, 3).join(', ')}.` : '';
  return `${TYPE_LABEL[type]} in ${neighbourhood}, ${minutes} minutes' walk from the nearest ${transport}.${featureText}`;
}

function reviewsFor(accommodationId: string, type: PropertyType, rng: Rng): Review[] {
  if (rng.chance(0.07)) return []; // new listings without reviews yet
  const count = rng.chance(0.25) ? rng.int(1, 5) : rng.int(6, 20);
  const quality = clamp(rng.normal(8.1, 0.6), 6.2, 9.6);
  const reviews: Review[] = [];
  for (let i = 0; i < count; i++) {
    const rating = clamp(Math.round(rng.normal(quality, 1.1)), 1, 10);
    const band = REVIEW_BANDS.find((b) => rating >= b.min)!;
    const sentences = [
      ...rng.sample(POSITIVES, band.positives),
      ...rng.sample(NEGATIVES, band.negatives),
    ];
    const monthsAgo = rng.int(1, 18);
    const anchorYear = Number(CATALOG_ANCHOR_DATE.slice(0, 4));
    const anchorMonth = Number(CATALOG_ANCHOR_DATE.slice(5, 7));
    const monthIndex = anchorYear * 12 + (anchorMonth - 1) - monthsAgo;
    const stayedIn = `${Math.floor(monthIndex / 12)}-${pad((monthIndex % 12) + 1, 2)}`;
    const nextMonthIndex = monthIndex + 1;
    const firstOfNextMonth = `${Math.floor(nextMonthIndex / 12)}-${pad((nextMonthIndex % 12) + 1, 2)}-01`;
    const published = addDays(firstOfNextMonth, rng.int(0, 20));
    reviews.push({
      id: `${accommodationId}-rv${pad(i + 1, 2)}`,
      accommodationId,
      reviewerFirstName: rng.pick(FIRST_NAMES),
      travellerType: rng.pick(TRAVELLER_WEIGHTS[type]),
      rating,
      title: rng.pick(band.titles),
      body: sentences.join(' '),
      stayedIn,
      publishedOn: published < CATALOG_ANCHOR_DATE ? published : CATALOG_ANCHOR_DATE,
    });
  }
  return reviews;
}

export function generateCatalog(seed: string = CATALOG_SEED): Catalog {
  const stems = createRng(`${seed}:names`).shuffle(NAME_STEMS);
  const catalog: Catalog = { destinations: [], accommodations: [], roomTypes: [], reviews: [] };
  const usedNames = new Set<string>();

  CITIES.forEach((city, cityIndex) => {
    catalog.destinations.push(city.destination);
    const types = createRng(`${seed}:${city.code}:mix`).shuffle(PROPERTY_MIX);
    types.forEach((type, i) => {
      const id = `${city.code}-${pad(i + 1, 3)}`;
      const rng = createRng(`${seed}:${id}`);
      const stem = stems[cityIndex * PROPERTIES_PER_CITY + i];
      if (stem === undefined) throw new Error('Not enough name stems');
      let name = rng.pick(NAME_PATTERNS[type])(stem);
      if (usedNames.has(name)) name = `${name} ${city.destination.name}`;
      usedNames.add(name);

      const stars = starRatingFor(type, rng);
      const neighbourhood = rng.pick(city.neighbourhoods);
      const rooms = roomTypesFor(id, type, city, stars, rng);
      const amenities = amenitiesFor(type, city, stars, rooms, rng);
      const reviews = reviewsFor(id, type, createRng(`${seed}:${id}:reviews`));
      const ratingSum = reviews.reduce((sum, r) => sum + r.rating, 0);
      const cleaningFeeCents =
        type === 'apartment'
          ? roundTo(rng.int(3_000, 6_500) * city.priceLevel, 500)
          : type === 'guesthouse' && rng.chance(0.5)
            ? roundTo(rng.int(1_000, 2_000), 500)
            : 0;

      const accommodation: Accommodation = {
        id,
        destinationId: city.destination.id,
        name,
        propertyType: type,
        starRating: stars,
        neighbourhood,
        description: describe(type, neighbourhood, amenities, rng),
        amenities,
        cancellationPolicy: cancellationPolicyFor(type, rng),
        cleaningFeeCents,
        checkInFrom: { hotel: '15:00', apartment: '16:00', guesthouse: '14:00', hostel: '14:00' }[
          type
        ],
        checkOutUntil: { hotel: '11:00', apartment: '10:00', guesthouse: '11:00', hostel: '10:00' }[
          type
        ],
        ratingAverage:
          reviews.length === 0 ? null : Math.round((ratingSum / reviews.length) * 10) / 10,
        reviewCount: reviews.length,
      };
      catalog.accommodations.push(accommodation);
      catalog.roomTypes.push(...rooms);
      catalog.reviews.push(...reviews);
    });
  });
  return catalog;
}

/** File name → exact file contents. One trailing newline, two-space indent. */
export function serializeCatalog(catalog: Catalog): Record<string, string> {
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  return {
    'destinations.json': json(catalog.destinations),
    'accommodations.json': json(catalog.accommodations),
    'room-types.json': json(catalog.roomTypes),
    'reviews.json': json(catalog.reviews),
  };
}
