/* Location anchors, pin kinds, icons, and default expiry resolution for AfterSight v2 map pins. */

export const ANCHOR_AREAS = {
  ridge: {
    name: 'Cedar Ridge',
    tiles: [
      [2, 1],
      [1, 1],
      [3, 1],
      [1, 2],
    ],
  },
  ridge_expand: {
    name: 'Cedar Ridge',
    tiles: [
      [2, 2],
      [3, 2],
      [2, 1],
      [1, 2],
    ],
  },
  energy: {
    name: 'South Ridge Meadow',
    tiles: [
      [2, 11],
      [1, 11],
      [3, 11],
    ],
  },
  coop: {
    name: 'Old Rail Shed',
    useTileLabel: true,
    tiles: [
      [6, 6],
      [7, 6],
    ],
  },
  coop_yard: {
    name: 'Rail Depot Yard',
    useTileLabel: true,
    tiles: [
      [7, 6],
      [6, 6],
    ],
  },
  town_hall: {
    name: 'Town Hall',
    tiles: [
      [9, 6],
      [10, 6],
      [9, 7],
      [10, 7],
    ],
  },
  town_square: {
    name: 'Town Square',
    tiles: [
      [9, 7],
      [10, 6],
      [10, 7],
      [9, 6],
    ],
  },
  school: {
    name: 'Cedar Valley High',
    tiles: [
      [9, 9],
      [10, 9],
    ],
  },
  school_wing: {
    name: 'High School Wing',
    tiles: [
      [10, 9],
      [9, 9],
    ],
  },
  clinic: {
    name: 'Valley Clinic',
    tiles: [
      [9, 10],
      [10, 10],
    ],
  },
  clinic_wing: {
    name: 'Clinic Pavilion',
    tiles: [
      [10, 10],
      [9, 10],
    ],
  },
  depot: {
    name: 'Mill St. Depot',
    tiles: [
      [6, 13],
      [7, 13],
    ],
  },
  depot_maker: {
    name: 'Mill St. Workshop',
    tiles: [
      [7, 13],
      [6, 13],
    ],
  },
  main_street: {
    name: 'Main Street',
    tiles: [
      [7, 7],
      [6, 7],
      [11, 7],
      [6, 9],
      [7, 9],
    ],
  },
  main_market: {
    name: 'Main St. Block',
    tiles: [
      [11, 7],
      [7, 7],
      [6, 7],
    ],
  },
  main_newsroom: {
    name: 'Main St. Press',
    tiles: [
      [7, 9],
      [11, 7],
      [6, 9],
    ],
  },
  main_supper: {
    name: 'Main St. Supper Hall',
    tiles: [
      [11, 9],
      [7, 7],
      [6, 7],
    ],
  },
  main_postal: {
    name: 'Main St. Post',
    tiles: [
      [6, 9],
      [7, 9],
      [6, 7],
    ],
  },
  main_credit: {
    name: 'Main St. Commons',
    tiles: [
      [7, 9],
      [6, 9],
      [11, 7],
    ],
  },
  main_refurb: {
    name: 'Main St. West',
    tiles: [
      [4, 9],
      [3, 9],
      [6, 9],
    ],
  },
  main_craft: {
    name: 'Main St. Craft Row',
    tiles: [
      [3, 9],
      [4, 9],
      [6, 9],
    ],
  },
  rail_transfer: {
    name: 'Bridge Transfer Yard',
    tiles: [
      [13, 9],
      [13, 7],
      [14, 8],
    ],
  },
  time_commons: {
    name: 'Square Commons',
    tiles: [
      [11, 6],
      [10, 6],
      [10, 7],
    ],
  },
  main_road: {
    name: 'Main Street',
    tiles: [
      [8, 8],
      [7, 8],
      [10, 8],
      [6, 8],
      [9, 8],
    ],
  },
  ridge_road: {
    name: 'Ridge Road',
    tiles: [
      [4, 5],
      [4, 6],
      [5, 8],
      [6, 8],
    ],
  },
  bridge: {
    name: 'River Bridge',
    tiles: [
      [14, 8],
      [12, 8],
      [11, 8],
    ],
  },
  river_weir: {
    name: 'Old Mill Weir',
    tiles: [
      [15, 5],
      [14, 6],
      [15, 6],
    ],
  },
  river: {
    name: 'Cedar River',
    tiles: [
      [14, 9],
      [14, 7],
      [14, 10],
      [14, 6],
    ],
  },
  river_wetlands: {
    name: 'Cedar Riverbank',
    tiles: [
      [14, 12],
      [15, 5],
      [14, 13],
      [15, 7],
    ],
  },
  river_arts: {
    name: 'Riverfront Park',
    tiles: [
      [14, 13],
      [14, 14],
      [14, 12],
    ],
  },
  river_theater: {
    name: 'East Riverbank',
    tiles: [
      [15, 6],
      [15, 5],
      [15, 7],
    ],
  },
  river_amphitheater: {
    name: 'South River Bend',
    tiles: [
      [14, 15],
      [14, 14],
      [14, 13],
    ],
  },
  farm_barn: {
    name: 'Valley Farms',
    tiles: [
      [16, 11],
      [16, 4],
      [2, 15],
    ],
  },
  sw_farm_barn: {
    name: 'South Meadow Barn',
    tiles: [
      [2, 15],
      [1, 15],
      [3, 15],
    ],
  },
  farm: {
    name: 'Bottomland Farms',
    tiles: [
      [16, 10],
      [16, 12],
      [16, 6],
      [16, 5],
      [16, 13],
      [16, 4],
    ],
  },
  housing: {
    name: 'Valley Block',
    useTileLabel: true,
    tiles: [
      [6, 10],
      [7, 10],
      [11, 10],
      [6, 11],
      [7, 11],
      [10, 11],
      [9, 4],
      [10, 4],
    ],
  },
  housing_ridge: {
    name: 'Northside Block',
    tiles: [
      [6, 4],
      [7, 4],
      [6, 3],
      [7, 3],
    ],
  },
  maple_nursery: {
    name: 'Maple Ave.',
    tiles: [
      [9, 11],
      [11, 11],
    ],
  },
  maple_elder: {
    name: 'Maple Ave.',
    tiles: [
      [11, 11],
      [9, 11],
    ],
  },
};

