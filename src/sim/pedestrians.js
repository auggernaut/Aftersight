import { getResidentAppearance } from '../data/residents.js';
import { hash2 } from './rng.js';
import { findNearestRoadTile } from './roads.js';
import { sidewalkPath, stepSidewalk } from './sidewalks.js';

export const WALKER_COLORS = ['#e05a47', '#3a82b8', '#e5b142', '#3da674', '#8f5bc2', '#d97b38', '#f2ece1'];
const square = { u: 10, v: 7 };

function open(lot) {
  return lot && lot.level > 0 && lot.owner !== 'vacant' && lot.condition !== 'boarded' &&
    lot.phase !== 'constructing' && lot.phase !== 'teardown';
}

function address({ u, v }) {
  return { u, v };
}

function closest(town, role, u, v) {
  let best;
  let distance = Infinity;
  for (const tile of town.tiles) {
    if (tile.lot?.role !== role || !open(tile.lot)) continue;
    const d = Math.hypot(u - tile.u, v - tile.v);
    if (d < distance) {
      best = tile;
      distance = d;
    }
  }
  return best;
}

// Home is stable. Choose the next outing when leaving home, so a new job,
// a shuttered store or a newly built market doesn't teleport anyone.
function residentHome(res, town) {
  if (res.tileRole === 'home' || res.driftRole === 'farm') return address(res);
  const clinic = res.driftRole === 'clinic';
  return address(closest(town, 'residential', clinic ? 11 : 10, clinic ? 11 : 4) || { u: 6, v: 10 });
}

function residentTrip(res, town) {
  const text = (res.job + ' ' + res.situation).toLowerCase();
  const at = (archetype) => town.tiles.find(t => t.lot?.archetype === archetype && open(t.lot));
  if (res.status === 'struggling' && /lost|laid-off|cut|parked|behind|shuttered|unemployed|scrambling|bills/.test(text)) {
    return [square, 'Checking the job board in the square'];
  }
  const job = (res.job || '').toLowerCase();
  if (/solar|energy builder|battery/.test(job)) {
    const solar = at('solar_field');
    if (solar) return [solar, 'Checking the panels out in the meadow'];
  }
  if (/rack|compute|board delegate/.test(job)) {
    const racks = at('coop_commons') || at('coop_annex');
    if (racks) return [racks, /delegate/.test(job) ? 'Heading to a co-op board meeting' : 'Checking the servers at ' + racks.lot.label];
  }
  switch (res.driftRole) {
    case 'worker': {
      if (/rail-pod/.test(job)) return [{ u: 13, v: 8 }, 'On dispatch duty by the river'];
      if (/restoration/.test(job) && at('wetland_park')) return [at('wetland_park'), 'Meeting the crew at the wetlands'];
      const shop = at('makers_guild') || at('robot_coop');
      if (shop) return [shop, 'Heading to the workshop on Mill Street'];
      if (/mechanic|repair|guild/.test(text) && at('machine_shop')) return [at('machine_shop'), 'Taking a repair job at the machine shop'];
      return [{ u: 13, v: 8 }, 'Meeting a driver by the river bridge'];
    }
    case 'clinic': {
      if (/community care/.test(job)) {
        const visit = closest(town, 'residential', 6, 4);
        if (visit) return [visit, 'Checking in on a neighbor at home'];
      }
      const clinic = closest(town, 'clinic', res.u, res.v);
      if (clinic) return [clinic, 'Heading to the clinic for the next shift'];
      break;
    }
    case 'farm': {
      const market = at('coop_market') || at('supper_hall');
      if (market) return [market, 'Dropping off a produce order at ' + market.lot.label];
      return [square, 'Meeting a buyer for the harvest in the square'];
    }
    case 'youth': {
      if (/recent grad/.test(job)) return [square, 'Looking for rental notices in the square'];
      if (/apprentice|workshop|craftsperson|builder|tinkerer/.test(job)) {
        const shop = at('makers_guild') || at('machine_shop');
        if (shop) return [shop, 'Heading to the workshop on Mill Street'];
        return [square, 'Meeting friends to work on a project'];
      }
      const school = closest(town, 'school', 9, 9);
      if (school) return [school, 'Walking over to the high school'];
      break;
    }
    case 'shop': {
      if (/market vendor/.test(job) && at('coop_market')) return [at('coop_market'), 'Setting up a stall at the co-op market'];
      const shop = town.get(res.u, res.v)?.lot;
      if (open(shop) && shop.archetype !== 'luxury_lofts') return [res, 'Opening up at ' + shop.label];
      break;
    }
    case 'tech': {
      if (!/ridge|keystone/.test(job) && at('coop_commons')) return [at('coop_commons'), 'Checking the servers at the compute co-op'];
      const ridge = closest(town, 'tech_plateau', 3, 2);
      if (ridge) return [ridge, 'Heading up to the data center on Cedar Ridge'];
      return [{ u: 3, v: 2 }, 'Taking a screen break up on Cedar Ridge'];
    }
  }
  return [square, 'Meeting a friend in the square'];
}

