import { hash2 } from './rng.js';
import { computeVitality } from './state.js';

export const GRID_SIZE = 16;

const HOUSE_NAMES = [
  'Cedar St. Bungalow', 'Maple Ave. Porch House', 'Sycamore Cottage', 'Elmwood Duplex',
  'Oak Ridge Home', 'Riverbend Cottage', 'Pine Hollow House', 'Birch Ln. Family Home',
  'Walnut St. Craftsman', 'Clover Ct. Cottage', 'Summit View Home', 'Mill Creek House',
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
  if (v <= 3) return 12;
  if (v <= 9) return 12;
  return 13;
}

export function isRoadTile(u, v) {
  // Main Street running SW-NE across the valley & bridge
  if (v === 7 && u >= 1 && u <= 15) return true;
  // Cross Avenue running NW-SE
  if (u === 7 && v >= 2 && v <= 13) return true;
  // Secondary streets forming town blocks
  if (v === 4 && u >= 4 && u <= 11) return true;
  if (v === 10 && u >= 3 && u <= 11) return true;
  if (u === 4 && v >= 3 && v <= 11) return true;
  if (u === 11 && v >= 3 && v <= 11) return true;
  // Ridge access spur up to Cedar Ridge plateau
  if (u === 4 && v >= 1 && v <= 3) return true;
  if (v === 3 && u >= 3 && u <= 4) return true;
  return false;
}

export function isRiverTile(u, v) {
  const ru = riverUForV(v);
  // Smooth 2-tile elbow at v=10 so the river bends organically without a gap
  if (v === 10 && (u === 12 || u === 13)) return true;
  return u === ru;
}