const FLAG_TO_ANCHOR = [
  ['keystoneExpanded', 'ridge_expand'],
  ['geothermalVault', 'ridge_expand'],
  ['geothermalGasVault', 'ridge_expand'],
  ['hubSolarAnnex', 'ridge_expand'],
  ['hubEvapAnnex', 'ridge_expand'],
  ['ridgeObservatory', 'ridge'],
  ['dcApproved', 'ridge'],
  ['keystoneOnRidge', 'ridge'],
  ['meridianOnRidge', 'ridge'],
  ['ridgePreserve', 'ridge'],
  ['townFireBots', 'ridge'],
  ['noiseCapped', 'housing_ridge'],
  ['ridgeBuyouts', 'housing_ridge'],
  ['solarCoop', 'energy'],
  ['seasonalBatteryDome', 'energy'],
  ['corpBatteryYard', 'energy'],
  ['gasUtilityLock', 'energy'],
  ['dieselEmergency', 'energy'],
  ['gridExportProfit', 'energy'],
  ['regionalSolidarity', 'energy'],
  ['coopCompute', 'coop'],
  ['coopComputeSmall', 'coop'],
  ['coopProManagers', 'coop'],
  ['botLibrary', 'coop_yard'],
  ['makersGuild', 'depot_maker'],
  ['microfactoryCoop', 'depot_maker'],
  ['lightsOutFactory', 'depot_maker'],
  ['robotCrewsCoop', 'depot'],
  ['robotCrewsCorp', 'depot'],
  ['corpWarehouses', 'depot'],
  ['youthGuilds', 'school_wing'],
  ['schoolLocalAi', 'school'],
  ['schoolAiData', 'school'],
  ['preventiveCareFree', 'clinic_wing'],
  ['careCoopWing', 'clinic_wing'],
  ['pharmacyCoop', 'clinic_wing'],
  ['hybridClinic', 'clinic'],
  ['aiOnlyClinic', 'clinic'],
  ['medicDroneCoop', 'clinic'],
  ['corpAirMedic', 'clinic'],
  ['parksAndSports', 'clinic'],
  ['civicArtsCommons', 'river_arts'],
  ['openScienceLab', 'river_arts'],
  ['climateCluster', 'river_arts'],
  ['humanTheater', 'river_theater'],
  ['bathhouseCommons', 'river_theater'],
  ['hologramVenue', 'river_theater'],
  ['privateRiverSpa', 'river_theater'],
  ['wetlandsRestored', 'river_wetlands'],
  ['riverBarges', 'river'],
  ['microHydroCompute', 'river_weir'],
  ['corpRiverFreight', 'river'],
  ['kayakRiver', 'river'],
  ['agriCoop', 'farm_barn'],
  ['agriCorp', 'farm_barn'],
  ['orchardCannery', 'farm_barn'],
  ['corpPackingPlant', 'farm_barn'],
  ['agrivoltaics', 'farm'],
  ['districtHeatLoop', 'farm'],
  ['farmWaterProtected', 'farm'],
  ['farmsCutOff', 'farm'],
  ['coopMarket', 'main_market'],
  ['luxuryLofts', 'main_market'],
  ['localNewsroom', 'main_newsroom'],
  ['franchiseChains', 'main_street'],
  ['supperHalls', 'main_supper'],
  ['postalCommons', 'main_postal'],
  ['parcelLockers', 'main_postal'],
  ['creditUnionCoop', 'main_credit'],
  ['fintechKiosk', 'main_credit'],
  ['craftRowCoop', 'main_craft'],
  ['hybridCncCraft', 'main_craft'],
  ['railTransferCoop', 'rail_transfer'],
  ['nightFreightTolls', 'rail_transfer'],
  ['commonsTimeStudio', 'time_commons'],
  ['memberCreativeClub', 'time_commons'],
  ['timebankCoop', 'town_square'],
  ['gigCareApp', 'town_square'],
  ['wildflowerCorridors', 'farm'],
  ['corpPollinatorDrones', 'farm'],
  ['agriComputeBarn', 'sw_farm_barn'],
  ['evapAgriNode', 'sw_farm_barn'],
  ['solarHydroCommons', 'energy'],
  ['evapResearchAnnex', 'energy'],
  ['watershedRights', 'river_wetlands'],
  ['waterCreditMarket', 'river_wetlands'],
  ['riverWaterbus', 'river'],
  ['tollBridgeLane', 'bridge'],
  ['biosensorLab', 'clinic'],
  ['shuttleCoop', 'main_road'],
  ['corpRobotaxis', 'main_road'],
  ['corpStreets', 'main_road'],
  ['muniFiber', 'main_road'],
  ['streetCanopy', 'main_road'],
  ['carFreeMainSt', 'main_road'],
  ['darkSky', 'main_road'],
  ['civicHall', 'town_square'],
  ['sabbaticalCommons', 'town_square'],
  ['corpEventCenter', 'town_square'],
  ['storageUnits', 'town_square'],
  ['landTrust', 'housing'],
  ['luxurySubdivisions', 'housing'],
  ['auctionLots', 'housing'],
  ['elderCareCoop', 'maple_elder'],
  ['corpElderCare', 'maple_elder'],
  ['childcareCommons', 'maple_nursery'],
  ['franchiseCare', 'maple_nursery'],
  ['commonsCharter', 'town_hall'],
  ['centuryTrust', 'town_hall'],
  ['postLaborCharter', 'town_square'],
  ['enterpriseTowers', 'town_hall'],
];