function errand(lot) {
  switch (lot.archetype) {
    case 'bot_library': return 'Returning a borrowed bot to the lending shed';
    case 'makers_guild': return 'Taking a broken lamp to the workshop';
    case 'coop_market': return 'Picking up vegetables at the co-op market';
    case 'supper_hall': return 'Helping cook dinner at the supper hall';
    case 'coop_commons': return 'Has a terminal booked at the compute co-op';
  }
  if (lot.role === 'clinic') return 'Due for a checkup at the clinic';
  if (lot.role === 'school') return 'Picking up their child after class';
  if (lot.role === 'civic_square') return 'Meeting friends at the square';
  if (lot.role !== 'commercial' || ['luxury_lofts', 'enterprise_tower'].includes(lot.archetype)) return null;
  if (/Hardware/.test(lot.label)) return 'Fixing a door at home and picking up a new hinge at the hardware store';
  if (/Diner/.test(lot.label)) return 'Meeting a friend for lunch at the diner';
  if (/Grocer/.test(lot.label)) return 'Off to the grocer for milk and eggs';
  if (/Bike/.test(lot.label)) return 'Picking up their bike from the repair shop';
  if (/Books/.test(lot.label)) return 'Picking up a book that just came in at the bookstore';
  return 'Stopping by ' + lot.label;
}

function neighborhoodTrip(w, town) {
  const places = [];
  for (const tile of town.tiles) {
    const lot = tile.lot;
    if (!open(lot)) continue;
    if (['clinic', 'school'].includes(lot.role) && lot.slotIndex !== 0) continue;
    if (lot.role === 'civic_square' && lot.slotIndex !== 3) continue;
    const purpose = errand(lot);
    if (!purpose) continue;
    if (lot.archetype === 'bot_library') {
      if (w.carryingBot) return [tile, purpose];
      continue;
    }
    places.push([tile, purpose]);
  }
  // Cycle errands between outings, offset so a crowd doesn't converge on
  // the same shop when the monthly plan adds more people.
  if (!places.length) return [square, 'Out for a walk to the square'];
  return places[(w.index + w.legCount / 2) % places.length];
}

function depart(w, world, town, res) {
  if (w.goingToDest) {
    const [dest, purpose] = res ? residentTrip(res, town) : neighborhoodTrip(w, town);
    w.destTile = address(dest);
    w.destRoad = findNearestRoadTile(town, world, dest.u, dest.v);
    w.path = sidewalkPath(town, w.homeRoad, w.destRoad, w.homeTile, w.destTile);
    w.purpose = purpose;
    if (w.path.length < 2) {
      // In a declining town two sites may share the same access point.
      // Take a real outing instead of repeatedly arriving at the same door.
      w.destTile = square;
      w.destRoad = findNearestRoadTile(town, world, square.u, square.v);
      w.path = sidewalkPath(town, w.homeRoad, w.destRoad, w.homeTile, w.destTile);
      w.purpose = 'Meeting a neighbor in the square';
    }
  } else {
    w.path = sidewalkPath(town, w.destRoad, w.homeRoad, w.destTile, w.homeTile);
    const place = town.get(w.destTile.u, w.destTile.v)?.lot?.label;
    w.purpose = res?.driftRole === 'farm' ? 'Walking back to the farm'
      : place ? 'Heading home from ' + place : 'Heading home';
  }
  // Arrivals from opposite directions stand either side of the same door.
  // Depart from that actual spot to keep a return trip continuous.
  const last = w.path.at(-1);
  const near = w.path.at(-2);
  last.u += (near.u - last.u) * 0.3;
  last.v += (near.v - last.v) * 0.3;
  if (w.legCount) w.path[0] = { u: w.u, v: w.v, crossing: false };
  w.pathIndex = 1;
  w.state = 'walking';
  w.crossing = false;
}

