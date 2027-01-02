import { GRID_SIZE, isRoadTile, WEST_CITY, EAST_CITY } from './town.js';
import { hash2 } from './rng.js';
import { bfsRoadPath } from './roads.js';
import { crosswalkGap, sidewalkPath, stepSidewalk } from './sidewalks.js';
import { LIVERIES } from './ambientDirector.js';

const CAR_COLORS = ['#d85745', '#3e7fb5', '#e0a93b', '#4d9b6a', '#e8e4da', '#5b6778', '#c96f44'];
const LANE = 0.18;
const CURB = 0.235;
// Distances are measured from the axle midpoint to the bumper in ten-metre
// tiles. Queues, crossings, contact shadows and pointer hits share this size.
const HALF_LENGTH = {
  car: 0.18, robotaxi: 0.225, shuttle: 0.309, humanTruck: 0.25, autoTruck: 0.25,
  fuelTanker: 0.25, serviceVan: 0.195, deliveryBot: 0.081,
};

// Pick a loading point on a straight block or a dead end, never a junction,
// crosswalk or bridge. Some sites (farms, power plant) share an access road.
function collectStops(world, town) {
  world.junctions = new Map();
  const blocks = world.roadTiles.filter(({ u, v }) => {
    if (town.get(u, v).kind === 'bridge' || u === 0 || u === GRID_SIZE - 1) return false;
    const alongU = isRoadTile(u - 1, v, town) || isRoadTile(u + 1, v, town);
    const alongV = isRoadTile(u, v - 1, town) || isRoadTile(u, v + 1, town);
    if (alongU && alongV) {
      // Adjacent junctions share one box. Holding a car between the
      // back-to-back crosswalks would block both directions of travel.
      const key = v * GRID_SIZE + u;
      const box = world.junctions.get(key - 1)?.box || world.junctions.get(key - GRID_SIZE)?.box || {};
      world.junctions.set(key, { u: u + 0.5, v: v + 0.5, box });
    }
    return alongU !== alongV;
  });
  const stops = {
    west: [{ u: 0, v: 8, label: WEST_CITY, gate: -1, road: { u: 0, v: 8 } }],
    east: [{ u: GRID_SIZE - 1, v: 8, label: EAST_CITY, gate: 1, road: { u: GRID_SIZE - 1, v: 8 } }],
  };
  for (const { u, v, lot } of town.tiles) {
    if (!lot || lot.level <= 0 || lot.phase === 'teardown' || lot.owner === 'vacant' ||
        lot.condition === 'boarded' || (lot.phase === 'constructing' && !['energy_site', 'tech_plateau'].includes(lot.role)) ||
        ['vacant_weeds', 'ruin', 'empty', 'shuttered'].includes(lot.condition)) continue;
    let road;
    let distance = Infinity;
    for (const r of blocks) {
      const d = (r.u - u) ** 2 + (r.v - v) ** 2;
      if (d < distance) {
        road = r;
        distance = d;
      }
    }
    if (!road || (lot.role === 'farm_barn' && distance > 9)) continue;
    if (distance > 1 && ['residential', 'commercial'].includes(lot.role)) continue;
    (stops[lot.role] ??= []).push({ u, v, label: lot.label, road, role: lot.role });
  }
  return stops;
}

function pickStop(stops, roles, seed, from) {
  for (const role of roles) {
    const options = stops[role]?.filter(({ road }) =>
      !from || Math.abs(road.u - from.road.u) + Math.abs(road.v - from.road.v) >= 2);
    if (options?.length) return options[Math.floor(seed * options.length)];
  }
  return from?.road.u > GRID_SIZE / 2 ? stops.west[0] : stops.east[0];
}