const TAG_TO_ANCHOR = {
  'Data Center': 'ridge',
  Negotiation: 'ridge',
  Schools: 'school',
  Youth: 'school_wing',
  Health: 'clinic',
  Care: 'housing',
  Farms: 'farm',
  Water: 'farm',
  Energy: 'energy',
  'Main Street': 'main_street',
  Housing: 'housing',
  Neighborhoods: 'housing',
  Transit: 'main_road',
  Labor: 'depot',
  Jobs: 'depot',
  Craft: 'depot_maker',
  'Civic Press': 'main_newsroom',
  'Land & Water': 'river_wetlands',
  Community: 'town_square',
  Flourishing: 'town_square',
  Purpose: 'town_square',
  Budget: 'town_hall',
  Governance: 'town_hall',
  Charter: 'town_hall',
  Ownership: 'town_hall',
  Rights: 'town_hall',
};

export function inferAnchorKey(card) {
  if (card.anchor && (typeof card.anchor === 'string' ? ANCHOR_AREAS[card.anchor] : true)) {
    return card.anchor;
  }

  // Infer from option setFlags so pins land where results build
  const flags = new Set();
  for (const opt of card.options || []) {
    for (const fl of opt.setFlags || []) flags.add(fl);
  }
  for (const [flag, areaKey] of FLAG_TO_ANCHOR) {
    if (flags.has(flag)) return areaKey;
  }

  if (card.tag && TAG_TO_ANCHOR[card.tag]) {
    return TAG_TO_ANCHOR[card.tag];
  }
  return 'town_hall';
}