function makeWalker(index, world, town, state, res, homeTile, carryingBot = false) {
  const w = {
    index,
    id: res?.id || 'neighbor-' + index,
    homeTile,
    homeRoad: findNearestRoadTile(town, world, homeTile.u, homeTile.v),
    // Ten metres per block. Keep walking speeds distinct from a jog.
    speed: res ? ({ dale: .14, rosa: .137, tessa: .115, jaylen: .158, mei: .119, priya: .144 }[res.id] ?? .13)
      : .107 + hash2(index, state.seed) * .041,
    bobPhase: index * 1.3,
    goingToDest: true,
    legCount: 0,
    pauseTimer: 0,
    talking: false,
    carryingBot,
    color: WALKER_COLORS[index % WALKER_COLORS.length],
  };
  depart(w, world, town, res);

  // Stagger walkers along the route, always starting on a sidewalk.
  const path = w.path;
  const fraction = res ? 0.18 + (index * 0.13) % 0.62 : 0.12 + hash2(index, 43) * 0.65;
  let start = Math.floor(fraction * (path.length - 1));
  while (start > 0 && path[start + 1].crossing) start--;
  const a = path[start];
  const b = path[start + 1];
  w.pathIndex = start + 1;
  w.u = (a.u + b.u) / 2;
  w.v = (a.v + b.v) / 2;
  const dist = Math.hypot(b.u - a.u, b.v - a.v);
  w.du = (b.u - a.u) / dist;
  w.dv = (b.v - a.v) / dist;
  return w;
}

export function syncWalkers(world, town, state, plan) {
  const count = world.roadTiles.length ? plan.walkers : 0;
  if (world.walkers.length < count) {
    const homes = town.tiles.filter(t => t.lot?.role === 'residential' && open(t.lot));
    for (let i = world.walkers.length; i < count; i++) {
      const home = homes[Math.floor((i + 0.5) * homes.length / count)] || { u: 6, v: 10 };
      world.walkers.push(makeWalker(i, world, town, state, null, address(home), i < plan.botLibraryCarriers));
    }
  }
  world.walkers.length = count;
  world.walkers.forEach((w, i) => { w.carryingBot = i < plan.botLibraryCarriers; });
}

export function syncResidentWalkers(world, state, town) {
  const old = new Map(world.residentWalkers.map(w => [w.id, w]));
  world.residentWalkers = [];
  if (!town || !world.roadTiles.length) return;
  for (const [i, res] of (state?.residents || []).entries()) {
    if (!res || res.status === 'left') continue;
    const prev = old.get(res.id);
    const walker = prev?.name === res.name ? prev : makeWalker(i, world, town, state, res, residentHome(res, town));
    walker.name = res.name;
    walker.status = res.status;
    walker.job = res.job;
    walker.appearance = getResidentAppearance(res);
    world.residentWalkers.push(walker);
  }
}

export function needsResidentSync(world, state) {
  let i = 0;
  for (const res of state?.residents || []) {
    if (!res || res.status === 'left') continue;
    const w = world.residentWalkers[i++];
    if (w?.id !== res.id || w.name !== res.name || w.status !== res.status || w.job !== res.job) return true;
  }
  return i !== world.residentWalkers.length;
}

export function stepWalkers(world, town, state, dt) {
  for (const group of [world.residentWalkers, world.walkers]) {
    for (const w of group) {
      if (w.talking) continue;
      if (w.state === 'paused') {
        w.pauseTimer -= dt;
        if (w.pauseTimer > 0) continue;
        w.goingToDest = !w.goingToDest;
        w.legCount++;
        const res = group === world.residentWalkers && state.residents.find(r => r.id === w.id);
        depart(w, world, town, res);
      }
      if (!stepSidewalk(world, w, dt)) continue;

      // Face the front door, clear of the traffic lane, while at the stop.
      const lot = w.goingToDest ? w.destTile : w.homeTile;
      const dx = lot.u + 0.5 - w.u;
      const dy = lot.v + 0.5 - w.v;
      const length = Math.hypot(dx, dy);
      w.du = dx / length;
      w.dv = dy / length;
      w.pauseTimer = 1.6 + hash2(w.index, w.legCount, state.seed) * 1.7;
      if (!w.goingToDest) w.purpose = 'Just arrived home';
    }
  }
}

export function sitePurpose(a) {
  switch (a.kind) {
    case 'picket': return 'On strike with the crew for a fair deal';
    case 'solarCrew': return a.hasCart ? 'Testing the panels in this row' : 'Checking the wiring on the solar field';
    case 'worker': return a.id.startsWith('agri') ? 'Tending crops alongside the farm robots' : 'Helping run the workshop';
    case 'gather':
      if (a.subRole === 'supper') return 'Sharing a hot meal with the neighbors';
      if (a.subRole === 'market') return 'Looking for something fresh for dinner';
      return 'Catching up with friends in the square';
    case 'idle': return a.relaxed ? 'Spending a free afternoon in the square' : 'Asking around about work';
  }
}
