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