export function resolveCardAnchor(card, town, occupiedKeys = new Set()) {
  const spec = inferAnchorKey(card);

  // Explicit { u, v, name } tile anchor
  if (spec && typeof spec === 'object' && typeof spec.u === 'number' && typeof spec.v === 'number') {
    const tile = town?.get(spec.u, spec.v);
    return {
      u: spec.u,
      v: spec.v,
      placeName: spec.name || tile?.lot?.label || tile?.label || 'Cedar Valley',
    };
  }

  const area = ANCHOR_AREAS[spec] || ANCHOR_AREAS.town_hall;
  const occupiedCoords = [];
  for (const key of occupiedKeys) {
    const [ou, ov] = String(key).split(',').map(Number);
    if (Number.isFinite(ou) && Number.isFinite(ov)) occupiedCoords.push([ou, ov]);
  }
  const minDistToOccupied = (u, v) => {
    if (!occupiedCoords.length) return Infinity;
    let best = Infinity;
    for (const [ou, ov] of occupiedCoords) {
      const d = Math.hypot(u - ou, v - ov);
      if (d < best) best = d;
    }
    return best;
  };

  // Prefer the canonical tile when clear of nearby pins; otherwise pick the furthest unoccupied tile in the area
  let chosen = area.tiles[0];
  if (minDistToOccupied(chosen[0], chosen[1]) < 3) {
    let bestScore = -1;
    for (const [u, v] of area.tiles) {
      if (occupiedKeys.has(`${u},${v}`)) continue;
      const dist = minDistToOccupied(u, v);
      if (dist > bestScore) {
        bestScore = dist;
        chosen = [u, v];
      }
    }
  }

  // If every tile in the area is occupied by another pin, nudge to an adjacent unoccupied tile
  if (occupiedKeys.has(`${chosen[0]},${chosen[1]}`)) {
    const offsets = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [-1, 1], [1, -1], [-1, -1],
    ];
    for (const [du, dv] of offsets) {
      const nu = chosen[0] + du;
      const nv = chosen[1] + dv;
      if (town?.get(nu, nv) && !occupiedKeys.has(`${nu},${nv}`)) {
        chosen = [nu, nv];
        break;
      }
    }
  }

  const tile = town?.get(chosen[0], chosen[1]);
  const dynamicLabel = area.useTileLabel && tile?.lot?.label && !/Platted|Meadow|Open/.test(tile.lot.label)
    ? tile.lot.label
    : area.name;

  return {
    u: chosen[0],
    v: chosen[1],
    placeName: dynamicLabel,
  };
}

