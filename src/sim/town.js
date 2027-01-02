import { hash2 } from './rng.js';
import { computeVitality } from './state.js';

export const GRID_SIZE = 18;
export const WEST_CITY = 'Millhaven';
export const EAST_CITY = 'Fairview';

const HOUSE_NAMES = [
  'Cedar St. Bungalow', 'Maple Ave. Porch House', 'Sycamore Cottage', 'Elmwood Duplex',
  'Oak Ridge Home', 'Riverbend Cottage', 'Pine Hollow House', 'Birch Ln. Family Home',
  'Walnut St. Craftsman', 'Clover Ct. Cottage', 'Summit View Home', 'Mill Creek House',
  'Meadowbrook Duplex', 'West Creek Bungalow', 'Southside Porch Home', 'Willow Bend House',
];

const SHOP_NAMES = [
  'Riverfront Bakery', 'Morales Hardware', 'Cedar Valley Diner', 'Main St. Books',
  'Valley Coffee Roasters', 'Hometown Pharmacy', 'Twin Creeks Outfitters', 'Sunnyside Grocer',
  'Bluebird Bike & Repair', 'Corner Tailor', 'Greenhouse Florist', 'Old Mill Print Shop',
];

const FARM_NAMES = [
  'Cho Family Orchards', 'Bottomland Wheat Co-op', 'Riverbend Berry Farm',
  'South Meadow Dairy', 'Sycamore Heritage Acres', 'Cedar Creek Market Farm',
];

export function riverUForV(v) {
  return v <= 10 ? 14 : 15;
}

export function isRiverTile(u, v) {
  if (v === 11 && (u === 14 || u === 15)) return true;
  return u === riverUForV(v);
}

export function isRidgeTile(u, v) {
  return u >= 1 && u <= 3 && v >= 1 && v <= 3;
}

export function roadRingForTile(u, v) {
  if (u < 0 || v < 0 || u >= GRID_SIZE || v >= GRID_SIZE) return -1;

  // Ring 0: compact starter town roads (Day 1)
  if (v === 8 && u >= 0 && u <= GRID_SIZE - 1) return 0; // Main Street highway (edge to edge) + bridge
  if (u === 8 && v >= 5 && v <= 12) return 0; // Cross Avenue
  if (u === 5 && v >= 8 && v <= 12) return 0; // Mill Street (south of Main Street)
  if (u === 12 && v >= 5 && v <= 12) return 0; // River Road
  if (v === 5 && u >= 5 && u <= 12) return 0; // Oak Street
  if (v === 12 && u >= 5 && u <= 12) return 0; // Maple Street
  if (u === 4 && v >= 3 && v <= 8) return 0; // Ridge Road (north of Main Street)
  if (v === 3 && u === 3) return 0; // Ridge plateau gate

  // Ring 1: Northside & West Creek expansion roads
  if (u === 2 && v >= 5 && v <= 9) return 1; // West Creek Ave
  if (v === 5 && u >= 2 && u <= 4) return 1; // Oak St West
  if (v === 2 && u >= 4 && u <= 12) return 1; // Northside Blvd
  if ((u === 8 || u === 12) && v >= 2 && v <= 4) return 1;

  // Ring 2: South Meadows & Energy Meadow roads
  if (v === 15 && u >= 4 && u <= 12) return 2; // South Meadow Ave
  if ((u === 5 || u === 8 || u === 12) && v >= 13 && v <= 15) return 2;
  if (v === 12 && u >= 2 && u <= 4) return 2; // Maple St West
  if (v === 10 && u >= 1 && u <= 4) return 2; // Energy Meadow service lane

  // Ring 3: Riverfront & Farm access spurs
  if (u === 13 && (v === 12 || v === 15)) return 3; // Riverfront boardwalk & park access
  if (u === 2 && v === 13) return 3; // Southwest farm lane

  return -1;
}

// Intersection tiles take the name on the east–west blade.
function roadName(u, v) {
  if (v === 8) return 'Main Street';
  if (v === 5) return 'Oak Street';
  if (v === 12) return 'Maple Street';
  if (v === 2) return 'Northside Boulevard';
  if (v === 15) return 'South Meadow Avenue';
  if (v === 10 && u <= 4) return 'Energy Meadow Lane';
  if (u === 8) return 'Cross Avenue';
  if (u === 5) return 'Mill Street';
  if (u === 12) return 'River Road';
  if (u === 2) return v === 13 ? 'Farm Lane' : 'West Creek Avenue';
  return 'Ridge Road';
}

export function isRoadAtStage(u, v, roadStage = 0) {
  const ring = roadRingForTile(u, v);
  return ring >= 0 && ring <= roadStage;
}

export function isRoadTile(u, v, townOrStage = 0) {
  if (typeof townOrStage === 'number') {
    return isRoadAtStage(u, v, townOrStage);
  }
  if (townOrStage && typeof townOrStage.get === 'function') {
    const t = townOrStage.get(u, v);
    return Boolean(t && (t.kind === 'road' || t.kind === 'bridge'));
  }
  return isRoadAtStage(u, v, 0);
}