export function isRidgeTile(u, v) {
  return u <= 3 && v <= 3;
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
      const road = isRoadTile(u, v);
      const ridge = isRidgeTile(u, v);

      let kind = 'grass';
      let elev = 0;
      let district = 'valley';
      let label = 'Valley Meadow';
      let owner = 'nature';
      let lot = null;

      if (river && road) {
        kind = 'bridge';
        elev = 0;
        label = 'Main St. River Bridge';
        owner = 'town';
      } else if (river) {
        kind = 'water';
        elev = -0.35;
        label = 'Cedar River';
        owner = 'nature';
      } else if (road) {
        kind = 'road';
        elev = ridge ? 0.35 : 0;
        label = v === 7 ? 'Main Street' : u === 7 ? 'Cross Avenue' : 'Valley Street';
        owner = 'town';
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
      } else if (u >= 8 && u <= 9 && v >= 5 && v <= 6) {
        // Town Square & Civic Hall
        kind = 'lot';
        district = 'square';
        lot = {
          role: 'civic_square',
          slotIndex: (u - 8) + (v - 5) * 2,
          level: 2,
          condition: 'good',
          owner: 'town',
          solar: false,
          seed: s,
          label: u === 8 && v === 5 ? 'Cedar Valley Town Hall' : 'Town Square Commons',
          statusText: 'Public green · quiet weekdays',
        };
      } else if (u >= 5 && u <= 6 && v >= 5 && v <= 6) {
        // Old Rail Shed / Co-op Compute Hall site
        kind = 'lot';
        district = 'commons';
        lot = {
          role: 'coop_site',
          slotIndex: (u - 5) + (v - 5) * 2,
          level: 1,
          condition: 'worn',
          owner: 'town',
          solar: false,
          seed: s,
          label: u === 5 && v === 5 ? 'Old Rail Shed' : 'Depot Yard',
          statusText: 'Town-owned brick shed waiting for a new purpose',
        };
      } else if (u >= 8 && u <= 9 && v >= 8 && v <= 9) {
        // School & Clinic block
        kind = 'lot';
        district = 'civic';
        const isSchool = v === 8;
        lot = {
          role: isSchool ? 'school' : 'clinic',
          slotIndex: u - 8,
          level: isSchool ? 2 : 1,
          condition: 'good',
          owner: 'town',
          solar: false,
          seed: s,
          label: isSchool ? 'Cedar Valley High School' : 'Valley Health Corner',
          statusText: isSchool ? 'Public school · 900 students' : 'Small local clinic lot',
        };
      } else if (u >= 5 && u <= 6 && v >= 11 && v <= 12) {
        // Robot Depot / Workshop block
        kind = 'lot';
        district = 'industrial';
        lot = {
          role: 'depot',
          slotIndex: (u - 5) + (v - 11) * 2,
          level: 1,
          condition: 'worn',
          owner: 'resident',
          solar: false,
          seed: s,
          label: 'Mill St. Machine Shop',
          statusText: 'Local fabrication & repair bay',
        };
      } else if ((u >= 14 && v >= 1 && v <= 14) || (u >= 1 && u <= 3 && v >= 12 && v <= 14)) {
        // Farmland along east river bank & southwest bottomland
        kind = 'lot';
        district = 'farm';
        const isBarn = (u === 14 && (v === 3 || v === 10)) || (u === 2 && v === 13);
        lot = {
          role: isBarn ? 'farm_barn' : 'farm_field',
          slotIndex: farmIdx,
          level: 2,
          condition: 'good',
          owner: 'resident',
          greenhouse: false,
          seed: s,
          label: FARM_NAMES[farmIdx % FARM_NAMES.length],
          statusText: 'Family valley farmland',
        };
        farmIdx++;
      } else if (
        (v === 6 || v === 8) &&
        ((u >= 2 && u <= 3) || (u >= 5 && u <= 6) || u === 10)
      ) {
        // Main Street Commercial Strip
        kind = 'lot';
        district = 'main_street';
        lot = {
          role: 'commercial',
          slotIndex: shopIdx,
          level: 2,
          condition: 'good',
          owner: 'resident',
          solar: false,
          awning: shopIdx % 4,
          seed: s,
          label: SHOP_NAMES[shopIdx % SHOP_NAMES.length],
          statusText: 'Locally owned shop on Main Street',
        };
        shopIdx++;
      } else if (
        u >= 1 && u <= 11 && v >= 2 && v <= 13 &&
        !(u <= 3 && v <= 4) &&
        !(u === 1 && v === 15)
      ) {
        // Residential neighborhoods (with a few leafy park/tree corners)
        if (s > 0.87 && !(u >= 5 && u <= 10 && v >= 5 && v <= 9)) {
          kind = 'trees';
          label = 'Neighborhood Grove';
        } else {
          kind = 'lot';
          district = 'residential';
          lot = {
            role: 'residential',
            slotIndex: houseIdx,
            level: s > 0.62 ? 2 : 1,
            condition: 'good',
            owner: 'resident',
            solar: false,
            garden: s > 0.45,
            seed: s,
            label: HOUSE_NAMES[houseIdx % HOUSE_NAMES.length],
            statusText: 'Resident-owned family home',
          };
          houseIdx++;
        }
      } else if (u === 0 || v === 0 || u === 15 || v === 15) {
        kind = s > 0.35 ? 'trees' : 'grass';
        elev = u <= 4 && v <= 4 ? 0.4 : 0;
        label = 'Valley Edge Woods';
      } else {
        kind = s > 0.55 ? 'trees' : 'grass';
        label = 'Riverbank Trees';
      }

      tiles.push({
        u,
        v,
        kind,
        elev,
        district,
        label,
        owner,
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

export function evolveTown(town, state) {
  const f = state.forces;
  const flags = state.flags;
  const vitality = computeVitality(state);
  const milestone = state.highestMilestone;

  const hasKeystone = Boolean(flags.dcApproved);
  const hasKeystoneExpansion = Boolean(flags.keystoneExpanded);
  const hasCoopCompute = Boolean(flags.coopCompute || flags.coopComputeSmall);
  const hasCoopRobots = Boolean(flags.robotCrewsCoop);
  const hasCorpRobots = Boolean(flags.robotCrewsCorp);
  const hasSolarCoop = Boolean(flags.solarCoop);
  const hasDividend = Boolean(flags.dividendActive || flags.kidsTrust);
  const hasLandTrust = Boolean(flags.landTrust);
  const hasCivicHall = Boolean(flags.civicHall);
  const hasHybridClinic = Boolean(flags.hybridClinic);
  const hasAiOnlyClinic = Boolean(flags.aiOnlyClinic);
  const hasAgriCoop = Boolean(flags.agriCoop);
  const hasCoopMarket = Boolean(flags.coopMarket);

  // Target fractions of houses/shops thriving vs boarded
  const thriveScore = (vitality - 35) / 55; // ~0 at 35, ~1 at 90
  const decayPressure = Math.max(0, (54 - vitality) / 42); // 0 above 54, approaches 1 near 12
  const solarFraction = hasSolarCoop
    ? Math.min(0.88, 0.45 + f.localOwnership * 0.005)
    : Math.max(0, (f.localOwnership - 30) * 0.01);

  const summary = {
    housesTotal: 0,
    housesVibrant: 0,
    housesBoarded: 0,
    shopsTotal: 0,
    shopsVibrant: 0,
    shopsShuttered: 0,
    solarRoofs: 0,
    buildingsUpgraded: 0,
  };

  for (const tile of town.tiles) {
    const lot = tile.lot;
    if (!lot) continue;

    if (lot.role === 'tech_plateau') {
      if (hasKeystone) {
        const expandedSlots = hasKeystoneExpansion ? 6 : 4;
        if (lot.slotIndex < expandedSlots) {
          lot.level = hasKeystoneExpansion ? 3 : 2;
          lot.owner = flags.equityDeal ? 'shared' : 'keystone';
          lot.cooling = flags.dcClosedLoop ? 'closed' : 'river';
          lot.power = flags.dcSolarPowered ? 'solar' : 'gas';
          lot.condition = flags.dcGasTurbines ? 'smoky' : 'active';
          lot.label = flags.equityDeal
            ? 'Cedar Ridge Compute Campus (Shared)'
            : 'Keystone Compute Campus';
          const coolStr = flags.dcClosedLoop ? 'Closed-loop cooled' : 'Drawing heavy river water';
          const pwrStr = flags.dcSolarPowered ? 'Solar microgrid' : 'Gas turbines humming';
          const ownStr = flags.equityDeal ? 'Town holds equity stake' : '100% Keystone-owned';
          lot.statusText = `${ownStr} · ${coolStr} · ${pwrStr}`;
        } else {
          lot.level = 0;
          lot.owner = 'nature';
          lot.label = 'Cedar Ridge Buffer Woods';
          lot.statusText = 'Protected treeline between campus and town';
        }
      } else {
        lot.level = 0;
        lot.owner = 'nature';
        lot.cooling = 'none';
        lot.power = 'none';
        lot.label = flags.keystoneLeft ? 'Cedar Ridge Preserve' : 'Cedar Ridge Overlook';
        lot.statusText = flags.keystoneLeft
          ? 'Keystone walked away · wooded hillside remains untouched'
          : 'Proposed ridge site overlooking the valley';
      }
      continue;
    }

    if (lot.role === 'coop_site') {
      if (flags.coopCompute) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'coop';
        lot.condition = vitality >= 50 ? 'vibrant' : 'good';
        lot.solar = true;
        lot.label = 'Valley Co-op Compute Commons';
        lot.statusText = hasDividend
          ? 'Resident-owned AI hall · paying monthly Valley Dividends'
          : 'Resident-owned compute hall · open models & local tools';
      } else if (flags.coopComputeSmall) {
        lot.level = 2;
        lot.owner = 'coop';
        lot.condition = 'good';
        lot.solar = hasSolarCoop;
        lot.label = 'Library Compute Annex';
        lot.statusText = 'Modest town-run AI racks & public terminals';
      } else if (vitality < 42) {
        lot.level = 1;
        lot.owner = 'vacant';
        lot.condition = 'boarded';
        lot.label = 'Shuttered Rail Shed';
        lot.statusText = 'Empty brick depot · weeds through the siding';
      } else {
        lot.level = 1;
        lot.owner = 'town';
        lot.condition = 'worn';
        lot.label = 'Old Rail Shed';
        lot.statusText = 'Town-owned depot awaiting community investment';
      }
      continue;
    }

    if (lot.role === 'depot') {
      if (hasCoopRobots) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.owner = 'coop';
        lot.condition = 'vibrant';
        lot.solar = hasSolarCoop || f.localOwnership >= 40;
        lot.label = 'Worker-Owned Robot Co-op';
        lot.statusText = 'Local tradespeople own & dispatch framing and repair bots';
      } else if (hasCorpRobots) {
        lot.level = 2;
        lot.owner = 'keystone';
        lot.condition = flags.unionStrike ? 'tense' : 'active';
        lot.solar = false;
        lot.label = 'Keystone Automation Yard';
        lot.statusText = 'Corporate-leased robot fleet · profits leave the valley';
      } else if (vitality < 44) {
        lot.level = 1;
        lot.owner = 'vacant';
        lot.condition = 'boarded';
        lot.label = 'Closed Machine Shop';
        lot.statusText = 'Laid off last winter · padlocked bays';
      } else {
        lot.level = 1;
        lot.owner = 'resident';
        lot.condition = 'good';
        lot.label = 'Mill St. Machine Shop';
        lot.statusText = 'Independent repair & fabrication bay';
      }
      continue;
    }

    if (lot.role === 'civic_square') {
      lot.solar = hasSolarCoop || f.localOwnership >= 45;
      if (hasCivicHall || vitality >= 68) {
        lot.level = milestone >= 2 ? 3 : 2;
        lot.condition = 'vibrant';
        lot.owner = 'town';
        lot.label = lot.slotIndex === 0 ? 'Cedar Valley Commons Hall' : 'Town Square Market';
        lot.statusText = hasCivicHall
          ? 'Neighbor-built workshops, repair cafés & bustling plaza'
          : 'Crowded plaza · music, benches & shaded trees';
      } else if (vitality < 44) {
        lot.level = 1;
        lot.condition = 'worn';
        lot.owner = 'town';
        lot.label = lot.slotIndex === 0 ? 'Quiet Town Hall' : 'Empty Town Square';
        lot.statusText = 'Few footsteps · dry fountain & peeling paint';
      } else {
        lot.level = 2;
        lot.condition = 'good';
        lot.owner = 'town';
        lot.label = lot.slotIndex === 0 ? 'Cedar Valley Town Hall' : 'Town Square';
        lot.statusText = 'Civic green at the heart of Main Street';
      }
      continue;
    }

    if (lot.role === 'school') {
      lot.solar = hasSolarCoop || f.localOwnership >= 40;
      if (flags.schoolLocalAi) {
        lot.level = 3;
        lot.condition = 'vibrant';
        lot.owner = 'town';
        lot.label = 'Cedar Valley High (Open AI Wing)';
        lot.statusText = 'Public school · open-source tutors on local compute';
      } else if (flags.schoolAiData) {
        lot.level = 2;
        lot.condition = 'good';
        lot.owner = 'shared';
        lot.label = 'Cedar Valley High (Helix Tablets)';
        lot.statusText = 'Free Helix AI tutors · student data licensed externally';
      } else if (vitality < 42) {
        lot.level = 1;
        lot.condition = 'worn';
        lot.owner = 'town';
        lot.label = 'Cedar Valley High';
        lot.statusText = 'Shrinking enrollment · aging classrooms';
      } else {
        lot.level = 2;
        lot.condition = 'good';
        lot.owner = 'town';
        lot.label = 'Cedar Valley High';
        lot.statusText = 'Public school · human-led classrooms';
      }
      continue;
    }

    if (lot.role === 'clinic') {
      lot.solar = hasSolarCoop;
      if (hasHybridClinic) {
        lot.level = 3;
        lot.condition = 'vibrant';
        lot.owner = 'coop';
        lot.label = 'Valley Healing & Care Clinic';
        lot.statusText = 'Local nurses + open AI diagnostics · thriving community care';
      } else if (hasAiOnlyClinic) {
        lot.level = 2;
        lot.condition = 'active';
        lot.owner = 'keystone';
        lot.label = 'Helix Kiosk Wellness Pod';
        lot.statusText = 'Automated AI therapy booths · no nurses on staff';
      } else if (vitality < 44) {
        lot.level = 1;
        lot.condition = 'boarded';
        lot.owner = 'vacant';
        lot.label = 'Closed Clinic Annex';
        lot.statusText = 'Underfunded · nearest hospital is 30 miles out';
      } else {
        lot.level = 1;
        lot.condition = 'good';
        lot.owner = 'town';
        lot.label = 'Valley Health Corner';
        lot.statusText = 'Small town clinic & pharmacy';
      }
      continue;
    }

    if (lot.role === 'farm_barn' || lot.role === 'farm_field') {
      lot.greenhouse = hasAgriCoop && lot.seed > 0.35;
      if (f.energyWater < 40 || flags.farmsCutOff) {
        lot.level = 1;
        lot.condition = 'parched';
        lot.owner = 'resident';
        lot.statusText = 'Low river wells · dry soil & shrinking harvest';
      } else if (hasAgriCoop && f.energyWater >= 55) {
        lot.level = 3;
        lot.condition = 'vibrant';
        lot.owner = 'coop';
        lot.statusText = 'Farmer-owned robot co-op · lush chemical-free harvest';
      } else if (flags.agriCorp) {
        lot.level = 2;
        lot.condition = 'good';
        lot.owner = 'keystone';
        lot.statusText = 'Leased to agritech conglomerate · automated monocrop';
      } else {
        lot.level = 2;
        lot.condition = f.energyWater >= 65 ? 'good' : 'worn';
        lot.owner = 'resident';
        lot.statusText = 'Family valley farm fed by river wells';
      }
      continue;
    }

    if (lot.role === 'commercial') {
      summary.shopsTotal++;
      const threshold = lot.seed;
      if (threshold < decayPressure * 0.92 && !hasCoopMarket) {
        lot.level = 1;
        lot.condition = 'boarded';
        lot.owner = 'vacant';
        lot.solar = false;
        lot.statusText = 'Shuttered storefront · for-lease sign in the dust';
        summary.shopsShuttered++;
      } else if (threshold < decayPressure * 0.55) {
        lot.level = 1;
        lot.condition = 'worn';
        lot.owner = 'resident';
        lot.solar = false;
        lot.statusText = 'Quiet shop · hanging on through slow foot traffic';
      } else if (thriveScore > threshold * 0.85 || (hasCoopMarket && threshold < 0.65)) {
        lot.level = milestone >= 2 && lot.seed > 0.45 ? 4 : milestone >= 1 && lot.seed > 0.35 ? 3 : 2;
        lot.condition = 'vibrant';
        lot.owner = hasCoopMarket && lot.seed < 0.45 ? 'coop' : 'resident';
        lot.solar = lot.seed < solarFraction;
        lot.statusText = lot.owner === 'coop'
          ? 'Co-op market & café · crowded sidewalks'
          : lot.level >= 3
            ? 'Thriving Main Street mid-rise · bustling ground-floor shops'
            : 'Locally owned shop · steady foot traffic & warm lights';
        summary.shopsVibrant++;
        if (lot.solar) summary.solarRoofs++;
        if (lot.level >= 3) summary.buildingsUpgraded++;
      } else {
        lot.level = 2;
        lot.condition = 'good';
        lot.owner = 'resident';
        lot.solar = lot.seed < solarFraction * 0.7;
        lot.statusText = 'Locally owned Main Street business';
        if (lot.solar) summary.solarRoofs++;
      }
      continue;
    }

    if (lot.role === 'residential') {
      summary.housesTotal++;
      const threshold = lot.seed;
      if (threshold < decayPressure * 0.88) {
        lot.level = 1;
        lot.condition = 'boarded';
        lot.owner = 'vacant';
        lot.solar = false;
        lot.garden = false;
        lot.statusText = 'Boarded-up home · family moved out for work';
        summary.housesBoarded++;
      } else if (threshold < decayPressure * 1.18) {
        lot.level = 1;
        lot.condition = 'worn';
        lot.owner = 'resident';
        lot.solar = false;
        lot.garden = false;
        lot.statusText = 'Tight household budget · peeling porch paint';
      } else if (thriveScore > threshold * 0.82) {
        const denseBoost = milestone >= 3 ? 0.55 : milestone >= 2 ? 0.35 : milestone >= 1 ? 0.18 : 0;
        lot.level = lot.seed < denseBoost ? 3 : 2;
        lot.condition = 'vibrant';
        lot.owner = hasLandTrust && lot.seed < 0.45 ? 'coop' : 'resident';
        lot.solar = lot.seed < solarFraction;
        lot.garden = true;
        lot.statusText = lot.owner === 'coop'
          ? 'Community Land Trust home · permanently affordable'
          : lot.solar
            ? 'Solar-roofed family home · thriving neighborhood'
            : 'Well-kept family home · flowering yard';
        summary.housesVibrant++;
        if (lot.solar) summary.solarRoofs++;
        if (lot.level >= 3) summary.buildingsUpgraded++;
      } else {
        lot.level = threshold > 0.65 && milestone >= 1 ? 2 : 1;
        lot.condition = 'good';
        lot.owner = 'resident';
        lot.solar = lot.seed < solarFraction * 0.6;
        lot.garden = lot.seed > 0.4;
        lot.statusText = 'Resident-owned family home';
        if (lot.solar) summary.solarRoofs++;
      }
    }
  }

  town.summary = summary;
  return summary;
}