// Roles are ordered fallbacks. Re-evaluate them at each round trip, so new
// homes and services start attracting visitors as soon as they open.
function assignment({ kind, index, dest }, round) {
  const city = (index + round) % 2 ? 'east' : 'west';
  switch (kind) {
    case 'serviceVan':
      return [['depot'], [dest === 'ridge' ? 'tech_plateau' : 'coop_site'], 'Making a service call', 'Returning to base'];
    case 'fuelTanker':
      return [[city], [dest === 'ridge' ? 'tech_plateau' : 'energy_site'], 'Delivering fuel', 'Returning to the fuel terminal'];
    case 'deliveryBot':
      return [['commercial', 'depot'], ['residential', 'clinic'], 'Dropping off an order', 'Collecting another order'];
    case 'humanTruck':
    case 'autoTruck':
      if (index % 4 === 0) return [['west'], ['east'], 'Hauling freight to the next city', 'Hauling freight to the next city'];
      if (index % 4 === 1) return [['farm_barn'], ['commercial', 'depot'], 'Delivering produce', 'Heading back to the farm'];
      return [['depot'], index % 4 === 2 ? [city] : ['commercial', 'clinic'], 'Delivering supplies', 'Returning to the depot'];
    case 'shuttle':
      return [['residential'], [['school', 'clinic', 'civic_square'][index % 3], 'commercial'], 'Town shuttle', 'Neighborhood shuttle'];
    case 'robotaxi':
      return [['residential'], [['commercial', 'clinic', 'civic_square'][index % 3], 'depot'], 'Dropping off a rider', 'Picking up a rider'];
    default:
      if (index % 5 === 4) return [[city], ['civic_square', 'commercial'], 'Visiting Cedar Valley', 'Driving back to the next city'];
      switch ((index + round) % 4) {
        case 0: return [['residential'], [city], 'Commuting to the next city', 'Coming home from work'];
        case 1: return [['residential'], ['commercial', 'civic_square'], 'Running errands', 'Driving home'];
        case 2: return [['residential'], ['school', 'clinic'], 'School run', 'Driving home'];
        case 3: return [['residential'], ['tech_plateau', 'depot', 'commercial'], 'Driving to work', 'Coming home from work'];
      }
  }
}

// Convert a road centerline to a right-hand lane. Quarter circles of different
// radii keep left and right turns in their own lanes. Store arc length to move
// at the same speed through short samples as along open stretches of highway.
function laneTrack(path, turnAround, startGate, endGate) {
  const track = [];
  const point = (u, v, du, dv, bend = false) => {
    const prev = track.at(-1);
    const s = prev ? prev.s + Math.hypot(u - prev.u, v - prev.v) : 0;
    track.push({ u, v, du, dv, bend, s });
  };
  const start = path[0];
  let du = path[1].u - start.u;
  let dv = path[1].v - start.v;
  const x = start.u + 0.5;
  const z = start.v + 0.5;
  if (turnAround && !startGate) {
    for (let i = 0; i <= 12; i++) {
      const c = Math.cos(i * Math.PI / 12);
      const s = Math.sin(i * Math.PI / 12);
      point(x + CURB * (dv * c - du * s), z - CURB * (du * c + dv * s),
        -du * c - dv * s, -dv * c + du * s, true);
    }
  } else {
    point(x + (startGate || 0) * 0.49 - dv * CURB, z + du * (startGate ? LANE : CURB), du, dv);
  }
  point(x + du * 0.44 - dv * LANE, z + dv * 0.44 + du * LANE, du, dv);

  for (let i = 1; i < path.length - 1; i++) {
    const { u, v } = path[i];
    const ou = path[i + 1].u - u;
    const ov = path[i + 1].v - v;
    if (du === ou && dv === ov) continue;
    const radius = 0.41 - (du * ov - dv * ou) * LANE;
    const cx = u + 0.5 + (ou - du) * 0.41;
    const cz = v + 0.5 + (ov - dv) * 0.41;
    const turn = { u: u + 0.5 + ou * 0.41, v: v + 0.5 + ov * 0.41 };
    for (let k = 0; k <= 6; k++) {
      const c = Math.cos(k * Math.PI / 12);
      const s = Math.sin(k * Math.PI / 12);
      point(cx + radius * (du * s - ou * c), cz + radius * (dv * s - ov * c),
        du * c + ou * s, dv * c + ov * s, true);
      track.at(-1).turn = turn;
    }
    turn.exit = track.at(-1).s;
    du = ou;
    dv = ov;
  }
  const end = path.at(-1);
  point(end.u + 0.5 - du * 0.44 - dv * LANE, end.v + 0.5 - dv * 0.44 + du * LANE, du, dv);
  point(end.u + 0.5 + (endGate || 0) * 0.49 - dv * CURB, end.v + 0.5 + du * (endGate ? LANE : CURB), du, dv);
  return track;
}