export function inferPinKind(card) {
  if (card.kind) return card.kind;
  const tag = card.tag || '';
  const role = (card.speaker?.role || '').toLowerCase();

  if (
    tag === 'Data Center' ||
    tag === 'Negotiation' ||
    role.includes('keystone') ||
    role.includes('meridian')
  ) {
    return 'offer';
  }
  if (
    tag === 'Rights' ||
    tag === 'Crisis' ||
    tag === 'Water' ||
    tag === 'Quality of Life' ||
    tag === 'Youth' ||
    tag === 'Care'
  ) {
    return 'ethics';
  }
  if (
    tag === 'Budget' ||
    tag === 'Governance' ||
    tag === 'Charter' ||
    tag === 'Transit' ||
    tag === 'Transition' ||
    tag === 'Energy' ||
    tag === 'Ownership'
  ) {
    return 'policy';
  }
  return 'request';
}

export function inferPinIcon(card, anchorKey) {
  if (card.icon) return card.icon;
  const area = typeof anchorKey === 'string' ? anchorKey : inferAnchorKey(card);
  const tag = card.tag || '';

  if (tag === 'Budget') return 'money';
  if (tag === 'Crisis' || tag === 'Rights') return 'alert';
  if (area === 'ridge' || area === 'ridge_expand' || area === 'coop') return 'server';
  if (area === 'coop_yard' || area === 'depot') return 'robot';
  if (area === 'depot_maker') return 'wrench';
  if (area === 'energy') return 'energy';
  if (area === 'school' || area === 'school_wing') return 'school';
  if (area === 'clinic' || area === 'clinic_wing') return 'clinic';
  if (area === 'farm' || area === 'farm_barn' || area === 'sw_farm_barn') return 'farm';
  if (area === 'river' || area === 'river_wetlands' || area === 'river_weir') return 'water';
  if (area === 'river_arts' || area === 'river_theater' || area === 'river_amphitheater') return 'arts';
  if (area === 'main_road' || area === 'ridge_road' || area === 'bridge' || area === 'rail_transfer') return 'road';
  if (area === 'main_refurb' || area === 'main_craft') return 'wrench';
  if (area === 'main_street' || area === 'main_market' || area === 'main_newsroom' || area === 'main_postal' || area === 'main_credit') return 'shop';
  if (area === 'time_commons') return 'arts';
  if (area === 'housing' || area === 'housing_ridge' || area === 'maple_nursery' || area === 'maple_elder') return 'home';
  return 'civic';
}

export function getDefaultOutcome(card) {
  if (!card) return { option: null, effects: {}, toast: 'Window passed with no action.' };

  if (card.defaultChoice) {
    const opt = (card.options || []).find((o) => o.id === card.defaultChoice);
    if (opt) return { option: opt };
  }

  if (card.defaultEffect) {
    return {
      option: null,
      effects: card.defaultEffect.effects || {},
      setFlags: card.defaultEffect.setFlags || null,
      clearFlags: card.defaultEffect.clearFlags || null,
      toast: card.defaultEffect.toast || `${card.title}: no action taken.`,
    };
  }

  // Fallback heuristic: prefer a $0 treasury status-quo option (often the last option)
  const opts = card.options || [];
  for (let i = opts.length - 1; i >= 0; i--) {
    const t = opts[i].effects?.treasury ?? 0;
    if (t === 0) return { option: opts[i] };
  }
  return { option: opts[opts.length - 1] || null };
}
