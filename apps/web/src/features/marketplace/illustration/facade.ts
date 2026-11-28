import type { AccommodationSummary, AmenityCode, PropertyType } from '@stopover/contracts';
import { createRng, type Rng } from '@stopover/domain';

/**
 * Facade portraits: a front elevation of each property, drawn from a per-city style and the
 * property's own facts. Everything is derived from the stay id with a seeded generator, so a
 * stay always looks the same, on the server and in the browser.
 *
 * Facts that show up in the drawing (so it never contradicts the listing):
 * - property type: hotels are taller with a canopy, guesthouses smaller with window boxes,
 *   hostels have bikes outside;
 * - `balcony` adds balconies where the city style has none;
 * - `breakfast` adds a ground-floor awning;
 * - `wheelchair-accessible` draws a level entrance, otherwise two steps.
 */

export type FacadeInput = Pick<
  AccommodationSummary,
  'id' | 'destinationId' | 'propertyType' | 'amenities' | 'name'
>;

export type RoofKind =
  | 'step-gable'
  | 'bell-gable'
  | 'neck-gable'
  | 'mansard'
  | 'tiled-eave'
  | 'parapet'
  | 'cornice'
  | 'slate'
  | 'flat-solar';

export type WindowKind = 'tall' | 'square' | 'sliding';
export type BalconyKind = 'none' | 'each' | 'continuous' | 'slab';
export type WindowState = 'plain' | 'curtain' | 'shutters-open' | 'shutters-closed' | 'plant';

interface CityStyle {
  label: string;
  /** Building type in plain words, for the drawing's text alternative. */
  noun: string;
  sky: string;
  ground: string;
  walls: readonly { colour: string; name: string; tiles?: string }[];
  trim: string;
  doors: readonly string[];
  /** Shutters, awnings, canopies. */
  accents: readonly string[];
  glass: string;
  roofs: readonly RoofKind[];
  roofColour: string;
  window: WindowKind;
  balcony: BalconyKind;
  shutters: boolean;
  cornices: boolean;
  bays: readonly [number, number];
  floors: readonly [number, number];
  bayWidth: number;
  floorHeight: number;
}

const IRON = '#2a2f31';