function placeVehicle(v, distance) {
  const track = v.track;
  v.distance = Math.min(distance, track.at(-1).s);
  let i = v.pathIndex;
  while (i < track.length - 1 && track[i].s < v.distance) i++;
  v.pathIndex = i;
  const a = track[i - 1];
  const b = track[i];
  const t = (v.distance - a.s) / (b.s - a.s);
  v.u = a.u + (b.u - a.u) * t;
  v.v = a.v + (b.v - a.v) * t;
  v.du = a.du + (b.du - a.du) * t;
  v.dv = a.dv + (b.dv - a.dv) * t;
  v.tu = b.u;
  v.tv = b.v;
}

function beginLeg(v, world, town) {
  const outbound = v.legCount % 2 === 0;
  if (outbound) {
    const round = v.legCount / 2;
    const [from, to, purpose, returning] = assignment(v, round);
    const stops = world.trafficStops;
    v.origin = v.destination || pickStop(stops, from, hash2(v.seed, 1));
    v.destination = pickStop(stops, to, hash2(v.seed, round + 2), v.origin);
    v.purpose = purpose;
    if (to[0] === 'school' && v.destination.role === 'clinic') v.purpose = 'Heading to an appointment';
    if (v.destination.gate && !to.includes('west') && !to.includes('east')) v.purpose = 'Heading to the next city';
    v.returning = returning;
  } else {
    [v.origin, v.destination] = [v.destination, v.origin];
    v.purpose = v.returning;
  }
  v.goingToDest = outbound;
  v.pathIndex = 1;
  const start = v.origin.road;
  const end = v.destination.road;
  if (v.kind === 'deliveryBot') {
    v.path = sidewalkPath(town, start, end, v.origin, v.destination);
    // Space a new fleet along its sidewalks, never midway through a crossing.
    let i = 0;
    if (v.legCount === 0) {
      i = Math.floor(hash2(v.seed, 4) * (v.path.length - 1));
      while (i > 0 && v.path[i + 1].crossing) i--;
    }
    v.pathIndex = i + 1;
    v.u = v.path[i].u;
    v.v = v.path[i].v;
    v.du = Math.sign(v.path[i + 1].u - v.u);
    v.dv = Math.sign(v.path[i + 1].v - v.v);
    return;
  }

  v.path = bfsRoadPath(town, start.u, start.v, end.u, end.v, v.legCount && !v.origin.gate ? v : null);
  const reverse = v.legCount > 0 && (v.path[1].u - start.u) * v.du + (v.path[1].v - start.v) * v.dv < 0;
  v.track = laneTrack(v.path, reverse, v.origin.gate, v.destination.gate);
  placeVehicle(v, 0);
}

