/* Named residents of Cedar Valley for AfterSight v2.
 * Each resident is anchored to a real home or workplace tile on the 18x18 town grid.
 * Plain local-news voice — grounded, nuanced, never preachy.
 */

export const RESIDENT_DEFS = [
  {
    id: 'dale',
    name: 'Dale',
    job: 'long-haul trucker',
    situation: 'Runs overnight freight along the river highway.',
    status: 'staying',
    tile: [4, 11],
    fallbackRole: 'residential',
    placeFallback: 'Elmwood Duplex',
    tileRole: 'home',
    driftRole: 'worker',
    appearance: {
      outfit: '#2e5c8a',
      accent: '#d84d37',
      skin: '#f0c4a2',
      hair: '#5a4332',
      prop: 'trucker_cap',
    },
    newcomers: [
      {
        name: 'Ben',
        job: 'solar installer',
        situation: 'Moved into the Elmwood duplex with a flatbed of roof racks.',
      },
      {
        name: 'Carla',
        job: 'line mechanic',
        situation: 'Bought the Elmwood duplex after taking a county fleet job.',
      },
    ],
  },
  {
    id: 'rosa',
    name: 'Rosa',
    job: 'clinic nurse',
    situation: 'Covers triage and home check-ins at Valley Health Corner.',
    status: 'staying',
    tile: [9, 10],
    fallbackRole: 'clinic',
    placeFallback: 'Valley Clinic',
    tileRole: 'work',
    driftRole: 'clinic',
    appearance: {
      outfit: '#2896b5',
      accent: '#e0483e',
      skin: '#dba581',
      hair: '#352620',
      prop: 'nurse_cross',
    },
    newcomers: [
      {
        name: 'Nora',
        job: 'clinic nurse',
        situation: 'Took over the open nurse desk at Valley Health Corner.',
      },
      {
        name: 'Devon',
        job: 'nurse practitioner',
        situation: 'Relocated upriver to reopen full clinic hours.',
      },
    ],
  },
  {
    id: 'tessa',
    name: 'Tessa',
    job: 'valley farmer',
    situation: 'Works forty acres of bottomland peaches and winter wheat.',
    status: 'staying',
    tile: [16, 11],
    fallbackRole: 'farm_barn',
    placeFallback: 'Bottomland Farms',
    tileRole: 'work',
    driftRole: 'farm',
    appearance: {
      outfit: '#458547',
      accent: '#e8ca68',
      skin: '#ecc0a2',
      hair: '#784d2c',
      prop: 'straw_hat',
    },
    newcomers: [
      {
        name: 'Gabe',
        job: 'orchard tenant',
        situation: 'Leased the east-bank barn and replanted two rows of apples.',
      },
      {
        name: 'Hannah',
        job: 'market grower',
        situation: 'Reopened the bottomland barn with winter greens and bees.',
      },
    ],
  },
  {
    id: 'jaylen',
    name: 'Jaylen',
    job: 'high-school junior',
    situation: 'Rebuilds old bikes after class near Cedar Valley High.',
    status: 'staying',
    tile: [10, 11],
    fallbackRole: 'residential',
    placeFallback: 'Birch Ln. Family Home',
    tileRole: 'home',
    driftRole: 'youth',
    appearance: {
      outfit: '#a94438',
      accent: '#f0c24b',
      skin: '#8c5a3c',
      hair: '#241b18',
      prop: 'book',
    },
    newcomers: [
      {
        name: 'Maya',
        job: 'high-school sophomore',
        situation: 'Moved onto Birch Lane with her parents and joined shop class.',
      },
      {
        name: 'Eli',
        job: 'apprentice electrician',
        situation: 'Rented the Birch Lane house near the high school.',
      },
    ],
  },
  {
    id: 'mei',
    name: 'Mei',
    job: 'Main St. shop owner',
    situation: 'Opens her Main Street counter at six every morning.',
    status: 'staying',
    tile: [7, 7],
    fallbackRole: 'commercial',
    placeFallback: 'Main Street',
    tileRole: 'work',
    driftRole: 'shop',
    appearance: {
      outfit: '#c94c6d',
      accent: '#fff8ea',
      skin: '#f2ccb2',
      hair: '#242228',
      prop: 'apron',
    },
    newcomers: [
      {
        name: 'Sam',
        job: 'coffee roaster',
        situation: 'Leased the empty Main Street storefront with secondhand gear.',
      },
      {
        name: 'Lina',
        job: 'baker',
        situation: 'Reopened the Main Street counter with sourdough and lunch soup.',
      },
    ],
  },
  {
    id: 'priya',
    name: 'Priya',
    job: 'remote systems tech',
    situation: 'Maintains cloud servers from a spare room below Cedar Ridge.',
    status: 'staying',
    tile: [6, 4],
    fallbackRole: 'residential',
    placeFallback: 'Northside Block',
    tileRole: 'home',
    driftRole: 'tech',
    appearance: {
      outfit: '#6b4bb8',
      accent: '#63d0ff',
      skin: '#b87e55',
      hair: '#1f1b24',
      prop: 'laptop',
    },
    newcomers: [
      {
        name: 'Owen',
        job: 'fiber technician',
        situation: 'Bought the quiet Northside porch house below Cedar Ridge.',
      },
      {
        name: 'Anika',
        job: 'grid engineer',
        situation: 'Moved into Maple Ave. Porch House to work on valley substations.',
      },
    ],
  },
];