export function auditRoads(town, stage = null) {
  const isRoad = (u, v) => {
    const t = town.get(u, v);
    if (!t) return false;
    if (typeof stage === 'number') {
      return t.kind === 'bridge' || (t.plannedRoadRing >= 0 && t.plannedRoadRing <= stage);
    }
    return t.kind === 'road' || t.kind === 'bridge';
  };

  const roadTiles = [];
  for (let v = 0; v < GRID_SIZE; v++) {
    for (let u = 0; u < GRID_SIZE; u++) {
      if (isRoad(u, v)) roadTiles.push([u, v]);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const visited = new Set();
  let components = 0;
  for (const [su, sv] of roadTiles) {
    const startKey = `${su},${sv}`;
    if (visited.has(startKey)) continue;
    components++;
    const queue = [[su, sv]];
    visited.add(startKey);
    while (queue.length) {
      const [u, v] = queue.shift();
      for (const [du, dv] of dirs) {
        const nu = u + du;
        const nv = v + dv;
        const nk = `${nu},${nv}`;
        if (isRoad(nu, nv) && !visited.has(nk)) {
          visited.add(nk);
          queue.push([nu, nv]);
        }
      }
    }
  }

  const deadEnds = [];
  for (const [u, v] of roadTiles) {
    let roadNbrs = 0;
    let lotNbrs = 0;
    for (const [du, dv] of dirs) {
      const nu = u + du;
      const nv = v + dv;
      if (isRoad(nu, nv)) {
        roadNbrs++;
      } else {
        const nt = town.get(nu, nv);
        if (nt && (nt.lot != null || nt.kind === 'lot')) lotNbrs++;
      }
    }
    const onEdge = u === 0 || v === 0 || u === GRID_SIZE - 1 || v === GRID_SIZE - 1;
    if (roadNbrs === 0) {
      deadEnds.push({ u, v, reason: 'isolated' });
    } else if (roadNbrs === 1 && !onEdge && lotNbrs === 0) {
      deadEnds.push({ u, v, reason: 'dead-end' });
    }
  }

  const hRuns = [];
  for (let v = 0; v < GRID_SIZE; v++) {
    let u = 0;
    while (u < GRID_SIZE) {
      if (!isRoad(u, v)) {
        u++;
        continue;
      }
      let end = u;
      while (end + 1 < GRID_SIZE && isRoad(end + 1, v)) end++;
      if (end - u + 1 >= 4) hRuns.push({ axis: 'h', line: v, start: u, end });
      u = end + 1;
    }
  }
  const vRuns = [];
  for (let u = 0; u < GRID_SIZE; u++) {
    let v = 0;
    while (v < GRID_SIZE) {
      if (!isRoad(u, v)) {
        v++;
        continue;
      }
      let end = v;
      while (end + 1 < GRID_SIZE && isRoad(u, end + 1)) end++;
      if (end - v + 1 >= 4) vRuns.push({ axis: 'v', line: u, start: v, end });
      v = end + 1;
    }
  }

  const doubled = [];
  for (const runs of [hRuns, vRuns]) {
    for (let i = 0; i < runs.length; i++) {
      for (let j = i + 1; j < runs.length; j++) {
        const a = runs[i];
        const b = runs[j];
        if (Math.abs(a.line - b.line) === 1) {
          const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1;
          if (overlap >= 2) doubled.push({ a, b, overlap });
        }
      }
    }
  }

  const edgeToEdgeRuns = [...hRuns, ...vRuns].filter((r) => r.start === 0 && r.end === GRID_SIZE - 1);
  return { count: roadTiles.length, components, deadEnds, doubled, edgeToEdgeRuns };
}

export function createTown(seed = 202603) {
  const tiles = [];
  let houseIdx = 0;
  let shopIdx = 0;
  let farmIdx = 0;

  for (let v = 0; v < GRID_SIZE; v++) {
    for (let u = 0; u < GRID_SIZE; u++) {
      const s = hash2(u, v, seed);
      const river = isRiverTile(u, v);
      const roadRing = roadRingForTile(u, v);
      const ridge = isRidgeTile(u, v);

      let kind = 'grass';
      let elev = 0;
      let district = 'valley';
      let label = 'Valley Meadow';
      let owner = 'nature';
      let expansionRing = 0;
      let plannedRoadRing = roadRing;
      let lot = null;

      if (river && roadRing === 0) {
        kind = 'bridge';
        elev = 0;
        label = 'Main St. River Bridge';
        owner = 'town';
      } else if (river) {
        kind = 'water';
        elev = -0.35;
        label = 'Cedar River';
        owner = 'nature';
      } else if (roadRing === 0) {
        kind = 'road';
        elev = ridge ? 0.35 : 0;
        label = roadName(u, v);
        owner = 'town';
      } else if (roadRing > 0) {
        // Future expansion road — starts as open meadow / scattered trees!
        kind = s > 0.68 ? 'trees' : 'grass';
        elev = 0;
        expansionRing = roadRing;
        label = 'Open Valley Meadow';
      } else if (ridge) {
        elev = 0.55;
        district = 'ridge';
        if (u >= 1 && u <= 3 && v >= 1 && v <= 2) {
          kind = 'lot';
          lot = {
            role: 'tech_plateau',
            slotIndex: (u - 1) + (v - 1) * 3,
            level: 0,
            condition: 'good',
            owner: 'nature',
            archetype: 'woods',
            solar: false,
            cooling: 'none',
            power: 'none',
            seed: s,
            label: 'Cedar Ridge Overlook',
            statusText: 'Wooded ridge above the valley',
          };
        } else {
          kind = 'trees';
          label = 'Cedar Ridge Pines';
        }
      } else if (u >= 1 && u <= 3 && v === 11) {
        // South-West Energy Meadow (Solar Microgrid + Batteries / Gas Peaker / Diesel Yard)
        kind = 'lot';
        district = 'energy';
        lot = {
          role: 'energy_site',
          slotIndex: u - 1,
          level: 0,
          condition: 'good',
          owner: 'nature',
          archetype: 'meadow',
          seed: s,
          label: 'South Ridge Meadow',
          statusText: 'Open sunny pasture near the valley substation',
        };
      } else if (u >= 9 && u <= 10 && v >= 6 && v <= 7) {
        // Town Square & Civic Parcel
        kind = 'lot';
        district = 'square';
        lot = {
          role: 'civic_square',
          slotIndex: (u - 9) + (v - 6) * 2,
          level: 1,
          condition: 'good',
          owner: 'town',
          archetype: 'town_hall',
          solar: false,
          seed: s,
          label: u === 9 && v === 6 ? 'Cedar Valley Town Hall' : 'Town Square Commons',
          statusText: 'Quiet public green at the center of town',
        };
      } else if (u >= 6 && u <= 7 && v === 6) {
        // Old Rail Shed / Co-op Compute Commons
        kind = 'lot';
        district = 'commons';
        lot = {
          role: 'coop_site',
          slotIndex: u - 6,
          level: 1,
          condition: 'worn',
          owner: 'town',
          archetype: 'rail_shed',
          solar: false,
          seed: s,
          label: u === 6 ? 'Old Rail Shed' : 'Rail Depot Yard',
          statusText: 'Town-owned brick shed waiting for a new purpose',
        };
      } else if (u >= 9 && u <= 10 && v >= 9 && v <= 10) {
        // School & Health/Park Corner
        kind = 'lot';
        district = 'civic';
        const isSchool = v === 9;
        lot = {
          role: isSchool ? 'school' : 'clinic',
          slotIndex: u - 9,
          level: isSchool ? 2 : 1,
          condition: 'good',
          owner: 'town',
          archetype: isSchool ? 'school_base' : 'clinic_small',
          solar: false,
          seed: s,
          label: isSchool ? 'Cedar Valley High School' : 'Valley Health Corner',
          statusText: isSchool ? 'Public school · 900 students' : 'Small town health corner',
        };
      } else if (u >= 6 && u <= 7 && v === 13) {
        // Mill St. Industrial / Robot Depot / Makers Guild / Warehouses
        kind = 'lot';
        district = 'industrial';
        lot = {
          role: 'depot',
          slotIndex: u - 6,
          level: 1,
          condition: 'worn',
          owner: 'resident',
          archetype: 'machine_shop',
          solar: false,
          seed: s,
          label: 'Mill St. Machine Shop',
          statusText: 'Local fabrication & repair bay',
        };
      } else if ((u >= 16 && v >= 2 && v <= 15 && v !== 8) || (u >= 1 && u <= 3 && v >= 14 && v <= 16)) {
        // East bank & SW bottomland farms
        kind = 'lot';
        district = 'farm';
        const isBarn = (u === 16 && (v === 4 || v === 11)) || (u === 2 && v === 15);
        lot = {
          role: isBarn ? 'farm_barn' : 'farm_field',
          slotIndex: farmIdx,
          level: 2,
          condition: 'good',
          owner: 'resident',
          archetype: isBarn ? 'barn' : 'field',
          greenhouse: false,
          seed: s,
          label: FARM_NAMES[farmIdx % FARM_NAMES.length],
          statusText: 'Family valley farmland',
        };
        farmIdx++;
      } else if ((u === 14 && v >= 12 && v <= 15) || (u === 15 && v >= 5 && v <= 7)) {
        // Riverfront strip (starts as quiet grassy bank; becomes Wetland Boardwalk Park or Riverfront Arts/Science Pavilion)
        kind = 'lot';
        district = 'riverfront';
        lot = {
          role: 'wetland_bank',
          slotIndex: u === 14 ? v : v + 20,
          level: 0,
          condition: 'good',
          owner: 'nature',
          archetype: 'bank',
          seed: s,
          label: 'Cedar Riverbank',
          statusText: 'Grassy shoreline along Cedar River',
        };
      } else if (
        (v === 7 || v === 9) &&
        ((u >= 6 && u <= 7) || u === 11 || (u >= 3 && u <= 4) || u === 13)
      ) {
        // Main Street Commercial Strip (core lots active Day 1, west/river lots expand over time)
        const isCore = (u === 6 || u === 7 || u === 11);
        const ring = isCore ? 0 : (u === 3 || u === 4) ? 1 : 2;
        const startsEmpty = ring > 0 || (u === 11 && v === 9);
        kind = 'lot';
        district = 'main_street';
        expansionRing = ring;
        lot = {
          role: 'commercial',
          slotIndex: shopIdx,
          expansionRing: ring,
          startsEmpty,
          level: startsEmpty ? 0 : 1,
          condition: startsEmpty ? 'empty' : 'good',
          owner: startsEmpty ? 'nature' : 'resident',
          archetype: startsEmpty ? 'meadow' : 'shop',
          solar: false,
          awning: shopIdx % 4,
          seed: s,
          label: startsEmpty ? 'Open Main St. Lot' : SHOP_NAMES[shopIdx % SHOP_NAMES.length],
          statusText: startsEmpty ? 'Unbuilt grassy lot along Main Street' : 'Locally owned shop on Main Street',
        };
        shopIdx++;
      } else if (
        u >= 1 && u <= 13 && v >= 1 && v <= 16 &&
        !(u <= 4 && v <= 4) &&
        !(u <= 3 && v >= 10 && v <= 13)
      ) {
        // Residential parcels — Core (Ring 0) built Day 1; Outer Rings (1, 2, 3) start as open meadow/woods!
        let ring = 3;
        if (u >= 5 && u <= 11 && v >= 6 && v <= 11) {
          ring = 0;
        } else if ((u >= 5 && u <= 11 && v === 4) || (u === 4 && v >= 10 && v <= 11)) {
          ring = 0;
        } else if ((u >= 5 && u <= 12 && v === 3) || (u >= 1 && u <= 3 && v >= 5 && v <= 9)) {
          ring = 1;
        } else if ((u >= 4 && u <= 12 && v >= 13 && v <= 14) || (u === 13 && (v === 2 || v === 3 || v === 13 || v === 14))) {
          ring = 2;
        } else {
          ring = 3;
        }

        // Keep a few natural neighborhood tree groves in outer rings
        if (ring > 0 && s > 0.88) {
          kind = 'trees';
          label = 'Valley Oak Grove';
        } else {
          // Even in Ring 0, leave ~3 open infill lots on Day 1 so growth is visible immediately
          const startsEmpty = ring > 0 || s > 0.82;
          kind = 'lot';
          district = 'residential';
          expansionRing = ring;
          lot = {
            role: 'residential',
            slotIndex: houseIdx,
            expansionRing: ring,
            startsEmpty,
            level: startsEmpty ? 0 : 1,
            condition: startsEmpty ? 'empty' : 'good',
            owner: startsEmpty ? 'nature' : 'resident',
            archetype: startsEmpty ? 'meadow' : 'cottage',
            solar: false,
            garden: !startsEmpty && s > 0.45,
            seed: s,
            label: startsEmpty ? 'Meadow Parcel' : HOUSE_NAMES[houseIdx % HOUSE_NAMES.length],
            statusText: startsEmpty ? 'Open valley meadow ready to plat as the town grows' : 'Modest starter valley cottage',
          };
          houseIdx++;
        }
      } else {
        kind = s > 0.35 ? 'trees' : 'grass';
        elev = u <= 4 && v <= 4 ? 0.35 : 0;
        label = 'Valley Edge Woods';
      }

      tiles.push({
        u,
        v,
        kind,
        elev,
        district,
        label,
        owner,
        expansionRing,
        plannedRoadRing,
        seed: s,
        lot,
      });
    }
  }

  return {
    size: GRID_SIZE,
    tiles,
    get(u, v) {
      if (u < 0 || v < 0 || u >= GRID_SIZE || v >= GRID_SIZE) return null;
      return tiles[v * GRID_SIZE + u];
    },
  };
}

function getLotSignature(lot) {
  return `${lot.role}:${lot.archetype}:${lot.level}:${lot.owner}:${lot.pharmacyAnnex ? 'rx' : ''}:${lot.medicDronePad || ''}:${lot.climateSolar ? 'cs' : ''}:${lot.gridExport || ''}:${lot.centuryArch ? 'ct' : ''}:${lot.irrigated ? 'ir' : ''}:${lot.wildflowers ? 'wf' : ''}:${lot.pollinatorHives ? 'ph' : ''}:${lot.condition === 'ruin' || lot.condition === 'vacant_weeds' ? lot.condition : 'ok'}`;
}

export function tickConstruction(state) {
  if (!state.tileMeta) state.tileMeta = {};
  for (const meta of Object.values(state.tileMeta)) {
    if (meta.buildMonthsLeft > 0) {
      meta.buildMonthsLeft -= 1;
      if (meta.buildMonthsLeft === 0) {
        meta.phase = 'done';
        meta.justFinishedMonth = state.month;
      }
    }
  }
}

export function evolveTown(town, state, opts = {}) {
  const isInit = Boolean(opts.isInit);
  const f = state.forces;
  const flags = state.flags;
  const vitality = computeVitality(state);
  const milestone = state.highestMilestone;
  if (!state.tileMeta) state.tileMeta = {};

  // 1. Determine dynamic road expansion stage (only expands when population / choices justify it; never shrinks roads once paved)
  const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
  const fiscalFreeze = treasury <= -10 || Boolean(flags.austerityActive);
  let targetRoadStage = state.roadStage || 0;
  if (!fiscalFreeze) {
    if (
      state.population >= 12350 ||
      flags.landTrust ||
      flags.luxurySubdivisions ||
      flags.solarCoop ||
      (state.decisionsMade >= 3 && vitality >= 56)
    ) {
      targetRoadStage = Math.max(targetRoadStage, 1);
    }
    if (
      state.population >= 15000 ||
      milestone >= 1 ||
      flags.landTrust ||
      flags.luxurySubdivisions ||
      (state.decisionsMade >= 7 && vitality >= 62)
    ) {
      targetRoadStage = Math.max(targetRoadStage, 2);
    }
    if (state.population >= 18600 || milestone >= 2 || (state.decisionsMade >= 12 && vitality >= 68)) {
      targetRoadStage = Math.max(targetRoadStage, 3);
    }
  }

  const changedSpots = [];
  const prevRoadStage = state.roadStage || 0;
  state.roadStage = targetRoadStage;

  // Pave any newly unlocked expansion roads
  const roadNotes = [];
  if (flags.corpStreets) roadNotes.push('Corporate-managed sensor poles');
  else if (flags.muniFiber) roadNotes.push('Public open municipal fiber');
  if (flags.shuttleCoop) roadNotes.push('Co-op electric shuttle route');
  else if (flags.corpRobotaxis) roadNotes.push('Corporate robotaxi corridor');
  if (flags.streetCanopy) roadNotes.push('Shaded oak canopy');
  if (flags.carFreeMainSt) roadNotes.push('Weekend pedestrian promenade');
  if (flags.darkSky) roadNotes.push('Dark-sky shielded amber lamps');
  const roadStatus = roadNotes.length ? roadNotes.join(' · ') : 'Cedar Valley public street';

  let roadsCount = 0;
  for (const tile of town.tiles) {
    if (tile.plannedRoadRing >= 0 && tile.plannedRoadRing <= targetRoadStage && tile.kind !== 'bridge') {
      if (tile.kind !== 'road') {
        tile.kind = 'road';
        tile.owner = 'town';
        tile.label = roadName(tile.u, tile.v);
        if (!isInit && tile.plannedRoadRing > prevRoadStage) {
          changedSpots.push({ u: tile.u, v: tile.v, priority: 2, tone: 'growth', label: 'New roads platted' });
        }
      }
      tile.statusText = roadStatus;
      roadsCount++;
    } else if (tile.kind === 'bridge') {
      tile.statusText = roadNotes.length ? `River crossing · ${roadStatus}` : 'Main Street crossing over Cedar River';
      roadsCount++;
    }
  }

  const hasKeystone = Boolean(flags.dcApproved);
  const hasKeystoneExpansion = Boolean(flags.keystoneExpanded);
  const hasCoopCompute = Boolean(flags.coopCompute);
  const hasCoopSmall = Boolean(flags.coopComputeSmall);
  const hasCoopRobots = Boolean(flags.robotCrewsCoop);
  const hasCorpRobots = Boolean(flags.robotCrewsCorp);
  const hasSolarCoop = Boolean(flags.solarCoop);
  const hasDividend = Boolean(flags.dividendActive || flags.kidsTrust);
  const hasLandTrust = Boolean(flags.landTrust);
  const hasLuxurySub = Boolean(flags.luxurySubdivisions);
  const hasCivicHall = Boolean(flags.civicHall);
  const hasCorpEvent = Boolean(flags.corpEventCenter);
  const hasStorage = Boolean(flags.storageUnits);
  const hasHybridClinic = Boolean(flags.hybridClinic);
  const hasAiOnlyClinic = Boolean(flags.aiOnlyClinic);
  const hasParks = Boolean(flags.parksAndSports);
  const hasAgriCoop = Boolean(flags.agriCoop);
  const hasCoopMarket = Boolean(flags.coopMarket);
  const hasLuxuryLofts = Boolean(flags.luxuryLofts);
  const hasChains = Boolean(flags.franchiseChains);
  const hasMakers = Boolean(flags.makersGuild);
  const hasWarehouses = Boolean(flags.corpWarehouses);
  const hasWetlands = Boolean(flags.wetlandsRestored);
  const hasEnterpriseTowers = Boolean(flags.enterpriseTowers);

  const thriveScore = (vitality - 36) / 54;
  const decayPressure = Math.max(0, (55 - vitality) / 44);
  const solarFraction = hasSolarCoop
    ? Math.min(0.88, 0.48 + f.localOwnership * 0.005)
    : Math.max(0, (f.localOwnership - 28) * 0.01);

  // Growth fraction determines how many expansion lots fill in with new buildings!
  const growthFill = Math.max(0, Math.min(1, (state.population - 11400) / 14500 + (vitality - 52) / 95));

  const summary = {
    roadsCount,
    activeBuildings: 0,
    landmarksBuilt: 0,
    underConstruction: 0,
    demolishedOrEmpty: 0,
    housesTotal: 0,
    housesVibrant: 0,
    housesBoarded: 0,
    shopsTotal: 0,
    shopsVibrant: 0,
    shopsShuttered: 0,
    solarRoofs: 0,
    buildingsUpgraded: 0,
    plattedNewLots: 0,
  };
  let landTrustLandmarkCounted = false;

  const leftResidentByTile = new Map();
  for (const res of state.residents || []) {
    if (res && res.status === 'left' && typeof res.u === 'number' && typeof res.v === 'number') {
      leftResidentByTile.set(`${res.u},${res.v}`, res);
    }
  }

  for (const tile of town.tiles) {
    const lot = tile.lot;
    if (!lot) continue;

    const key = `${tile.u},${tile.v}`;
    const prevMeta = state.tileMeta[key];
    lot.residentVacant = false;
    lot.pharmacyAnnex = false;
    lot.medicDronePad = null;
    lot.climateSolar = false;
    lot.gridExport = null;
    lot.centuryArch = false;
    lot.irrigated = false;
    lot.wildflowers = false;
    lot.pollinatorHives = false;
    let spotPriority = 1;
    let spotTone = 'growth';
    let spotLabel = '';

    if (lot.role === 'tech_plateau') {
      if (flags.ridgeObservatory && lot.slotIndex === 5) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'ridge_observatory';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.cooling = 'none';
        lot.power = 'solar';
        lot.label = 'Cedar Ridge Public Observatory';
        lot.statusText = 'Dark-sky community dome & student astronomy lawn overlooking Cedar Valley';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Ridge Observatory';
      } else if ((flags.geothermalVault || flags.geothermalGasVault) && lot.slotIndex === 4) {
        if (flags.geothermalVault) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'geothermal_vault';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.cooling = 'closed';
          lot.power = 'geothermal';
          lot.label = 'Cedar Ridge Geothermal Science Vault';
          lot.statusText = 'Closed-loop deep-rock geothermal & dry cooling · open climate & medical racks';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Geothermal Science Vault';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'geothermal_gas_vault';
          lot.condition = 'smoky';
          lot.solar = false;
          lot.cooling = 'river';
          lot.power = 'gas';
          lot.label = 'Ridge Gas-Turbine Data Vault';
          lot.statusText = 'Fast-tracked evaporative cooling towers & gas-turbine backup stacks';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Gas-Turbine Vault';
        }
      } else if ((flags.hubSolarAnnex || flags.hubEvapAnnex) && lot.slotIndex === 3) {
        if (flags.hubSolarAnnex) {
          lot.level = 2;
          lot.owner = 'shared';
          lot.archetype = 'inference_solar_hub';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.cooling = 'closed';
          lot.power = 'solar';
          lot.noiseCapped = Boolean(flags.noiseCapped);
          lot.label = 'Cedar Ridge Solar Inference Hub';
          lot.statusText = '15 MW closed-loop dry cooling on solar + batteries · 12% local share';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Solar Inference Hub';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'inference_evap_hub';
          lot.condition = 'active';
          lot.solar = false;
          lot.cooling = 'river';
          lot.power = 'grid';
          lot.noiseCapped = Boolean(flags.noiseCapped);
          lot.label = 'Cedar Ridge Evaporative Inference Annex';
          lot.statusText = '15 MW evaporative river-cooled racks on grid power · draws valley wells';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Evaporative Inference Annex';
        }
      } else if ((flags.districtHeatHub || flags.evapMaterialsAnnex) && lot.slotIndex === 2) {
        if (flags.districtHeatHub) {
          lot.level = 2;
          lot.owner = 'shared';
          lot.archetype = 'district_heat_hub';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.cooling = 'closed';
          lot.power = 'solar';
          lot.noiseCapped = Boolean(flags.noiseCapped);
          lot.label = 'Materials-AI District-Heat Hall';
          lot.statusText = '20 MW closed-loop solar + battery racks · insulated copper loop warms town homes';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'District-Heat AI Hall';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'evap_materials_annex';
          lot.condition = 'smoky';
          lot.solar = false;
          lot.cooling = 'river';
          lot.power = 'gas';
          lot.noiseCapped = Boolean(flags.noiseCapped);
          lot.label = 'Evaporative Materials-AI Annex';
          lot.statusText = '20 MW river-cooled racks on gas peakers · heavy steam & ridge exhaust';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Evaporative Materials Annex';
        }
      } else if (hasKeystone) {
        const expandedSlots = hasKeystoneExpansion ? 6 : 4;
        if (lot.slotIndex < expandedSlots) {
          lot.level = hasKeystoneExpansion ? 3 : 2;
          lot.owner = flags.equityDeal ? 'shared' : 'keystone';
          lot.cooling = flags.dcClosedLoop ? 'closed' : 'river';
          lot.power = flags.dcSolarPowered ? 'solar' : 'gas';
          lot.noiseCapped = Boolean(flags.noiseCapped);
          lot.archetype = `${lot.owner}_${lot.cooling}_${lot.power}`;
          lot.condition = flags.dcGasTurbines ? 'smoky' : 'active';
          const isMeridian = Boolean(flags.meridianOnRidge && !flags.keystoneOnRidge);
          const corpName = isMeridian ? 'Meridian' : 'Keystone';
          lot.label = flags.equityDeal
            ? 'Cedar Ridge Compute Campus (Shared)'
            : `${corpName} Compute Campus`;
          const coolStr = flags.dcClosedLoop ? 'Closed-loop cooled' : 'Evaporative river cooling';
          const pwrStr = flags.dcSolarPowered ? 'Solar microgrid' : 'Gas turbines humming';
          const ownStr = flags.equityDeal ? 'Town holds equity stake' : `100% ${corpName}-owned`;
          const bermStr = flags.noiseCapped ? ' · 55 dB acoustic berm' : '';
          lot.statusText = `${ownStr} · ${coolStr} · ${pwrStr}${bermStr}`;
          summary.activeBuildings++;
          if (lot.slotIndex === 0) summary.landmarksBuilt++;
          spotPriority = 10;
          spotTone = flags.equityDeal ? 'coop' : 'corp';
          spotLabel = flags.equityDeal ? 'Shared Compute Campus' : `${corpName} Campus`;
        } else {
          lot.level = 0;
          lot.owner = 'nature';
          lot.archetype = 'woods';
          lot.label = 'Cedar Ridge Buffer Woods';
          lot.statusText = 'Protected treeline between campus and town';
        }
      } else {
        lot.level = 0;
        lot.owner = 'nature';
        lot.archetype = 'woods';
        lot.cooling = 'none';
        lot.power = 'none';
        lot.label = flags.ridgePreserve
          ? 'Cedar Ridge Woodland Preserve'
          : flags.keystoneLeft
            ? 'Cedar Ridge Preserve'
            : 'Cedar Ridge Overlook';
        lot.statusText = flags.ridgePreserve
          ? 'Permanently protected hillside forest above Cedar Valley'
          : flags.keystoneLeft
            ? 'Keystone walked away · wooded hillside stays untouched'
            : 'Proposed ridge site overlooking the valley';
      }
    } else if (lot.role === 'energy_site') {
      if (lot.slotIndex === 0 && (flags.solarHydroCommons || flags.evapResearchAnnex)) {
        if (flags.solarHydroCommons) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'research_solar_hub';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.cooling = 'closed';
          lot.power = 'solar';
          lot.label = 'South Ridge Rainwater-Solar Research Hub';
          lot.statusText = '25 MW closed-loop rainwater cisterns & solar iron-air batteries · 20% town stake';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'South Ridge Research Hub';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'evap_research_annex';
          lot.condition = 'smoky';
          lot.solar = false;
          lot.cooling = 'river';
          lot.power = 'gas';
          lot.label = 'South Ridge Evaporative Research Annex';
          lot.statusText = '25 MW evaporative river-cooled racks on gas peakers · heavy summer draw';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Evaporative Research Annex';
        }
      } else if (lot.slotIndex === 2 && (flags.seasonalBatteryDome || flags.corpBatteryYard)) {
        if (flags.seasonalBatteryDome) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'battery_dome';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Iron-Air Seasonal Battery Dome';
          lot.statusText = 'Town-owned multi-day iron-air storage · holds July sun for January freezes';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Iron-Air Battery Dome';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'corp_battery_yard';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Utility Battery Lease Yard';
          lot.statusText = 'Out-of-county battery operator · winter peak rates set remotely';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Utility Battery Yard';
        }
      } else if (flags.dieselEmergency && (!hasSolarCoop || lot.slotIndex === 0)) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'diesel_yard';
        lot.condition = 'smoky';
        lot.label = 'Emergency Diesel Generator Yard';
        lot.statusText = 'Temporary containerized diesel gensets · heavy exhaust & drone';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'warn';
        spotLabel = 'Diesel Generators';
      } else if (hasSolarCoop) {
        const hasGridExport = lot.slotIndex === 1 && Boolean(flags.regionalSolidarity || flags.gridExportProfit);
        lot.level = 2;
        lot.owner = hasGridExport && !flags.regionalSolidarity ? 'shared' : 'coop';
        lot.archetype = hasGridExport ? 'solar_interconnect' : 'solar_field';
        lot.condition = 'vibrant';
        lot.solar = true;
        if (hasGridExport) {
          lot.gridExport = flags.regionalSolidarity ? 'solidarity' : 'market';
          lot.label = flags.regionalSolidarity
            ? 'Mutual-Aid Grid Interconnect'
            : 'Regional Power Export Substation';
          lot.statusText = flags.regionalSolidarity
            ? 'Three-town solar mutual-aid link · sharing surplus noon power at cost'
            : 'High-voltage export link · selling surplus solar at peak regional rates';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = flags.regionalSolidarity ? 'coop' : 'corp';
          spotLabel = flags.regionalSolidarity ? 'Mutual-Aid Grid Link' : 'Grid Export Substation';
        } else {
          lot.label = lot.slotIndex === 2 ? 'Town Megapack Battery Bank' : 'Municipal Solar Microgrid Field';
          lot.statusText = 'Resident-owned solar arrays + grid-scale battery storage';
          summary.activeBuildings++;
          summary.solarRoofs++;
          if (lot.slotIndex === 0 || (flags.dieselEmergency && lot.slotIndex === 1)) summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Solar Microgrid & Batteries';
        }
      } else if (flags.gasUtilityLock) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'gas_peaker';
        lot.condition = 'smoky';
        lot.label = 'Valley Natural Gas Peaker';
        lot.statusText = '15-year utility gas turbines · rising bills & haze';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'corp';
        spotLabel = 'Gas Peaker Station';
      } else {
        lot.level = 0;
        lot.owner = 'nature';
        lot.archetype = 'meadow';
        lot.condition = 'good';
        lot.label = 'South Ridge Meadow';
        lot.statusText = 'Open sunny pasture near the valley substation';
      }
    } else if (lot.role === 'coop_site') {
      if (flags.botLibrary && lot.slotIndex === 1) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'bot_library';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.label = 'Town Bot Lending Shed';
        lot.statusText = 'Library-card yard, pruning & heavy-lift bots charging in shared bays';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Bot Lending Shed';
      } else if (flags.civicExchange && lot.slotIndex === 0) {
        const leased = flags.civicLease;
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = leased ? 'keystone' : 'coop';
        lot.archetype = 'coop_commons';
        lot.condition = vitality >= 48 ? 'vibrant' : 'good';
        lot.solar = true;
        lot.label = leased ? 'Cedar Cloud Exchange' : 'Valley AI Exchange';
        lot.statusText = leased
          ? 'A private operator pays the town guaranteed rent for the exchange.'
          : 'The valley earns the trading profits and covers debt payments when orders fall.';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 10;
        spotTone = leased ? 'corp' : 'coop';
        spotLabel = lot.label;
      } else if (hasCoopCompute) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'coop';
        lot.archetype = 'coop_commons';
        lot.condition = vitality >= 48 ? 'vibrant' : 'good';
        lot.solar = true;
        lot.label = 'Valley Co-op Compute Commons';
        const botShedNote = flags.botLibrary ? ' · shared Bot Lending Shed' : '';
        lot.statusText = (hasDividend
          ? 'Resident-owned AI hall · paying monthly Valley Dividends'
          : 'Resident-owned compute hall · open models & local tools') + botShedNote;
        summary.activeBuildings++;
        summary.solarRoofs++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 10;
        spotTone = 'coop';
        spotLabel = 'Co-op Compute Hall';
      } else if (hasCoopSmall) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'coop_annex';
        lot.condition = 'good';
        lot.solar = hasSolarCoop;
        lot.label = 'Library Compute Annex';
        lot.statusText = 'Modest town-run AI racks & public terminals';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = 'Library Compute Annex';
      } else if (vitality < 30) {
        lot.level = 0;
        lot.owner = 'vacant';
        lot.archetype = 'ruin';
        lot.condition = 'ruin';
        lot.label = 'Collapsed Rail Shed';
        lot.statusText = 'Abandoned brick walls & weeds';
        summary.demolishedOrEmpty++;
      } else if (vitality < 45) {
        lot.level = 1;
        lot.owner = 'vacant';
        lot.archetype = 'rail_shed';
        lot.condition = 'boarded';
        lot.label = 'Shuttered Rail Shed';
        lot.statusText = 'Empty brick depot · boarded doors';
        summary.activeBuildings++;
      } else {
        lot.level = 1;
        lot.owner = 'town';
        lot.archetype = 'rail_shed';
        lot.condition = 'worn';
        lot.label = 'Old Rail Shed';
        lot.statusText = 'Town-owned depot awaiting community investment';
        summary.activeBuildings++;
      }
    } else if (lot.role === 'depot') {
      const hasMakerBay = Boolean(hasMakers || flags.microfactoryCoop);
      const hasLightsOut = Boolean(flags.lightsOutFactory);
      // Split Mill St. depot (slot 0 & slot 1) so Makers Guild / Microfactory / Lights-Out Factory stay visible beside Robot Yards
      const showMakerOnThisSlot = hasMakerBay && (lot.slotIndex === 1 || (!hasCoopRobots && !hasWarehouses && !hasCorpRobots));
      const showLightsOutOnThisSlot = hasLightsOut && !showMakerOnThisSlot && (lot.slotIndex === 1 || (!hasCoopRobots && !hasWarehouses && !hasCorpRobots));

      if (showMakerOnThisSlot) {
        const isMicroOnly = Boolean(flags.microfactoryCoop && !hasMakers);
        const isBothMakers = Boolean(flags.microfactoryCoop && hasMakers);
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'coop';
        lot.archetype = 'makers_guild';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.label = isBothMakers
          ? 'Makers Guild & Microfactory'
          : isMicroOnly
            ? 'Mill St. Maker Microfactory'
            : 'Civic Makers & Repair Guild';
        lot.statusText = isMicroOnly
          ? 'Co-op CNC & timber mill · local furniture, panels & repair gear'
          : 'Displaced machinists & co-op CNC bays rebuilding homes, solar & local gear';
        summary.activeBuildings++;
        summary.solarRoofs++;
        if (lot.slotIndex === 1 || !hasCoopRobots) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = isMicroOnly ? 'Maker Microfactory' : 'Makers & Repair Guild';
      } else if (showLightsOutOnThisSlot) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'lights_out_factory';
        lot.condition = 'active';
        lot.solar = false;
        lot.label = 'Lights-Out Contract Factory';
        lot.statusText = 'Sealed robotic mill behind keycard gates · minimal local payroll';
        summary.activeBuildings++;
        if (lot.slotIndex === 1 || (!hasWarehouses && !hasCorpRobots)) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Lights-Out Factory';
      } else if (hasCoopRobots) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'coop';
        lot.archetype = 'robot_coop';
        lot.condition = 'vibrant';
        lot.solar = hasSolarCoop || f.localOwnership >= 38;
        lot.label = 'Worker-Owned Robot Co-op';
        lot.statusText = 'Local tradespeople own & dispatch framing and repair bots';
        summary.activeBuildings++;
        if (lot.solar) summary.solarRoofs++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Robot Co-op Workshop';
      } else if (hasWarehouses) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'corp_warehouse';
        lot.condition = 'active';
        lot.solar = false;
        lot.label = 'Automated Freight Warehouse';
        lot.statusText = 'Windowless logistics hub · barely a dozen human guards';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Automated Warehouse';
      } else if (hasCorpRobots) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'robot_corp';
        lot.condition = flags.unionStrike ? 'tense' : 'active';
        lot.solar = false;
        lot.label = 'Keystone Automation Yard';
        lot.statusText = 'Corporate-leased robot fleet · profits leave the valley';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'corp';
        spotLabel = 'Keystone Robot Yard';
      } else if (vitality < 30) {
        lot.level = 0;
        lot.owner = 'vacant';
        lot.archetype = 'ruin';
        lot.condition = 'ruin';
        lot.label = 'Demolished Machine Shop';
        lot.statusText = 'Rusted steel ribs & broken slab';
        summary.demolishedOrEmpty++;
      } else if (vitality < 45) {
        lot.level = 1;
        lot.owner = 'vacant';
        lot.archetype = 'machine_shop';
        lot.condition = 'boarded';
        lot.label = 'Closed Machine Shop';
        lot.statusText = 'Padlocked bays · weeds in the drive';
        summary.activeBuildings++;
      } else {
        lot.level = 1;
        lot.owner = 'resident';
        lot.archetype = 'machine_shop';
        lot.condition = 'good';
        lot.label = 'Mill St. Machine Shop';
        lot.statusText = 'Independent repair & fabrication bay';
        summary.activeBuildings++;
      }
    } else if (lot.role === 'civic_square') {
      lot.solar = hasSolarCoop || f.localOwnership >= 42;
      lot.festival = Boolean(flags.commonsCharter || flags.postLaborCharter);
      if (hasStorage && (lot.slotIndex === 1 || lot.slotIndex === 2)) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'storage_units';
        lot.condition = 'worn';
        lot.label = 'Valley Self-Storage Units';
        lot.statusText = 'Windowless beige storage bays beside the quiet square';
        summary.activeBuildings++;
        if (lot.slotIndex === 1) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'warn';
        spotLabel = 'Self-Storage Units';
      } else if (hasCorpEvent && lot.slotIndex === 0) {
        lot.level = 3;
        lot.owner = 'keystone';
        lot.archetype = 'corp_conference';
        lot.condition = 'active';
        lot.label = 'Valley Glass Event Center';
        lot.statusText = 'Corporate-built mirrored conference cube';
        summary.activeBuildings++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'corp';
        spotLabel = 'Glass Event Center';
      } else if (flags.sabbaticalCommons && !hasStorage && lot.slotIndex === 1) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'sabbatical_studio';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.label = 'Civic Sabbatical Studio & Garden';
        lot.statusText = 'Sunlit timber craft, music & gardening pavilion for rotating paid sabbaticals';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Civic Sabbatical Studio';
      } else if ((flags.timebankCoop || flags.gigCareApp) && !hasStorage && lot.slotIndex === 2) {
        if (flags.timebankCoop) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'timebank_pavilion';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Valley Timebank Care Porch';
          lot.statusText = 'Town-backed hour-for-hour care & skill swap porch beside the Town Hall walk';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Valley Timebank';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'gig_care_kiosk';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Neighborhood Gig-App Dispatch Kiosk';
          lot.statusText = 'Commercial five-star errand terminal taking 20% off every neighbor favor';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Gig Care Kiosk';
        }
      } else if (hasCivicHall) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'town';
        lot.archetype = 'commons_hall';
        lot.condition = 'vibrant';
        lot.label = lot.slotIndex === 0 ? 'Cedar Valley Commons Hall' : 'Town Square Market Plaza';
        lot.statusText = 'Neighbor-built timber workshops, repair cafés & bustling tents';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Valley Commons Hall';
      } else if (vitality < 44) {
        lot.level = 1;
        lot.owner = 'town';
        lot.archetype = 'town_hall';
        lot.condition = 'worn';
        lot.label = lot.slotIndex === 0 ? 'Quiet Town Hall' : 'Empty Town Square';
        lot.statusText = 'Dry fountain · peeling paint & empty benches';
        summary.activeBuildings++;
      } else {
        lot.level = vitality >= 68 ? 2 : 1;
        lot.owner = 'town';
        lot.archetype = 'town_hall';
        lot.condition = vitality >= 68 ? 'vibrant' : 'good';
        lot.label = lot.slotIndex === 0 ? 'Cedar Valley Town Hall' : 'Town Square';
        lot.statusText =
          lot.slotIndex === 0 && treasury <= -6
            ? 'Municipal budget in deficit · balancing co-op debt'
            : lot.slotIndex === 0 && flags.austerityActive
              ? 'Spending freeze · holding maintenance while reserves rebuild'
              : vitality >= 68
                ? 'Busy civic green · neighbors gathering'
                : 'Civic green at the heart of Main Street';
        summary.activeBuildings++;
      }
      if (flags.centuryTrust && lot.slotIndex === 3 && lot.condition !== 'worn') {
        lot.centuryArch = true;
        lot.label = 'Century Trust Fountain Plaza';
        lot.statusText = '100-year civic trust lantern arch & solar-lit town fountain';
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Century Trust Arch';
      }
    } else if (lot.role === 'school') {
      lot.solar = hasSolarCoop || f.localOwnership >= 40;
      if (flags.youthGuilds && lot.slotIndex === 1) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'youth_guild';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.label = 'Youth Craft & Robotics Hangout';
        lot.statusText = 'Teens building music, bikes & repair bots with local mentors';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = 'Youth Craft & Bot Wing';
      } else if (flags.schoolLocalAi) {
        lot.level = 3;
        lot.owner = 'town';
        lot.archetype = 'school_open_ai';
        lot.condition = 'vibrant';
        lot.label = 'Cedar Valley High (Open AI Wing)';
        lot.statusText = 'Public school · open-source tutors on local compute';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = 'Open-AI School Wing';
      } else if (flags.schoolAiData) {
        lot.level = 2;
        lot.owner = 'shared';
        lot.archetype = 'school_helix';
        lot.condition = 'good';
        lot.label = 'Cedar Valley High (Helix Pavilion)';
        lot.statusText = 'Free Helix AI tablets · student data licensed externally';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Helix School Pavilion';
      } else {
        lot.level = vitality < 42 ? 1 : 2;
        lot.owner = 'town';
        lot.archetype = 'school_base';
        lot.condition = vitality < 42 ? 'worn' : 'good';
        lot.label = 'Cedar Valley High School';
        lot.statusText = vitality < 42 ? 'Shrinking enrollment · aging classrooms' : 'Public school · human-led classrooms';
        summary.activeBuildings++;
      }
    } else if (lot.role === 'clinic') {
      lot.solar = hasSolarCoop;
      const hasCareWing = Boolean(flags.preventiveCareFree || flags.careCoopWing);
      const hasPharmacyCoop = Boolean(flags.pharmacyCoop);
      if (hasCareWing && lot.slotIndex === 1) {
        lot.level = 3;
        lot.owner = 'coop';
        lot.archetype = 'care_pavilion';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.pharmacyAnnex = hasPharmacyCoop;
        lot.label = hasPharmacyCoop
          ? 'Care & Open Pharmacy Pavilion'
          : flags.preventiveCareFree
            ? 'Free Preventive Care Pavilion'
            : 'Valley Care Co-op Pavilion';
        const rxNote = hasPharmacyCoop ? ' · open-source compounding bay' : '';
        lot.statusText = (flags.preventiveCareFree
          ? 'Open-AI preventive screening, elder mobility & sunlit rehab gardens'
          : 'Sliding-scale preventive care & rehab run by local nurses') + rxNote;
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = hasPharmacyCoop ? 'Care & Pharmacy Co-op' : 'Preventive Care Pavilion';
      } else if (hasPharmacyCoop && lot.slotIndex === 1) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'pharmacy_coop';
        lot.condition = 'vibrant';
        lot.solar = hasSolarCoop;
        lot.label = 'Open Compounding Pharmacy Co-op';
        lot.statusText = 'Resident-backed open-AI medicine lab · low-cost generics & inhalers';
        summary.activeBuildings++;
        if (lot.solar) summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Open Pharmacy Co-op';
      } else if (hasParks && lot.slotIndex === 1 && (hasHybridClinic || hasAiOnlyClinic)) {
        lot.level = 2;
        lot.owner = 'town';
        lot.archetype = 'soccer_park';
        lot.condition = 'vibrant';
        lot.label = 'Valley Youth Soccer Park';
        lot.statusText = 'Floodlit neighborhood pitch & walking paths';
        summary.activeBuildings++;
        summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = 'Youth Soccer Park';
      } else if (hasHybridClinic) {
        lot.level = 3;
        lot.owner = 'coop';
        lot.archetype = 'hybrid_clinic';
        lot.condition = 'vibrant';
        lot.label = 'Valley Healing & Care Clinic';
        lot.statusText = 'Local nurses + open AI diagnostics · thriving community care';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Healing & Care Clinic';
      } else if (hasAiOnlyClinic) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'ai_kiosk';
        lot.condition = 'active';
        lot.label = 'Helix AI Therapy Pods';
        lot.statusText = 'Automated mental health kiosks · no nurses on staff';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Helix AI Kiosks';
      } else if (hasParks) {
        lot.level = 2;
        lot.owner = 'town';
        lot.archetype = 'soccer_park';
        lot.condition = 'vibrant';
        lot.label = 'Valley Youth Soccer Park';
        lot.statusText = 'Floodlit neighborhood pitch & walking paths';
        summary.activeBuildings++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = 'Youth Soccer Park';
      } else if (vitality < 35) {
        lot.level = 1;
        lot.owner = 'vacant';
        lot.archetype = 'clinic_small';
        lot.condition = 'boarded';
        lot.label = 'Closed Clinic Annex';
        lot.statusText = 'Boarded clinic · nearest hospital 30 miles out';
        summary.activeBuildings++;
      } else {
        lot.level = 1;
        lot.owner = 'town';
        lot.archetype = 'clinic_small';
        lot.condition = 'good';
        lot.label = 'Valley Health Corner';
        lot.statusText = 'Small town clinic & pharmacy';
        summary.activeBuildings++;
      }
      if (
        lot.slotIndex === 0 &&
        (flags.medicDroneCoop || flags.corpAirMedic) &&
        lot.condition !== 'boarded' &&
        lot.archetype !== 'soccer_park'
      ) {
        lot.medicDronePad = flags.medicDroneCoop ? 'coop' : 'corp';
        lot.statusText += flags.medicDroneCoop
          ? ' · public medical drone pad'
          : ' · subscription air-medic pad';
      }
    } else if (lot.role === 'wetland_bank') {
      const hasEastVenue = Boolean(flags.humanTheater || flags.hologramVenue);
      const hasRiverClimate = Boolean(flags.climateCluster && !flags.openScienceLab);
      const hasSolarClimate = Boolean(flags.climateCluster && flags.openScienceLab);
      if ((flags.civicArtsCommons || flags.openScienceLab || hasRiverClimate) && lot.slotIndex === 13) {
        if (flags.civicArtsCommons) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'arts_conservatory';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Riverfront Arts Conservatory';
          lot.statusText = 'Timber-and-glass theater, craft hall & music pavilion by the river';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Arts Conservatory';
        } else if (flags.openScienceLab) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'science_lab';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.climateSolar = hasSolarClimate;
          lot.label = hasSolarClimate ? 'Solar Climate-AI & Science Lab' : 'Riverfront Open Science Lab';
          lot.statusText = hasSolarClimate
            ? 'Closed-loop dry cooling & solar carports · open valley frost & flood forecasts'
            : 'Citizen-run bio, soil & battery lab beside Cedar River';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = hasSolarClimate ? 'Solar Climate-AI Lab' : 'Open Science Lab';
        } else {
          lot.level = 2;
          lot.owner = 'shared';
          lot.archetype = 'climate_river_hall';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'University Climate Cluster (River-Cooled)';
          lot.statusText = '12 MW river-cooled weather compute hall · warm discharge into Cedar River';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'River-Cooled Climate Hall';
        }
      } else if (flags.civicArtsCommons && (flags.openScienceLab || hasRiverClimate) && lot.slotIndex === 14) {
        if (flags.openScienceLab) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'science_lab';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.climateSolar = hasSolarClimate;
          lot.label = hasSolarClimate ? 'Solar Climate-AI & Science Lab' : 'Riverfront Open Science Lab';
          lot.statusText = hasSolarClimate
            ? 'Closed-loop dry cooling & solar carports · open valley frost & flood forecasts'
            : 'Citizen-run bio, soil & battery lab beside Cedar River';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = hasSolarClimate ? 'Solar Climate-AI Lab' : 'Open Science Lab';
        } else {
          lot.level = 2;
          lot.owner = 'shared';
          lot.archetype = 'climate_river_hall';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'University Climate Cluster (River-Cooled)';
          lot.statusText = '12 MW river-cooled weather compute hall · warm discharge into Cedar River';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'River-Cooled Climate Hall';
        }
      } else if (lot.slotIndex === 25 && flags.microHydroCompute) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'science_lab';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.climateSolar = true;
        lot.label = 'Mill Weir Hydro-Compute Shed';
        lot.statusText = 'Run-of-river micro-hydro turbine & dry closed-loop co-op racks';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Mill Weir Hydro Shed';
      } else if (lot.slotIndex === 26 && (hasEastVenue || flags.privateRiverSpa)) {
        if (flags.humanTheater) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'music_theater';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Human-Stage Music & Theater Loft';
          lot.statusText = 'Live local bands, student plays & shared instrument library';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Human-Stage Theater';
        } else if (flags.hologramVenue) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'hologram_arena';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Touring Hologram Arena';
          lot.statusText = 'Commercial holographic concert hall · ticketed touring acts';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Hologram Arena';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'private_spa';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Private Riverfront Longevity Spa';
          lot.statusText = 'Gated luxury wellness retreat for out-of-county guests';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Private River Spa';
        }
      } else if (lot.slotIndex === 27 && flags.bathhouseCommons) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.archetype = 'bathhouse_commons';
        lot.condition = 'vibrant';
        lot.solar = true;
        lot.label = 'Cedar River Waste-Heat Bathhouse';
        lot.statusText = 'Year-round cedar steam pools warmed by spare valley compute heat';
        summary.activeBuildings++;
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'River Heat Bathhouse';
      } else if (lot.slotIndex === 15 && (flags.riverAmphitheater || flags.droneStagingPad)) {
        if (flags.riverAmphitheater) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'river_amphitheater';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Cedar River Timber Amphitheater';
          lot.statusText = 'Curved cedar acoustic shell, stepped lawn & lantern-lit summer stage';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'River Amphitheater';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'drone_staging_pad';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Automated Drone Staging Pad';
          lot.statusText = '24/7 delivery-drone tarmac & cargo lockers above Cedar Falls';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Drone Staging Pad';
        }
      } else if (lot.slotIndex === 15 && flags.privateRiverSpa && hasEastVenue) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'private_spa';
        lot.condition = 'active';
        lot.solar = false;
        lot.label = 'Private Riverfront Longevity Spa';
        lot.statusText = 'Gated luxury wellness retreat for out-of-county guests';
        summary.activeBuildings++;
        summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Private River Spa';
      } else if (lot.slotIndex === 12 && (flags.watershedRights || flags.waterCreditMarket)) {
        lot.wetlands = hasWetlands;
        if (flags.watershedRights) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'watershed_station';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Cedar River Watershed Charter Station';
          lot.statusText = 'Open solar flow gauges & legal watershed guardian pier protecting summer flows';
          summary.activeBuildings++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Cedar River Charter';
        } else {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'water_broker_kiosk';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Regional Water-Credit Metering Station';
          lot.statusText = 'Brokered acre-foot auction intake & metered commercial diversion manifold';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Water-Credit Station';
        }
      } else if (hasWetlands) {
        lot.level = 2;
        lot.owner = 'town';
        lot.archetype = 'wetland_park';
        lot.condition = 'vibrant';
        lot.label = 'Cedar River Wetland Boardwalk';
        lot.statusText = 'Restored willow wetlands, trails & aquifer recharge';
        if (lot.slotIndex === 12) summary.landmarksBuilt++;
        spotPriority = 7;
        spotTone = 'coop';
        spotLabel = 'Riverfront Wetlands';
      } else {
        lot.level = 0;
        lot.owner = 'nature';
        lot.archetype = 'bank';
        lot.condition = f.energyWater < 45 ? 'parched' : 'good';
        lot.label = 'Cedar Riverbank';
        lot.statusText = f.energyWater < 45 ? 'Dry silted shoreline' : 'Grassy river edge';
      }
    } else if (lot.role === 'farm_barn' || lot.role === 'farm_field') {
      const hasDistrictHeat = Boolean(flags.districtHeatLoop && hasKeystone);
      const hasAgrivoltaics = Boolean(flags.agrivoltaics);
      lot.greenhouse = (hasAgriCoop || hasDistrictHeat) && lot.seed > 0.32;
      lot.agrivoltaics = hasAgrivoltaics && lot.role === 'farm_field' && !lot.greenhouse && lot.seed > 0.25;
      const isEastCanneryLot = lot.role === 'farm_barn' && lot.slotIndex === 16 && Boolean(flags.orchardCannery || flags.corpPackingPlant);
      const isSwAgriComputeLot = lot.role === 'farm_barn' && lot.slotIndex === 28 && Boolean(flags.agriComputeBarn || flags.evapAgriNode);
      if (isSwAgriComputeLot && flags.agriComputeBarn) {
        lot.level = 3;
        lot.owner = 'coop';
        lot.archetype = 'agri_compute_barn';
        lot.condition = f.energyWater < 40 || flags.farmsCutOff ? 'worn' : 'vibrant';
        lot.solar = true;
        lot.cooling = 'closed';
        lot.power = 'solar';
        lot.label = 'South Meadow Agri-Compute & Greenhouse Barn';
        lot.statusText = 'Closed-loop ground-source cooling on solar + batteries · warms winter glasshouses';
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Agri-Compute Barn';
      } else if (isSwAgriComputeLot && flags.evapAgriNode) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'evap_agri_node';
        lot.condition = 'smoky';
        lot.solar = false;
        lot.cooling = 'river';
        lot.power = 'gas';
        lot.label = 'Evaporative Cold-Chain Compute Node';
        lot.statusText = 'Evaporative farm-well cooling on diesel backup · draws down southwest groundwater';
        summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Evaporative Agri Node';
      } else if (isEastCanneryLot && flags.orchardCannery) {
        lot.level = 3;
        lot.owner = 'coop';
        lot.archetype = 'orchard_cannery';
        lot.condition = f.energyWater < 40 || flags.farmsCutOff ? 'worn' : 'vibrant';
        lot.solar = true;
        lot.label = 'Cedar Valley Orchard Cannery';
        lot.statusText = 'Grower-owned robotic cider press & cold-pack barn beside the east bridge';
        summary.solarRoofs++;
        summary.landmarksBuilt++;
        spotPriority = 9;
        spotTone = 'coop';
        spotLabel = 'Co-op Orchard Cannery';
      } else if (isEastCanneryLot && flags.corpPackingPlant) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = 'corp_packing';
        lot.condition = 'active';
        lot.solar = false;
        lot.label = 'Regional Bulk Packing Depot';
        lot.statusText = 'Corporate cold-storage depot · automated shipping at wholesale margins';
        summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'corp';
        spotLabel = 'Bulk Packing Depot';
      } else if (f.energyWater < 40 || flags.farmsCutOff) {
        lot.level = 1;
        lot.owner = 'resident';
        lot.archetype = lot.role === 'farm_barn' ? 'barn_dry' : 'field_dry';
        lot.condition = 'parched';
        lot.agrivoltaics = false;
        lot.statusText = 'Low river wells · parched earth & shrinking harvest';
      } else if ((hasAgriCoop || hasDistrictHeat) && f.energyWater >= 52) {
        lot.level = 3;
        lot.owner = 'coop';
        lot.archetype = lot.role === 'farm_barn'
          ? (hasAgriCoop ? 'robot_barn' : 'barn')
          : lot.greenhouse
            ? 'greenhouse'
            : 'field_lush';
        lot.condition = 'vibrant';
        lot.label = lot.role === 'farm_barn'
          ? (hasAgriCoop ? 'Farmers’ Robot Co-op Barn' : lot.label)
          : lot.greenhouse
            ? (hasDistrictHeat && !hasAgriCoop ? 'District-Heated Winter Greenhouse' : 'Valley Agri-Co-op Greenhouse')
            : lot.agrivoltaics
              ? 'Agrivoltaic Solar Orchard'
              : lot.label;
        lot.statusText = hasDistrictHeat && !hasAgriCoop
          ? 'Ridge waste-heat loop · year-round valley greens & tomatoes'
          : lot.agrivoltaics
            ? 'Elevated solar canopies shading lush berry rows & generating clean power'
            : 'Farmer-owned robot co-op · glass greenhouses & clean runoff';
        if (lot.agrivoltaics) summary.solarRoofs++;
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 8;
        spotTone = 'coop';
        spotLabel = hasDistrictHeat && !hasAgriCoop ? 'Winter Heat Greenhouses' : 'Farmers’ Robot Co-op';
      } else if (flags.agriCorp) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.archetype = lot.role === 'farm_barn' ? 'agritech_silo' : 'field_corp';
        lot.condition = 'good';
        lot.agrivoltaics = false;
        lot.label = lot.role === 'farm_barn' ? 'Agritech Industrial Silos' : 'Leased Corporate Monocrop';
        lot.statusText = 'Leased to agritech conglomerate · automated monocrop';
        if (lot.slotIndex === 0) summary.landmarksBuilt++;
        spotPriority = 7;
        spotTone = 'corp';
        spotLabel = 'Agritech Silos';
      } else {
        lot.level = 2;
        lot.owner = lot.agrivoltaics ? 'coop' : 'resident';
        lot.archetype = lot.role === 'farm_barn' ? 'barn' : 'field';
        lot.condition = lot.agrivoltaics ? 'vibrant' : f.energyWater >= 62 ? 'good' : 'worn';
        lot.statusText = lot.agrivoltaics
          ? 'Family orchard shaded by elevated agrivoltaic solar arrays'
          : 'Family valley farm fed by river wells';
        if (lot.agrivoltaics) summary.solarRoofs++;
      }
      if (flags.farmWaterProtected && lot.condition !== 'parched' && !flags.farmsCutOff) {
        lot.irrigated = Boolean(lot.role === 'farm_field' && !lot.greenhouse);
        if (lot.irrigated) {
          lot.statusText = `${lot.statusText} · protected river drip lines`;
        } else if (lot.role === 'farm_barn') {
          lot.statusText = `${lot.statusText} · protected river water rights`;
        }
      }
      if (lot.role === 'farm_field' && !lot.greenhouse && lot.condition !== 'parched' && !flags.farmsCutOff) {
        if (flags.wildflowerCorridors) {
          lot.wildflowers = true;
          lot.statusText = `${lot.statusText} · native wildflower pollinator strips`;
        } else if (flags.corpPollinatorDrones) {
          lot.pollinatorHives = true;
          lot.statusText = `${lot.statusText} · metered pollinator drone hives`;
        }
      }
      summary.activeBuildings++;
    } else if (lot.role === 'commercial') {
      const unlocked = lot.expansionRing <= targetRoadStage;
      const shouldFill =
        !lot.startsEmpty ||
        (flags.supperHalls && lot.slotIndex === 9) ||
        ((flags.craftRowCoop || flags.hybridCncCraft) && lot.slotIndex === 5) ||
        ((flags.robotRefurbCoop || flags.vendorBotTradeIn) && lot.slotIndex === 6) ||
        ((flags.railTransferCoop || flags.nightFreightTolls) && lot.slotIndex === 10) ||
        (unlocked && (growthFill > lot.seed * 0.72 || hasCoopMarket || hasLuxuryLofts || hasChains || hasEnterpriseTowers));

      if (!shouldFill) {
        lot.level = 0;
        lot.condition = 'empty';
        lot.owner = 'nature';
        lot.archetype = 'meadow';
        lot.solar = false;
        lot.newsroom = false;
        lot.label = 'Open Main St. Lot';
        lot.statusText = 'Unbuilt grassy lot awaiting town growth';
      } else {
        lot.newsroom = false;
        summary.shopsTotal++;
        if (lot.startsEmpty) summary.plattedNewLots++;

        // Special decision-driven commercial landmarks on designated Main St. slots
        if (flags.railTransferCoop && lot.slotIndex === 10) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'rail_transfer_coop';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Bridge-Side Co-op Rail Transfer Yard';
          lot.statusText = 'Quiet steel rail siding & electric co-op last-mile vans beside Cedar Bridge';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Co-op Rail Transfer Yard';
        } else if (flags.nightFreightTolls && lot.slotIndex === 10) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'freight_toll_plaza';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Overnight Freight Toll Plaza';
          lot.statusText = '24/7 autonomous semi weigh-in-motion & toll gantries on Main St. Bridge';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Overnight Freight Tolls';
        } else if (hasEnterpriseTowers && lot.expansionRing === 2) {
          lot.level = 4;
          lot.owner = 'keystone';
          lot.archetype = 'enterprise_tower';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Enterprise Zone AI Tower';
          lot.statusText = 'Gleaming corporate tower owned by outside capital';
          summary.activeBuildings++;
          summary.buildingsUpgraded++;
          if (lot.slotIndex === 4) summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Enterprise Tower';
        } else if (flags.craftRowCoop && lot.slotIndex === 5) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'craft_row';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Main St. Hand-Craft Row';
          lot.statusText = 'Rent-capped bootmaker, luthier & timber joinery shops with apprentices';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Main St. Hand-Craft Row';
        } else if (flags.hybridCncCraft && lot.slotIndex === 5) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'cnc_craft_studio';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Main St. Co-op CNC Craft Studio';
          lot.statusText = 'Artisans & shared precision CNC mills keeping local craft doors open';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'coop';
          spotLabel = 'Co-op CNC Craft Studio';
        } else if (hasLuxuryLofts && (lot.slotIndex === 2 || lot.slotIndex === 5)) {
          lot.level = 4;
          lot.owner = 'keystone';
          lot.archetype = 'luxury_lofts';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Investor Luxury Lofts';
          lot.statusText = 'Tall glass investor condos replacing longtime Main St. shops';
          summary.activeBuildings++;
          summary.buildingsUpgraded++;
          if (lot.slotIndex === 2) summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'corp';
          spotLabel = 'Investor Luxury Lofts';
        } else if (hasChains && (lot.slotIndex === 1 || lot.slotIndex === 4)) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'chain_strip';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'National Franchise Strip';
          lot.statusText = 'Big-box chain storefront · profits leave downtown';
          summary.activeBuildings++;
          if (lot.slotIndex === 1) summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Franchise Chain Strip';
        } else if (flags.supperHalls && lot.slotIndex === 9) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'supper_hall';
          lot.condition = 'vibrant';
          lot.solar = hasSolarCoop || f.localOwnership >= 38;
          lot.label = 'Main St. Neighborhood Supper Hall';
          lot.statusText = 'Communal pine tables & warm string lights · orchard dinners at cost';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          if (lot.solar) summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Neighborhood Supper Hall';
        } else if (flags.postalCommons && lot.slotIndex === 7) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'postal_commons';
          lot.condition = 'vibrant';
          lot.solar = hasSolarCoop || f.localOwnership >= 38;
          lot.label = 'Main St. Co-op Post & Print';
          lot.statusText = 'Staffed co-op parcel, print & neighbor-help desk on Main Street';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          if (lot.solar) summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Co-op Post & Print';
        } else if (flags.parcelLockers && lot.slotIndex === 7) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'parcel_lockers';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = '24h Automated Parcel Lockers';
          lot.statusText = 'Unmanned corporate pickup wall · replaced the staffed post office';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = '24h Parcel Lockers';
        } else if (flags.creditUnionCoop && lot.slotIndex === 8) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'credit_union';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Valley Commons Credit Union';
          lot.statusText = 'Resident-owned Main St. credit union · open-AI books & 3% local loans';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Valley Commons Credit Union';
        } else if (flags.fintechKiosk && lot.slotIndex === 8) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'fintech_branch';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Instant-Credit Fintech Branch';
          lot.statusText = 'Automated corporate phone-loan storefront · high-fee consumer credit';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Fintech Lending Branch';
        } else if (flags.robotRefurbCoop && lot.slotIndex === 6) {
          lot.level = 2;
          lot.owner = 'coop';
          lot.archetype = 'robot_refurb_shop';
          lot.condition = 'vibrant';
          lot.solar = true;
          lot.label = 'Co-op Robot Refurb & Parts Bay';
          lot.statusText = 'Right-to-repair Main St. West bay · open diagnostics, battery swaps & apprentices';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Co-op Robot Refurb Bay';
        } else if (flags.vendorBotTradeIn && lot.slotIndex === 6) {
          lot.level = 2;
          lot.owner = 'keystone';
          lot.archetype = 'vendor_bot_depot';
          lot.condition = 'active';
          lot.solar = false;
          lot.label = 'Vendor Bot Trade-In Showroom';
          lot.statusText = 'Locked corporate trade-in showroom · scraps repairable chassis on subscription';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Bot Trade-In Showroom';
        } else if (hasCoopMarket && (lot.slotIndex === 0 || lot.slotIndex === 3)) {
          lot.level = milestone >= 2 ? 3 : 2;
          lot.owner = 'coop';
          lot.archetype = 'coop_market';
          lot.condition = 'vibrant';
          lot.solar = hasSolarCoop || true;
          lot.label = 'Main St. Co-op Market Pavilion';
          lot.statusText = 'Rent-capped stalls, local food makers & crowded sidewalks';
          summary.activeBuildings++;
          summary.shopsVibrant++;
          summary.solarRoofs++;
          if (lot.slotIndex === 0) summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Main St. Co-op Market';
        } else if (lot.seed < decayPressure * 0.45 && vitality < 28) {
          lot.level = 0;
          lot.condition = 'ruin';
          lot.owner = 'vacant';
          lot.archetype = 'ruin';
          lot.solar = false;
          lot.label = 'Demolished Storefront';
          lot.statusText = 'Cleared rubble & cracked Main St. slab';
          summary.shopsShuttered++;
          summary.demolishedOrEmpty++;
        } else if (lot.seed < decayPressure * 0.92 && !hasCoopMarket) {
          lot.level = 1;
          lot.condition = 'boarded';
          lot.owner = 'vacant';
          lot.archetype = 'shop';
          lot.solar = false;
          lot.label = 'Shuttered Main St. Shop';
          lot.statusText = 'Shuttered storefront · wooden boards & for-lease sign';
          summary.shopsShuttered++;
          summary.activeBuildings++;
        } else if (lot.seed < decayPressure * 1.15) {
          lot.level = 1;
          lot.condition = 'worn';
          lot.owner = 'resident';
          lot.archetype = 'shop';
          lot.solar = false;
          lot.label = SHOP_NAMES[lot.slotIndex % SHOP_NAMES.length];
          lot.statusText = 'Quiet shop hanging on through slow foot traffic';
          summary.activeBuildings++;
        } else if (thriveScore > lot.seed * 0.78) {
          const targetLvl =
            milestone >= 3 && lot.seed > 0.3 ? 4 :
            milestone >= 2 && lot.seed > 0.28 ? 3 :
            milestone >= 1 && lot.seed > 0.45 ? 3 : 2;
          lot.level = targetLvl;
          lot.condition = 'vibrant';
          lot.owner = hasCoopMarket && lot.seed < 0.4 ? 'coop' : 'resident';
          lot.archetype = targetLvl >= 3 ? 'midrise_shop' : 'shop';
          lot.solar = lot.seed < solarFraction;
          if (flags.localNewsroom && lot.slotIndex === 4) {
            lot.newsroom = true;
            lot.label = 'Cedar Valley Gazette & Press';
            lot.statusText = 'Reader-owned newsroom & open public audit desk above Main St.';
            summary.landmarksBuilt++;
          } else {
            lot.label = SHOP_NAMES[lot.slotIndex % SHOP_NAMES.length];
            lot.statusText = targetLvl >= 3
              ? 'Thriving Main Street mid-rise · bustling ground-floor shops'
              : 'Locally owned shop · bright awnings & busy sidewalks';
          }
          summary.activeBuildings++;
          summary.shopsVibrant++;
          if (lot.solar) summary.solarRoofs++;
          if (targetLvl >= 3) summary.buildingsUpgraded++;
        } else {
          lot.level = 1;
          lot.condition = 'good';
          lot.owner = 'resident';
          lot.archetype = 'shop';
          lot.solar = lot.seed < solarFraction * 0.5;
          if (flags.localNewsroom && lot.slotIndex === 4) {
            lot.newsroom = true;
            lot.label = 'Cedar Valley Gazette & Press';
            lot.statusText = 'Reader-owned newsroom & open public audit desk above Main St.';
            summary.landmarksBuilt++;
          } else {
            lot.label = SHOP_NAMES[lot.slotIndex % SHOP_NAMES.length];
            lot.statusText = 'Locally owned Main Street business';
          }
          summary.activeBuildings++;
          if (lot.solar) summary.solarRoofs++;
        }
      }
    } else if (lot.role === 'residential') {
      const unlocked = lot.expansionRing <= targetRoadStage;
      const isTimeCommonsLot = tile.u === 11 && tile.v === 6 && Boolean(flags.commonsTimeStudio || flags.memberCreativeClub);
      const isNurseryLot = tile.u === 9 && tile.v === 11 && Boolean(flags.childcareCommons || flags.franchiseCare);
      const isElderLot = tile.u === 11 && tile.v === 11 && Boolean(flags.elderCareCoop || flags.corpElderCare);
      const ringBias = lot.expansionRing === 0 ? 0.15 : lot.expansionRing === 1 ? 0.24 : lot.expansionRing === 2 ? 0.45 : 0.68;
      const shouldFill =
        !lot.startsEmpty ||
        isTimeCommonsLot ||
        isNurseryLot ||
        isElderLot ||
        (unlocked && (growthFill > ringBias + lot.seed * 0.25 || (hasLuxurySub && lot.expansionRing === 1 && lot.seed < 0.7) || (hasLandTrust && lot.expansionRing <= 2 && lot.seed < 0.65)));

      const isRidgeBlock = tile.v <= 4 && tile.u <= 7;

      if (!shouldFill) {
        lot.level = 0;
        lot.condition = 'empty';
        lot.owner = 'nature';
        lot.archetype = 'meadow';
        lot.solar = false;
        lot.garden = false;
        lot.label = unlocked ? 'Platted Valley Lot' : 'Valley Meadow';
        lot.statusText = unlocked ? 'Newly surveyed parcel ready for housing' : 'Open green meadow at the edge of town';
      } else {
        summary.housesTotal++;
        if (lot.startsEmpty) summary.plattedNewLots++;

        if (isTimeCommonsLot && flags.commonsTimeStudio) {
          lot.level = 2;
          lot.condition = 'vibrant';
          lot.owner = 'coop';
          lot.archetype = 'time_commons_studio';
          lot.solar = true;
          lot.garden = true;
          lot.label = 'Valley Time & Craft Commons';
          lot.statusText = 'Free kilns, looms, instruments & open AI studio desks beside Town Square';
          summary.activeBuildings++;
          summary.housesVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Time & Craft Commons';
        } else if (isTimeCommonsLot && flags.memberCreativeClub) {
          lot.level = 2;
          lot.condition = 'active';
          lot.owner = 'keystone';
          lot.archetype = 'keycard_creative_club';
          lot.solar = false;
          lot.garden = false;
          lot.label = 'Keycard Creative Member Club';
          lot.statusText = 'Paid glass studio wing behind keycard doors overlooking Town Square';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Keycard Creative Club';
        } else if (isNurseryLot && flags.childcareCommons) {
          lot.level = 2;
          lot.condition = 'vibrant';
          lot.owner = 'coop';
          lot.archetype = 'nursery_commons';
          lot.solar = true;
          lot.garden = false;
          lot.label = 'Maple Ave. Neighborhood Nursery';
          lot.statusText = 'Neighbor-run four-family nursery · porch play yard & clinic check-ins';
          summary.activeBuildings++;
          summary.housesVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Maple Ave. Nursery';
        } else if (isNurseryLot && flags.franchiseCare) {
          lot.level = 2;
          lot.condition = 'active';
          lot.owner = 'keystone';
          lot.archetype = 'franchise_daycare';
          lot.solar = false;
          lot.garden = false;
          lot.label = 'App-Monitored Care Franchise';
          lot.statusText = 'Corporate daycare pod · security cameras & tiered parent fees';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Franchise Care Pod';
        } else if (isElderLot && flags.elderCareCoop) {
          lot.level = 2;
          lot.condition = 'vibrant';
          lot.owner = 'coop';
          lot.archetype = 'elder_commons';
          lot.solar = true;
          lot.garden = true;
          lot.label = 'Maple Ave. Elder Care Commons';
          lot.statusText = 'Accessible timber veranda, shared care-bots & neighbor supper circle';
          summary.activeBuildings++;
          summary.housesVibrant++;
          summary.solarRoofs++;
          summary.landmarksBuilt++;
          spotPriority = 9;
          spotTone = 'coop';
          spotLabel = 'Maple Ave. Elder Commons';
        } else if (isElderLot && flags.corpElderCare) {
          lot.level = 2;
          lot.condition = 'active';
          lot.owner = 'keystone';
          lot.archetype = 'corp_elder_annex';
          lot.solar = false;
          lot.garden = false;
          lot.label = 'Gated Assisted-Living Annex';
          lot.statusText = 'Subscription elder-tech wing behind keypad gates · priced above local retirees';
          summary.activeBuildings++;
          summary.landmarksBuilt++;
          spotPriority = 8;
          spotTone = 'corp';
          spotLabel = 'Gated Assisted Annex';
        } else if (flags.ridgeBuyouts && isRidgeBlock) {
          lot.level = 0;
          lot.condition = 'vacant_weeds';
          lot.owner = 'vacant';
          lot.archetype = 'vacant_weeds';
          lot.solar = false;
          lot.garden = false;
          lot.label = 'Keystone Buyout Lot';
          lot.statusText = 'Home demolished after ridge noise buyout · tall weeds';
          summary.housesBoarded++;
          summary.demolishedOrEmpty++;
        } else if (lot.seed < decayPressure * 0.42 && vitality < 28) {
          lot.level = 0;
          lot.condition = lot.seed < 0.18 ? 'vacant_weeds' : 'ruin';
          lot.owner = 'vacant';
          lot.archetype = lot.condition;
          lot.solar = false;
          lot.garden = false;
          lot.label = lot.condition === 'ruin' ? 'Demolished Cottage Shell' : 'Overgrown Empty Lot';
          lot.statusText = lot.condition === 'ruin'
            ? 'Collapsed walls & debris after years of vacancy'
            : 'Cracked foundation slab overgrown with weeds';
          summary.housesBoarded++;
          summary.demolishedOrEmpty++;
        } else if (lot.seed < decayPressure * 0.88 || (flags.auctionLots && lot.seed < 0.35 && vitality < 50)) {
          lot.level = 1;
          lot.condition = 'boarded';
          lot.owner = 'vacant';
          lot.archetype = 'cottage';
          lot.solar = false;
          lot.garden = false;
          lot.label = 'Boarded Valley Home';
          lot.statusText = 'Boarded-up home · family moved away for work';
          summary.housesBoarded++;
          summary.activeBuildings++;
        } else if (lot.seed < decayPressure * 1.15) {
          lot.level = 1;
          lot.condition = 'worn';
          lot.owner = 'resident';
          lot.archetype = 'cottage';
          lot.solar = false;
          lot.garden = false;
          lot.label = HOUSE_NAMES[lot.slotIndex % HOUSE_NAMES.length];
          lot.statusText = 'Weathered home · tight household budget';
          summary.activeBuildings++;
        } else if (hasLuxurySub && lot.expansionRing >= 1 && lot.seed > 0.52) {
          lot.level = 2;
          lot.condition = 'active';
          lot.owner = 'keystone';
          lot.archetype = 'mcmansion';
          lot.solar = lot.seed > 0.78;
          lot.garden = false;
          lot.label = 'Gated Investor Villa';
          lot.statusText = 'Walled luxury cul-de-sac home owned by outside buyers';
          summary.activeBuildings++;
          if (lot.slotIndex % 9 === 0) summary.landmarksBuilt++;
          spotPriority = 7;
          spotTone = 'corp';
          spotLabel = 'Luxury Subdivision';
        } else if (thriveScore > lot.seed * 0.78 || (hasLandTrust && lot.seed < 0.6)) {
          const denseBoost = milestone >= 3 ? 0.52 : milestone >= 2 ? 0.34 : milestone >= 1 ? 0.16 : 0;
          const isApt = lot.expansionRing === 0 && lot.seed < denseBoost;
          const isDuplex = !isApt && (lot.seed < 0.62 || milestone >= 1);
          lot.level = isApt ? 3 : isDuplex ? 2 : 1;
          lot.condition = 'vibrant';
          lot.owner = hasLandTrust && lot.seed < 0.52 ? 'coop' : 'resident';
          lot.archetype = isApt ? 'eco_apt' : lot.owner === 'coop' ? 'land_trust' : isDuplex ? 'duplex' : 'cottage';
          lot.solar = lot.seed < solarFraction;
          lot.garden = true;
          lot.label = isApt
            ? 'Cedar Valley Eco-Flats'
            : lot.owner === 'coop'
              ? 'Valley Land Trust Home'
              : HOUSE_NAMES[lot.slotIndex % HOUSE_NAMES.length];
          lot.statusText = lot.owner === 'coop'
            ? 'Community Land Trust home · permanently affordable & solar'
            : isApt
              ? 'Timber & glass neighborhood mid-rise · rooftop garden'
              : lot.solar
                ? 'Solar-roofed family home · flowering yard'
                : 'Thriving neighborhood home';
          summary.activeBuildings++;
          summary.housesVibrant++;
          if (lot.solar) summary.solarRoofs++;
          if (lot.level >= 2) summary.buildingsUpgraded++;
          if (hasLandTrust && lot.owner === 'coop') {
            if (!landTrustLandmarkCounted) {
              landTrustLandmarkCounted = true;
              summary.landmarksBuilt++;
            }
            spotPriority = 7;
            spotTone = 'coop';
            spotLabel = 'Land Trust Cottages';
          }
        } else {
          lot.level = lot.seed > 0.68 && milestone >= 1 ? 2 : 1;
          lot.condition = 'good';
          lot.owner = 'resident';
          lot.archetype = lot.level >= 2 ? 'duplex' : 'cottage';
          lot.solar = lot.seed < solarFraction * 0.55;
          lot.garden = lot.seed > 0.45 || Boolean(flags.streetCanopy);
          lot.label = HOUSE_NAMES[lot.slotIndex % HOUSE_NAMES.length];
          lot.statusText = 'Resident-owned family home';
          summary.activeBuildings++;
          if (lot.solar) summary.solarRoofs++;
        }
      }
    }

    // Reflect departed residents on their home or storefront tile (boarded / for-sale)
    const leftRes = leftResidentByTile.get(key);
    if (leftRes) {
      if (
        lot.role === 'residential' &&
        leftRes.tileRole === 'home' &&
        lot.level > 0 &&
        lot.condition !== 'boarded' &&
        lot.condition !== 'ruin' &&
        lot.condition !== 'vacant_weeds'
      ) {
        if (lot.condition === 'vibrant' && summary.housesVibrant > 0) summary.housesVibrant--;
        if (lot.solar && summary.solarRoofs > 0) summary.solarRoofs--;
        lot.level = 1;
        lot.condition = 'boarded';
        lot.owner = 'vacant';
        lot.archetype = 'cottage';
        lot.solar = false;
        lot.garden = false;
        lot.residentVacant = true;
        lot.label = `${leftRes.name}’s Empty Home`;
        lot.statusText = `For sale · ${leftRes.name} moved away`;
        summary.housesBoarded++;
      } else if (
        lot.role === 'commercial' &&
        leftRes.tileRole === 'work' &&
        lot.archetype === 'shop' &&
        lot.condition !== 'boarded'
      ) {
        if (lot.condition === 'vibrant' && summary.shopsVibrant > 0) summary.shopsVibrant--;
        lot.level = 1;
        lot.condition = 'boarded';
        lot.owner = 'vacant';
        lot.solar = false;
        lot.residentVacant = true;
        lot.label = `${leftRes.name}’s Empty Shop`;
        lot.statusText = `For lease · ${leftRes.name} closed the shop`;
        summary.shopsShuttered++;
      }
    }

    // Track construction / teardown transitions cleanly per tile!
    const sig = getLotSignature(lot);
    if (isInit || !prevMeta) {
      state.tileMeta[key] = {
        sig,
        level: lot.level,
        archetype: lot.archetype,
        buildMonthsLeft: 0,
        buildTotal: 0,
        phase: 'done',
      };
    } else if (prevMeta.sig !== sig) {
      const wasEmptyOrLower =
        (prevMeta.level === 0 && lot.level > 0) ||
        (lot.level > prevMeta.level) ||
        (prevMeta.archetype !== lot.archetype && lot.level > 0);
      const isTeardown =
        (prevMeta.level > 0 && lot.level === 0 && (lot.condition === 'ruin' || lot.condition === 'vacant_weeds'));

      if (wasEmptyOrLower) {
        const isBig = lot.level >= 3 || ['tech_plateau', 'coop_site', 'depot', 'energy_site', 'civic_square', 'clinic'].includes(lot.role);
        const total = isBig ? 3 : 2;
        state.tileMeta[key] = {
          sig,
          level: lot.level,
          archetype: lot.archetype,
          buildMonthsLeft: total,
          buildTotal: total,
          phase: 'constructing',
        };
        changedSpots.push({
          u: tile.u,
          v: tile.v,
          priority: spotPriority + (isBig ? 2 : 0),
          tone: spotTone,
          label: spotLabel || lot.label,
        });
      } else if (isTeardown) {
        state.tileMeta[key] = {
          sig,
          level: lot.level,
          archetype: lot.archetype,
          buildMonthsLeft: 1,
          buildTotal: 1,
          phase: 'teardown',
        };
        changedSpots.push({
          u: tile.u,
          v: tile.v,
          priority: 4,
          tone: 'warn',
          label: lot.label,
        });
      } else {
        state.tileMeta[key] = {
          sig,
          level: lot.level,
          archetype: lot.archetype,
          buildMonthsLeft: prevMeta.buildMonthsLeft || 0,
          buildTotal: prevMeta.buildTotal || 0,
          phase: prevMeta.buildMonthsLeft > 0 ? prevMeta.phase : 'done',
        };
      }
    }

    // Attach current construction state onto the live lot object for the renderer
    const curMeta = state.tileMeta[key];
    lot.phase = curMeta.phase;
    lot.buildMonthsLeft = curMeta.buildMonthsLeft;
    lot.buildTotal = curMeta.buildTotal;
    lot.buildProgress = curMeta.buildTotal > 0 && curMeta.buildMonthsLeft > 0
      ? 1 - curMeta.buildMonthsLeft / (curMeta.buildTotal + 0.35)
      : 1;
    if (lot.phase === 'constructing') {
      summary.underConstruction++;
    }
  }

  town.summary = summary;
  changedSpots.sort((a, b) => b.priority - a.priority);
  return { summary, changedSpots };
}