export function syncTraffic(world, plan, town, state) {
  world.trafficStops = collectStops(world, town);
  const old = new Map([...world.vehicles, ...world.deliveryBots].map(v => [v.id, v]));
  const vehicles = [];
  const bots = [];
  const add = (kind, owner, count, speed, dest, tanker) => {
    for (let index = 0; index < count; index++) {
      const id = tanker?.id ?? kind + '_' + owner + '_' + index;
      const list = kind === 'deliveryBot' ? bots : vehicles;
      const existing = old.get(id);
      if (existing && existing.dest === dest) {
        list.push(existing);
        continue;
      }
      const seed = [...id].reduce((s, c) => Math.imul(s, 31) + c.charCodeAt(0), 7);
      const v = {
        id, kind, owner, index, seed, dest, style: tanker?.style,
        speed: speed * (0.92 + hash2(seed, 0) * 0.16), velocity: speed,
        color: owner === 'human' ? CAR_COLORS[index % CAR_COLORS.length] : LIVERIES[owner].body,
        ahead: new Float32Array(22), legCount: 0, pauseTimer: 0, routed: true, phase: 0, bobPhase: 0,
        halfLength: HALF_LENGTH[kind],
      };
      // One out of each three couriers walks. Keep the assignment across
      // round trips, including the return to pick up the next order.
      if (kind === 'deliveryBot' && index % 3 === 1) {
        v.humanoid = true;
        v.halfLength = 0.04;
        v.speed = v.velocity = 0.15 + hash2(seed, 0) * 0.025;
      }
      beginLeg(v, world, town);
      if (kind !== 'deliveryBot') {
        // Seed mid-trip without spawning vehicles on top of each other.
        for (let j = 0; j < 12; j++) {
          v.pathIndex = 1;
          placeVehicle(v, (0.1 + 0.8 * hash2(seed, j + 7)) * v.track.at(-1).s);
          if (list.every(a => Math.hypot(v.u - a.u, v.v - a.v) > 0.65)) break;
        }
      }
      list.push(v);
    }
  };

  if (world.roadTiles.length) {
    const mix = plan.vehicles;
    add('car', 'human', mix.car, 1.15);
    add('humanTruck', 'human', mix.humanTruck, 0.94);
    add('autoTruck', 'corp', mix.autoTruck.corp, 1.07);
    add('autoTruck', 'coop', mix.autoTruck.coop, 0.95);
    add('robotaxi', 'corp', mix.robotaxi, 1.17);
    add('shuttle', 'coop', mix.shuttle, 0.89);
    add('serviceVan', 'corp', mix.serviceVan.corp, 1.02, 'ridge');
    add('serviceVan', 'coop', mix.serviceVan.coop, 0.92, state.flags.equityDeal ? 'ridge' : 'coop');
    for (const t of mix.fuelTankers) add('fuelTanker', 'corp', 1, 0.84, t.dest, t);
    add('deliveryBot', 'corp', plan.deliveryBots.corp, 0.59);
    add('deliveryBot', 'coop', plan.deliveryBots.coop, 0.48);
  }
  world.vehicles = vehicles;
  world.deliveryBots = bots;
}

// Project a short stretch of each lane into a reusable buffer. This lets
// vehicles see each other around a corner and while turning out of a stop.
const STEP = 0.11;
function anticipate(v) {
  let index = v.pathIndex;
  for (let i = 0; i < v.ahead.length; i += 2) {
    const d = Math.min(v.distance + i * STEP / 2, v.track.at(-1).s);
    while (index < v.track.length - 1 && v.track[index].s < d) index++;
    const a = v.track[index - 1];
    const b = v.track[index];
    const t = (d - a.s) / (b.s - a.s);
    v.ahead[i] = a.u + t * (b.u - a.u);
    v.ahead[i + 1] = a.v + t * (b.v - a.v);
  }
}

// Closest to the conflict point goes first. Stable IDs break ties. A car
// waiting behind another in the same lane sees the leader at distance 0.
function yieldToTraffic(v, other) {
  if (Math.abs(other.u - v.u) > 1.55 || Math.abs(other.v - v.v) > 1.55) return;
  const dx = other.u - v.u;
  const dz = other.v - v.v;
  if (other.du * v.du + other.dv * v.dv > 0.9 && Math.abs(dx * v.dv - dz * v.du) < 0.21) {
    const gap = dx * v.du + dz * v.dv;
    const behind = gap > 0 ? v : other;
    behind.follow = Math.min(behind.follow, Math.max(0, (Math.abs(gap) - v.halfLength - other.halfLength - 0.07) * 3));
    return;
  }
  // The reservation already resolved priority at this junction.
  if (v.junction || other.junction) return;
  const a = v.ahead;
  const b = other.ahead;
  let nearest = Infinity;
  let mine, theirs;
  for (let i = 0; i < a.length && i < nearest; i += 2) {
    for (let j = 0; j < b.length && i + j < nearest; j += 2) {
      const dx = a[i] - b[j];
      const dz = a[i + 1] - b[j + 1];
      if (dx * dx + dz * dz < 0.29 ** 2) {
        nearest = i + j;
        mine = i * STEP / 2;
        theirs = j * STEP / 2;
      }
    }
  }
  if (!Number.isFinite(nearest)) return;
  const stop = v.halfLength + other.halfLength - 0.13;
  if (mine > theirs || (mine === theirs && v.id > other.id)) {
    v.limit = Math.min(v.limit, Math.max(0, (mine - stop) * 3));
  } else {
    other.limit = Math.min(other.limit, Math.max(0, (theirs - stop) * 3));
  }
}