export const RESIDENT_DEF_BY_ID = Object.fromEntries(RESIDENT_DEFS.map((r) => [r.id, r]));

const NEWCOMER_OUTFITS = ['#2c7d7a', '#c96f32', '#526bb8', '#8a529c', '#3d8b58', '#b84b5c', '#9c7829'];
const NEWCOMER_ACCENTS = ['#f4c95d', '#68d2e8', '#f0825b', '#fff5e0', '#7ed9a4', '#d9a4ff'];
const NEWCOMER_SKINS = ['#f0c4a2', '#dba581', '#b87e55', '#8c5a3c', '#f2ccb2'];

function hashName(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function inferPropFromJob(job, fallbackProp) {
  const j = String(job || '').toLowerCase();
  if (/nurse|clinic|health|care/.test(j)) return 'nurse_cross';
  if (/farm|orchard|grower|agri/.test(j)) return 'straw_hat';
  if (/baker|coffee|shop|diner|counter|market/.test(j)) return 'apron';
  if (/tech|engineer|fiber|grid|server|compute/.test(j)) return 'laptop';
  if (/school|student|junior|sophomore|apprentice|teacher/.test(j)) return 'book';
  if (/truck|driver|solar|mechanic|fleet|crew|maker/.test(j)) return 'trucker_cap';
  return fallbackProp || 'trucker_cap';
}

export function getResidentAppearance(res) {
  if (!res) {
    return { outfit: '#3b7aa8', accent: '#f0c24b', skin: '#f0c4a2', hair: '#3b2d24', prop: 'trucker_cap' };
  }
  const def = RESIDENT_DEF_BY_ID[res.id];
  if (def && def.appearance && res.name === def.name) {
    return def.appearance;
  }
  const h = hashName(`${res.name || ''}:${res.id || ''}`);
  let outfit = NEWCOMER_OUTFITS[h % NEWCOMER_OUTFITS.length];
  if (def?.appearance && outfit === def.appearance.outfit) {
    outfit = NEWCOMER_OUTFITS[(h + 1) % NEWCOMER_OUTFITS.length];
  }
  return {
    outfit,
    accent: NEWCOMER_ACCENTS[(h >>> 4) % NEWCOMER_ACCENTS.length],
    skin: NEWCOMER_SKINS[(h >>> 8) % NEWCOMER_SKINS.length],
    hair: (h & 1) ? '#2f241f' : '#5e4432',
    prop: inferPropFromJob(res.job, def?.appearance?.prop),
  };
}