export const CITY_STYLES: Readonly<Record<string, CityStyle>> = {
  amsterdam: {
    label: 'Amsterdam',
    noun: 'canal house',
    sky: '#dde6e9',
    ground: '#b9bebb',
    walls: [
      { colour: '#7a3b2e', name: 'red brick' },
      { colour: '#3f2c27', name: 'dark brick' },
      { colour: '#9a5236', name: 'brick' },
      { colour: '#a4733f', name: 'ochre brick' },
      { colour: '#e6e0d3', name: 'white-painted' },
    ],
    trim: '#f3f0e8',
    doors: ['#234a3a', '#1f2421', '#5e1f1f'],
    accents: ['#234a3a', '#7d2a24'],
    glass: '#2c3a3f',
    roofs: ['step-gable', 'bell-gable', 'neck-gable'],
    roofColour: '#3a3f42',
    window: 'tall',
    balcony: 'none',
    shutters: false,
    cornices: false,
    bays: [2, 3],
    floors: [4, 5],
    bayWidth: 25,
    floorHeight: 23,
  },
  athens: {
    label: 'Athens',
    noun: 'apartment block',
    sky: '#dbe8f0',
    ground: '#cfc8ba',
    walls: [
      { colour: '#eeece6', name: 'white' },
      { colour: '#e5dfd2', name: 'off-white' },
      { colour: '#d8d4cb', name: 'pale grey' },
      { colour: '#dccfb3', name: 'sand-coloured' },
    ],
    trim: '#c9c4b8',
    doors: ['#3a3f42', '#6b5a43'],
    accents: ['#3e7b5b', '#3c6e9c', '#c98a3e', '#8a6d4e'],
    glass: '#33454c',
    roofs: ['flat-solar'],
    roofColour: '#bdb7aa',
    window: 'sliding',
    balcony: 'slab',
    shutters: false,
    cornices: false,
    bays: [3, 4],
    floors: [5, 6],
    bayWidth: 29,
    floorHeight: 21,
  },
  barcelona: {
    label: 'Barcelona',
    noun: 'Eixample building',
    sky: '#dfe9ef',
    ground: '#c3c0b6',
    walls: [
      { colour: '#d8c29e', name: 'sandstone' },
      { colour: '#d4a798', name: 'rose' },
      { colour: '#dcbf88', name: 'pale ochre' },
      { colour: '#c8c0b2', name: 'grey stone' },
    ],
    trim: '#efe6d4',
    doors: ['#3b3530', '#2f4a44'],
    accents: ['#3f7f73', '#4a6b8a', '#7a8b4a'],
    glass: '#2f3d42',
    roofs: ['parapet'],
    roofColour: '#efe6d4',
    window: 'tall',
    balcony: 'each',
    shutters: true,
    cornices: true,
    bays: [3, 4],
    floors: [5, 6],
    bayWidth: 26,
    floorHeight: 22,
  },
  berlin: {
    label: 'Berlin',
    noun: 'Altbau',
    sky: '#dee4e7',
    ground: '#b6bab7',
    walls: [
      { colour: '#a9b59b', name: 'sage' },
      { colour: '#e2d49b', name: 'pale yellow' },
      { colour: '#a8b4bf', name: 'grey-blue' },
      { colour: '#d3b0a5', name: 'dusty pink' },
      { colour: '#e4dfd3', name: 'off-white' },
    ],
    trim: '#f0ede4',
    doors: ['#3d2f27', '#253a4a', '#2f3b30'],
    accents: ['#5b6b4b', '#7a4a3a'],
    glass: '#2d393d',
    roofs: ['cornice'],
    roofColour: '#5c6266',
    window: 'tall',
    balcony: 'none',
    shutters: false,
    cornices: true,
    bays: [4, 5],
    floors: [5, 5],
    bayWidth: 25,
    floorHeight: 22,
  },
  lisbon: {
    label: 'Lisbon',
    noun: 'townhouse',
    sky: '#dceaf3',
    ground: '#e3dfd4',
    walls: [
      { colour: '#e9eef5', name: 'blue-and-white tiled', tiles: '#3a66a3' },
      { colour: '#e4b94a', name: 'yellow' },
      { colour: '#d99a91', name: 'pink' },
      { colour: '#dfe9e4', name: 'green tiled', tiles: '#4f8a76' },
      { colour: '#ece8df', name: 'white' },
    ],
    trim: '#e6ddca',
    doors: ['#2b4c7e', '#5a3b2b', '#2f5a48'],
    accents: ['#2b4c7e', '#a0452d'],
    glass: '#2e3c44',
    roofs: ['tiled-eave'],
    roofColour: '#b4583b',
    window: 'tall',
    balcony: 'each',
    shutters: false,
    cornices: false,
    bays: [3, 4],
    floors: [3, 4],
    bayWidth: 26,
    floorHeight: 23,
  },
  paris: {
    label: 'Paris',
    noun: 'Haussmann building',
    sky: '#e0e6eb',
    ground: '#bec2c1',
    walls: [
      { colour: '#e6dcc8', name: 'limestone' },
      { colour: '#ddd1ba', name: 'cream stone' },
      { colour: '#e9e1d1', name: 'pale limestone' },
    ],
    trim: '#cdbfa5',
    doors: ['#29463b', '#263b57', '#2a2a2a'],
    accents: ['#8c2f2b', '#29463b', '#263b57'],
    glass: '#2c363b',
    roofs: ['mansard'],
    roofColour: '#7c8a95',
    window: 'tall',
    balcony: 'continuous',
    shutters: false,
    cornices: true,
    bays: [3, 5],
    floors: [5, 6],
    bayWidth: 25,
    floorHeight: 21,
  },
  rome: {
    label: 'Rome',
    noun: 'palazzo',
    sky: '#e3e8eb',
    ground: '#bcb5a8',
    walls: [
      { colour: '#d9a441', name: 'ochre' },
      { colour: '#c66a3c', name: 'burnt sienna' },
      { colour: '#b8553a', name: 'terracotta' },
      { colour: '#e6c57a', name: 'pale yellow' },
      { colour: '#a9472f', name: 'rust red' },
    ],
    trim: '#eadcbd',
    doors: ['#4a3426', '#2f3a2c'],
    accents: ['#3d5a3a', '#4b5f45'],
    glass: '#2f363a',
    roofs: ['tiled-eave'],
    roofColour: '#a64b30',
    window: 'square',
    balcony: 'none',
    shutters: true,
    cornices: false,
    bays: [3, 4],
    floors: [3, 5],
    bayWidth: 27,
    floorHeight: 23,
  },
  vienna: {
    label: 'Vienna',
    noun: 'Gründerzeit building',
    sky: '#dfe5e9',
    ground: '#bcbebb',
    walls: [
      { colour: '#e8c766', name: 'Schönbrunn yellow' },
      { colour: '#e9dec3', name: 'cream' },
      { colour: '#d6d4ce', name: 'pale grey' },
      { colour: '#dfb39a', name: 'salmon' },
    ],
    trim: '#f4f0e6',
    doors: ['#3b2a22', '#2d3d33'],
    accents: ['#6b2c2c', '#2d3d33'],
    glass: '#2c363a',
    roofs: ['slate'],
    roofColour: '#5b6268',
    window: 'tall',
    balcony: 'none',
    shutters: false,
    cornices: true,
    bays: [4, 5],
    floors: [4, 5],
    bayWidth: 25,
    floorHeight: 22,
  },
};