function drivingSpeed(v, crossings) {
  const next = v.track[v.pathIndex];
  const remaining = v.track.at(-1).s - v.distance;
  let desired = next.bend && next.s - v.distance < 0.22 ? 0.55 : v.speed;
  if (!v.destination.gate) desired = Math.min(desired, Math.sqrt(3.6 * remaining));
  for (const w of crossings) {
    const gap = crosswalkGap(w, v);
    if (!w.crossing) {
      if (v.wait > 2.5) continue;
      // A driver already inside the junction must clear it first.
      if (Math.floor(v.u) === Math.floor(w.u) && Math.floor(v.v) === Math.floor(w.v)) continue;
    }
    if (gap > (w.crossing ? -v.halfLength : 0.08)) {
      desired = Math.min(desired, Math.max(0, (gap - 0.13) * 3));
    }
  }
  return desired;
}

export function stepTraffic(world, town, dt) {
  if (!world.vehicles.length && !world.deliveryBots.length) return;
  const crossings = [];
  for (const list of [world.walkers, world.residentWalkers, world.deliveryBots]) {
    for (const w of list) if (w.crossing || (!w.talking && w.state === 'waiting')) crossings.push(w);
  }
  // Keep the junction clear for one movement at a time. Stop behind
  // the zebra stripes until the closest approach has cleared the exit.
  const junctions = world.junctions;
  for (const v of world.vehicles) {
    const here = junctions.get(Math.floor(v.u) + GRID_SIZE * Math.floor(v.v));
    if (here) {
      here.box.owner = v;
      here.box.priority = -Infinity;
    }
    const u = v.u + v.du * 0.94;
    const z = v.v + v.dv * 0.94;
    const j = here ? null : junctions.get(Math.floor(u) + GRID_SIZE * Math.floor(z));
    v.junction = j;
    if (j) {
      v.gap = (j.u - v.u) * v.du + (j.v - v.v) * v.dv;
      const priority = v.gap - Math.min(v.wait || 0, 4) * 0.08;
      if (!j.box.owner || j.box.priority > priority) {
        j.box.owner = v;
        j.box.priority = priority;
      }
    }
  }
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    v.limit = v.speed;
    v.follow = v.speed;
    const owner = v.junction?.box.owner;
    if (owner && owner !== v) {
      const through = v.du * owner.du + v.dv * owner.dv < -0.99 &&
        v.track[v.pathIndex].s - v.distance > v.gap + 0.5 &&
        owner.track[owner.pathIndex].s - owner.distance > 0.85;
      if (!through) v.limit = Math.max(0, (v.gap - v.halfLength - 0.56) * 3);
    }
    if (!v.junction) anticipate(v);
    for (let j = 0; j < i; j++) yieldToTraffic(v, world.vehicles[j]);
  }
  for (const j of junctions.values()) j.box.owner = null;
  for (const list of [world.vehicles, world.deliveryBots]) {
    for (const v of list) {
      if (v.pauseTimer > 0) {
        v.pauseTimer -= dt;
        if (v.pauseTimer > 0) continue;
        v.legCount++;
        v.pauseTimer = 0;
        beginLeg(v, world, town);
      }
      if (v.kind === 'deliveryBot') {
        if (stepSidewalk(world, v, dt)) v.pauseTimer = 1.3;
        continue;
      }
      v.wait = v.velocity < 0.01 ? (v.wait || 0) + dt : 0;
      // At a stand-off on adjoining blocks, inch forward. The lead
      // vehicle and anyone already on a crosswalk retain priority.
      const limit = v.wait > 5 ? Math.max(0.17, v.limit) : v.limit;
      v.velocity = Math.min(v.velocity + dt * 1.7, drivingSpeed(v, crossings), v.follow, limit);
      placeVehicle(v, v.distance + v.velocity * dt);
      if (v.distance === v.track.at(-1).s) {
        v.velocity = 0;
        v.pauseTimer = v.destination.gate ? 2.8 : 1.1 + hash2(v.seed, v.legCount);
      }
    }
  }
}