const FALLBACK_CITY = CITY_STYLES.berlin!;

export interface FacadeSpec {
  city: CityStyle;
  propertyType: PropertyType;
  wall: CityStyle['walls'][number];
  door: string;
  accent: string;
  roof: RoofKind;
  floors: number;
  bays: number;
  /** Bay index of the front door. */
  doorBay: number;
  balcony: BalconyKind;
  /** Upper floors only, top to bottom; `windows[f][b]`. */
  windows: WindowState[][];
  stepFree: boolean;
  breakfastAwning: boolean;
  /** Horizontal nudge so the street does not look stamped. */
  offset: number;
  neighbours: {
    left: { colour: string; floors: number };
    right: { colour: string; floors: number };
  };
}

function between(rng: Rng, [min, max]: readonly [number, number]): number {
  return rng.int(min, max);
}

/** Blends a hex colour toward another (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number): string {
  const parse = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  const channel = (x = 0, y = 0) =>
    Math.round(x + (y - x) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}

function has(input: FacadeInput, amenity: AmenityCode): boolean {
  return input.amenities.includes(amenity);
}

export function facadeSpec(input: FacadeInput): FacadeSpec {
  const city = CITY_STYLES[input.destinationId] ?? FALLBACK_CITY;
  const rng = createRng(`facade:${input.id}`);

  let floors = between(rng, city.floors);
  if (input.propertyType === 'hotel') floors = city.floors[1];
  if (input.propertyType === 'guesthouse') floors = Math.max(3, city.floors[0] - 1);
  const bays = between(rng, city.bays);

  let balcony = city.balcony;
  if (balcony === 'none' && has(input, 'balcony')) balcony = 'each';

  const windowStates: WindowState[] =
    city.shutters && city.window !== 'sliding'
      ? ['shutters-open', 'shutters-open', 'shutters-closed', 'curtain', 'plain']
      : ['plain', 'plain', 'curtain', 'curtain', 'plant'];
  const windows = Array.from({ length: floors - 1 }, () =>
    Array.from({ length: bays }, () => rng.pick(windowStates)),
  );

  const others = city.walls.filter((_, i) => i !== 0);
  const wall = rng.pick(city.walls);
  return {
    city,
    propertyType: input.propertyType,
    wall,
    door: rng.pick(city.doors),
    accent: rng.pick(city.accents),
    roof: rng.pick(city.roofs),
    floors,
    bays,
    doorBay: bays <= 2 ? 0 : rng.int(0, bays - 1),
    balcony,
    windows,
    stepFree: has(input, 'wheelchair-accessible'),
    breakfastAwning: has(input, 'breakfast'),
    offset: rng.int(-8, 8),
    neighbours: {
      left: {
        colour: rng.pick(others.length > 0 ? others : city.walls).colour,
        floors: between(rng, [Math.max(2, floors - 2), floors + 1]),
      },
      right: {
        colour: rng.pick(city.walls).colour,
        floors: between(rng, [Math.max(2, floors - 2), floors + 1]),
      },
    },
  };
}

const FLOOR_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

/** Text alternative for the drawing, e.g. "Drawing of a five-storey limestone Haussmann building". */
export function describeFacade(spec: FacadeSpec): string {
  const storeys = `${FLOOR_WORDS[spec.floors] ?? spec.floors}-storey`;
  const extras: string[] = [];
  if (spec.balcony !== 'none') extras.push('balconies');
  if (spec.breakfastAwning) extras.push('a café awning');
  if (spec.propertyType === 'hostel') extras.push('bikes outside');
  if (spec.propertyType === 'guesthouse') extras.push('window boxes');
  const tail = extras.length > 0 ? ` with ${joinList(extras)}` : '';
  return `Drawing of a ${storeys} ${spec.wall.name} ${spec.city.noun}${tail}`;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export { IRON };
