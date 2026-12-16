import { GRID_SIZE, isRoadTile } from './town.js';
import { hash2 } from './rng.js';
import { getResidentAppearance } from '../data/residents.js';
import {
  LIVERIES,
  MAX_AMBIENT_DESKTOP,
  computeAutomationLevel,
  planAmbientMix,
} from './ambientDirector.js';

export { computeAutomationLevel };

const CAR_COLORS = ['#d85745', '#3e7fb5', '#e0a93b', '#4d9b6a', '#e8e4da', '#5b6778', '#c96f44'];
const HUMAN_TRUCK_COLORS = ['#c96b45', '#46739c', '#d4a23e', '#5d7c60', '#8d6448'];
const WALKER_COLORS = ['#e05a47', '#3a82b8', '#e5b142', '#3da674', '#8f5bc2', '#d97b38', '#f2ece1'];

const DIRS = [
  { du: 1, dv: 0 },
  { du: -1, dv: 0 },
  { du: 0, dv: 1 },
  { du: 0, dv: -1 },
];

// Reusable BFS scratch buffers for cheap road pathfinding (18x18 = 324 tiles)
const CELL_COUNT = GRID_SIZE * GRID_SIZE;
const bfsVisited = new Uint32Array(CELL_COUNT);
const bfsParent = new Int16Array(CELL_COUNT);
const bfsQueue = new Int16Array(CELL_COUNT);
let bfsStamp = 1;

function bfsRoadPath(town, su, sv, gu, gv) {
  if (!town) return [{ u: su, v: sv }];
  const startIdx = sv * GRID_SIZE + su;
  const goalIdx = gv * GRID_SIZE + gu;
  if (startIdx === goalIdx) return [{ u: su, v: sv }];

  bfsStamp += 1;
  if (bfsStamp >= 0xfffffff0) {
    bfsVisited.fill(0);
    bfsStamp = 1;
  }

  let head = 0;
  let tail = 0;
  bfsQueue[tail++] = startIdx;
  bfsVisited[startIdx] = bfsStamp;
  bfsParent[startIdx] = -1;

  let found = false;
  while (head < tail) {
    const cur = bfsQueue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cu = cur % GRID_SIZE;
    const cv = (cur - cu) / GRID_SIZE;
    for (let i = 0; i < 4; i++) {
      const nu = cu + DIRS[i].du;
      const nv = cv + DIRS[i].dv;
      if (nu < 0 || nv < 0 || nu >= GRID_SIZE || nv >= GRID_SIZE) continue;
      const nIdx = nv * GRID_SIZE + nu;
      if (bfsVisited[nIdx] === bfsStamp) continue;
      if (!isRoadTile(nu, nv, town)) continue;
      bfsVisited[nIdx] = bfsStamp;
      bfsParent[nIdx] = cur;
      bfsQueue[tail++] = nIdx;
    }
  }

  if (!found) {
    return [{ u: su, v: sv }];
  }

  const rev = [];
  let p = goalIdx;
  while (p !== -1) {
    const pu = p % GRID_SIZE;
    const pv = (p - pu) / GRID_SIZE;
    rev.push({ u: pu, v: pv });
    p = bfsParent[p];
  }
  rev.reverse();
  return rev;
}

function findNearestRoadTile(town, world, u, v) {
  if (isRoadTile(u, v, town)) return { u, v };

  // Prefer directly adjacent road tile (right in front of the building)
  let bestAdj = null;
  let bestAdjDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const nu = u + DIRS[i].du;
    const nv = v + DIRS[i].dv;
    if (nu >= 0 && nv >= 0 && nu < GRID_SIZE && nv < GRID_SIZE && isRoadTile(nu, nv, town)) {
      const d = Math.hypot(nu - 8, nv - 8);
      if (d < bestAdjDist) {
        bestAdjDist = d;
        bestAdj = { u: nu, v: nv };
      }
    }
  }
  if (bestAdj) return bestAdj;

  // Otherwise scan cached road tiles
  const roads = world?.roadTiles || [];
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const d = (r.u - u) * (r.u - u) + (r.v - v) * (r.v - v);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? { u: best.u, v: best.v } : { u: 8, v: 8 };
}

function findLot(town, pred, nearU = 8, nearV = 8) {
  if (!town?.tiles) return null;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < town.tiles.length; i++) {
    const t = town.tiles[i];
    if (!t.lot || !pred(t.lot, t)) continue;
    const d = (t.u - nearU) * (t.u - nearU) + (t.v - nearV) * (t.v - nearV);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best ? { u: best.u, v: best.v } : null;
}

function sideOffsetToward(roadTile, buildingTile, defaultSide) {
  const du = buildingTile.u - roadTile.u;
  const dv = buildingTile.v - roadTile.v;
  const ox = du > 0 ? 0.84 : du < 0 ? 0.16 : defaultSide;
  const oy = dv > 0 ? 0.84 : dv < 0 ? 0.16 : defaultSide;
  return { ox, oy };
}

function resolveResidentEndpoints(res, town, state, world) {
  const flags = state?.flags || {};
  const text = `${res.job || ''} ${res.situation || ''}`.toLowerCase();
  const lostWork =
    res.status === 'struggling' &&
    /(lost|cut|parked|part-time|behind|shuttered|unemployed|trimmed|scrambling|pricing rentals|late shift|bills)/.test(text);

  const squareLot = findLot(town, (l) => l.role === 'civic_square', 9, 6) || { u: 9, v: 6 };
  const mainShopFallback =
    findLot(town, (l) => l.role === 'commercial' && l.level > 0, 8, 8) || squareLot;

  // Determine home anchor (residents whose tileRole === 'work' live in a distinct nearby home)
  let homeTile = { u: res.u, v: res.v };
  if (res.tileRole === 'work') {
    if (res.id === 'rosa' || res.driftRole === 'clinic') {
      homeTile =
        findLot(town, (l) => l.role === 'residential' && l.level > 0, 11, 11) || { u: 11, v: 11 };
    } else if (res.id === 'mei' || res.driftRole === 'shop') {
      homeTile =
        findLot(town, (l) => l.role === 'residential' && l.level > 0, 10, 4) || { u: 10, v: 4 };
    } else if (res.id === 'tessa' || res.driftRole === 'farm') {
      // Tessa lives on her east-bank farm and walks across the river bridge to town/market
      homeTile = { u: res.u, v: res.v };
    } else {
      homeTile =
        findLot(town, (l) => l.role === 'residential' && l.level > 0, res.u, res.v) || { u: 6, v: 10 };
    }
  }

  // Determine daily destination from CURRENT job/status/flags
  let destTile = mainShopFallback;
  if (lostWork) {
    // Struggling + job loss/squeeze -> lingers at the town square / plaza instead of work
    destTile = squareLot;
  } else if (res.id === 'dale' || res.driftRole === 'worker') {
    const atCoopOrMakers = Boolean(
      flags.robotCrewsCoop ||
        flags.makersGuild ||
        /co-?op|maker|guild|bot|solar|mechanic|repair/.test(text),
    );
    if (atCoopOrMakers) {
      destTile =
        findLot(town, (l) => l.role === 'depot' && (l.archetype === 'robot_coop' || l.archetype === 'makers_guild'), 7, 13) ||
        findLot(town, (l) => l.role === 'coop_site' && l.level >= 2, 6, 6) ||
        findLot(town, (l) => l.role === 'depot', 6, 13) ||
        squareLot;
    } else {
      // Truck depot / river highway along Main Street near Cedar River bridge
      destTile = { u: 13, v: 8 };
    }
  } else if (res.id === 'rosa' || res.driftRole === 'clinic') {
    destTile =
      findLot(town, (l) => l.role === 'clinic' && l.level > 0, 9, 10) ||
      { u: res.u, v: res.v };
  } else if (res.id === 'tessa' || res.driftRole === 'farm') {
    // Walks between her east-bank farm near the river and the Main St. market / town square
    destTile = flags.coopMarket
      ? findLot(town, (l) => l.role === 'commercial' && l.level > 0, 11, 7) || squareLot
      : { u: 10, v: 7 };
  } else if (res.id === 'jaylen' || res.driftRole === 'youth') {
    destTile =
      findLot(town, (l) => l.role === 'school' && l.level > 0, 9, 9) ||
      squareLot;
  } else if (res.id === 'mei' || res.driftRole === 'shop') {
    destTile =
      (town?.get(res.u, res.v)?.lot?.level > 0 ? { u: res.u, v: res.v } : null) ||
      findLot(town, (l) => l.role === 'commercial' && l.level > 0, 7, 7) ||
      mainShopFallback;
  } else if (res.id === 'priya' || res.driftRole === 'tech') {
    if (flags.coopCompute && /co-?op|commons|open/.test(text)) {
      destTile = findLot(town, (l) => l.role === 'coop_site' && l.level > 0, 6, 6) || squareLot;
    } else {
      destTile =
        findLot(town, (l) => l.role === 'tech_plateau', 3, 2) ||
        { u: 3, v: 2 };
    }
  }

  let homeRoad = findNearestRoadTile(town, world, homeTile.u, homeTile.v);
  let destRoad = findNearestRoadTile(town, world, destTile.u, destTile.v);

  // Guarantee non-trivial loop even if a lot resolved onto the same road tile
  if (homeRoad.u === destRoad.u && homeRoad.v === destRoad.v) {
    const fallbackRoad = homeRoad.u === 8 && homeRoad.v === 8 ? { u: 11, v: 8 } : { u: 8, v: 8 };
    destRoad = findNearestRoadTile(town, world, fallbackRoad.u, fallbackRoad.v);
    destTile = destRoad;
  }

  return { homeTile, destTile, homeRoad, destRoad };
}

function makeResidentWalker(res, idx, town, state, world) {
  const { homeTile, destTile, homeRoad, destRoad } = resolveResidentEndpoints(res, town, state, world);
  const path = bfsRoadPath(town, homeRoad.u, homeRoad.v, destRoad.u, destRoad.v);
  const side = idx % 2 === 0 ? 0.16 : 0.84;
  const speed = 0.44 + (idx % 3) * 0.05;

  // Start already walking partway along the route so the town is immediately alive
  const frac = 0.18 + ((idx * 0.13) % 0.62);
  const maxStep = Math.max(0, path.length - 2);
  const startStep = Math.min(maxStep, Math.floor(frac * Math.max(1, path.length - 1)));
  const curTile = path[startStep] || homeRoad;
  const nextTile = path[Math.min(path.length - 1, startStep + 1)] || curTile;
  const subT = path.length > 1 ? (frac * (path.length - 1)) - startStep : 0;

  const u = curTile.u + side + (nextTile.u - curTile.u) * Math.max(0, Math.min(0.9, subT));
  const v = curTile.v + side + (nextTile.v - curTile.v) * Math.max(0, Math.min(0.9, subT));
  const du = nextTile.u - curTile.u;
  const dv = nextTile.v - curTile.v;

  return {
    id: res.id,
    name: res.name,
    job: res.job,
    status: res.status,
    appearance: getResidentAppearance(res),
    u,
    v,
    side,
    speed,
    bobPhase: idx * 1.3,
    facingX: du - dv >= 0 ? 1 : -1,
    state: 'walking',
    pauseTimer: 0,
    goingToDest: true,
    legCount: 0,
    homeTile,
    destTile,
    homeRoad,
    destRoad,
    path,
    pathIndex: Math.min(path.length - 1, startStep + 1),
  };
}

export function syncResidentWalkers(world, state, town) {
  if (!world.residentWalkers) world.residentWalkers = [];
  const residents = state?.residents;
  if (!Array.isArray(residents) || !town || world.roadTiles.length === 0) {
    world.residentWalkers.length = 0;
    return;
  }

  const prevById = new Map();
  for (let i = 0; i < world.residentWalkers.length; i++) {
    const w = world.residentWalkers[i];
    prevById.set(w.id, w);
  }

  const next = [];
  for (let i = 0; i < residents.length; i++) {
    const res = residents[i];
    if (!res || res.status === 'left') continue;
    const existing = prevById.get(res.id);
    if (existing && existing.name === res.name) {
      existing.status = res.status;
      existing.job = res.job;
      existing.appearance = getResidentAppearance(res);
      next.push(existing);
    } else {
      next.push(makeResidentWalker(res, i, town, state, world));
    }
  }
  world.residentWalkers = next;
}

function needsResidentSync(world, state) {
  const residents = state?.residents;
  const walkers = world.residentWalkers || [];
  if (!Array.isArray(residents)) return walkers.length > 0;
  let activeCount = 0;
  for (let i = 0; i < residents.length; i++) {
    const r = residents[i];
    if (!r || r.status === 'left') continue;
    const w = walkers[activeCount];
    if (!w || w.id !== r.id || w.name !== r.name) return true;
    w.status = r.status;
    if (w.job !== r.job) {
      w.job = r.job;
      w.appearance = getResidentAppearance(r);
    }
    activeCount++;
  }
  return activeCount !== walkers.length;
}

function stepResidentWalkers(world, town, state, stepDt, speedMult) {
  const walkers = world.residentWalkers;
  if (!walkers || walkers.length === 0) return;
  const residents = state?.residents || [];

  for (let i = 0; i < walkers.length; i++) {
    const w = walkers[i];
    if (w.state === 'paused') {
      w.pauseTimer -= stepDt * speedMult;
      if (w.pauseTimer <= 0) {
        // Routine restart: re-derive destination from current job/status/flags
        const res = residents.find((r) => r.id === w.id);
        w.goingToDest = !w.goingToDest;
        w.legCount += 1;
        if (res) {
          const ep = resolveResidentEndpoints(res, town, state, world);
          w.homeTile = ep.homeTile;
          w.destTile = ep.destTile;
          w.homeRoad = ep.homeRoad;
          w.destRoad = ep.destRoad;
        }
        const curU = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.u)));
        const curV = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.v)));
        const startRoad = findNearestRoadTile(town, world, curU, curV);
        const targetRoad = w.goingToDest ? w.destRoad : w.homeRoad;
        w.path = bfsRoadPath(town, startRoad.u, startRoad.v, targetRoad.u, targetRoad.v);
        w.pathIndex = w.path.length > 1 ? 1 : 0;
        w.state = 'walking';
      }
      continue;
    }

    const wp = w.path[w.pathIndex];
    if (!wp) {
      w.state = 'paused';
      w.pauseTimer = 2.4;
      continue;
    }

    const isLast = w.pathIndex === w.path.length - 1;
    let tx = wp.u + w.side;
    let ty = wp.v + w.side;
    if (isLast) {
      const building = w.goingToDest ? w.destTile : w.homeTile;
      const off = sideOffsetToward(wp, building, w.side);
      tx = wp.u + off.ox;
      ty = wp.v + off.oy;
    }

    const dx = tx - w.u;
    const dy = ty - w.v;
    const dist = Math.hypot(dx, dy);
    const move = w.speed * stepDt * speedMult;
    w.bobPhase += stepDt * 9.5 * speedMult;

    if (Math.abs(dx - dy) > 0.002) {
      w.facingX = dx - dy >= 0 ? 1 : -1;
    }

    if (dist <= move || dist < 0.002) {
      w.u = tx;
      w.v = ty;
      if (w.pathIndex < w.path.length - 1) {
        w.pathIndex += 1;
      } else {
        w.state = 'paused';
        const h = hash2(w.legCount + i * 17, (state?.month || 0) + 11, 53);
        w.pauseTimer = 2.0 + h * 1.8; // 2.0 - 3.8 s pause beside the building
      }
    } else {
      w.u += (dx / dist) * move;
      w.v += (dy / dist) * move;
    }
  }
}

export function createAgentWorld(town) {
  const world = {
    roadTiles: [],
    mainStreetTiles: [],
    vehicles: [],
    deliveryBots: [],
    walkers: [],
    siteAgents: [],
    siteEffects: [],
    residentWalkers: [],
    drones: [],
    boats: [],
    puffs: [],
    clouds: [
      { u: 2, v: 13, size: 1.8, speed: 0.14 },
      { u: 10, v: 4, size: 2.3, speed: 0.11 },
      { u: 15, v: 11, size: 1.6, speed: 0.16 },
    ],
    smokeTimer: 0,
    automationLevel: 0,
    corpShare: 0.5,
    ambientCap: MAX_AMBIENT_DESKTOP,
  };
  refreshRoadNetwork(world, town);
  return world;
}

export function refreshRoadNetwork(world, town) {
  world.roadTiles = [];
  world.mainStreetTiles = [];
  for (let v = 0; v < GRID_SIZE; v++) {
    for (let u = 0; u < GRID_SIZE; u++) {
      if (isRoadTile(u, v, town)) {
        world.roadTiles.push({ u, v });
        if (v === 8 || (u >= 5 && u <= 12 && v >= 5 && v <= 11)) {
          world.mainStreetTiles.push({ u, v });
        }
      }
    }
  }
}

function pickNextRoadDir(u, v, curDu, curDv, town) {
  const opts = [];
  for (let i = 0; i < 4; i++) {
    const d = DIRS[i];
    const nu = u + d.du;
    const nv = v + d.dv;
    if (nu >= 0 && nv >= 0 && nu < GRID_SIZE && nv < GRID_SIZE && isRoadTile(nu, nv, town)) {
      const isReverse = d.du === -curDu && d.dv === -curDv;
      opts.push({ du: d.du, dv: d.dv, isReverse });
    }
  }
  if (!opts.length) return { du: 0, dv: 0 };
  const nonRev = opts.filter((o) => !o.isReverse);
  const pool = nonRev.length ? nonRev : opts;
  const straight = pool.find((o) => o.du === curDu && o.dv === curDv);
  if (straight && Math.random() < 0.58) return straight;
  return pool[Math.floor(Math.random() * pool.length)];
}

function riverCenterU(v) {
  if (v <= 10.4) return 14.5;
  if (v >= 11.6) return 15.5;
  const t = (v - 10.4) / 1.2;
  const smooth = t * t * (3 - 2 * t);
  return 14.5 + smooth;
}

function detectPhoneViewport(opts) {
  if (opts && typeof opts.isPhone === 'boolean') return opts.isPhone;
  if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
    return window.innerWidth < 840;
  }
  return false;
}

function resolveRouteDestRoad(dest, town, world) {
  if (dest === 'ridge') return findNearestRoadTile(town, world, 3, 3);
  if (dest === 'diesel') return findNearestRoadTile(town, world, 2, 11);
  if (dest === 'coop') return findNearestRoadTile(town, world, 6, 6);
  return findNearestRoadTile(town, world, 8, 8);
}

function makeRoutedVehicle(spec, town, world) {
  const hubRoad = findNearestRoadTile(town, world, spec.hubU ?? 12, spec.hubV ?? 8);
  const destRoad = resolveRouteDestRoad(spec.dest, town, world);
  const path = bfsRoadPath(town, hubRoad.u, hubRoad.v, destRoad.u, destRoad.v);
  const frac = 0.15 + Math.random() * 0.65;
  const maxStep = Math.max(0, path.length - 2);
  const startStep = Math.min(maxStep, Math.floor(frac * Math.max(1, path.length - 1)));
  const cur = path[startStep] || hubRoad;
  const nxt = path[Math.min(path.length - 1, startStep + 1)] || cur;
  const du = Math.sign(nxt.u - cur.u);
  const dv = Math.sign(nxt.v - cur.v);

  return {
    id: spec.id,
    kind: spec.kind,
    owner: spec.owner,
    style: spec.style || null,
    dest: spec.dest,
    hubRoad,
    destRoad,
    routed: true,
    goingToDest: true,
    pauseTimer: 0,
    path,
    pathIndex: Math.min(path.length - 1, startStep + 1),
    u: cur.u + 0.5,
    v: cur.v + 0.5,
    tu: nxt.u + 0.5,
    tv: nxt.v + 0.5,
    du: du || 1,
    dv,
    speed: spec.speed,
    color: spec.color,
  };
}

function makeFreeVehicle(kind, owner, town, world) {
  const tile = world.roadTiles[Math.floor(Math.random() * world.roadTiles.length)];
  const dir = pickNextRoadDir(tile.u, tile.v, 0, 0, town);
  let speed = 1.15 + Math.random() * 0.45;
  let color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  if (kind === 'humanTruck') {
    speed = 0.88 + Math.random() * 0.24;
    color = HUMAN_TRUCK_COLORS[Math.floor(Math.random() * HUMAN_TRUCK_COLORS.length)];
  } else if (kind === 'autoTruck') {
    speed = owner === 'corp' ? 1.05 + Math.random() * 0.22 : 0.88 + Math.random() * 0.18;
    color = LIVERIES[owner].body;
  } else if (kind === 'robotaxi') {
    speed = 1.25 + Math.random() * 0.28;
    color = LIVERIES.corp.body;
  } else if (kind === 'shuttle') {
    speed = 0.96 + Math.random() * 0.2;
    color = LIVERIES.coop.body;
  }
  return {
    kind,
    owner,
    routed: false,
    u: tile.u + 0.5,
    v: tile.v + 0.5,
    tu: tile.u + dir.du + 0.5,
    tv: tile.v + dir.dv + 0.5,
    du: dir.du,
    dv: dir.dv,
    speed,
    color,
  };
}

function makeDeliveryBot(owner, town, world) {
  const pool = world.mainStreetTiles.length > 0 ? world.mainStreetTiles : world.roadTiles;
  const tile = pool[Math.floor(Math.random() * pool.length)];
  const dir = pickNextRoadDir(tile.u, tile.v, 0, 0, town);
  const side = Math.random() < 0.5 ? 0.14 : 0.86;
  // Nuance: co-op bots move a bit calmer than corporate delivery swarms
  const speed = owner === 'corp' ? 0.56 + Math.random() * 0.18 : 0.42 + Math.random() * 0.14;
  return {
    kind: 'deliveryBot',
    owner,
    u: tile.u + side,
    v: tile.v + side,
    tu: tile.u + dir.du + side,
    tv: tile.v + dir.dv + side,
    du: dir.du,
    dv: dir.dv,
    side,
    speed,
    phase: Math.random() * Math.PI * 2,
  };
}

function reconcilePool(list, targetCount, factory) {
  if (list.length > targetCount) {
    list.length = targetCount;
  } else {
    while (list.length < targetCount) {
      list.push(factory());
    }
  }
  return list;
}

export function syncAgentCounts(world, state, town, opts = {}) {
  if (town) refreshRoadNetwork(world, town);
  const isPhone = detectPhoneViewport(opts);
  const plan = planAmbientMix(state, town, { isPhone, maxAgents: opts.maxAgents });

  world.automationLevel = plan.automation;
  world.corpShare = plan.corpShare;
  world.ambientCap = plan.cap;
  if (!world.deliveryBots) world.deliveryBots = [];
  if (!world.siteAgents) world.siteAgents = [];
  if (!world.siteEffects) world.siteEffects = [];

  // 1. Reconcile road vehicles by kind & owner
  if (world.roadTiles.length > 0) {
    const cars = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'car'),
      plan.vehicles.car,
      () => makeFreeVehicle('car', 'human', town, world),
    );
    const humanTrucks = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'humanTruck'),
      plan.vehicles.humanTruck,
      () => makeFreeVehicle('humanTruck', 'human', town, world),
    );
    const autoTrucksCorp = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'autoTruck' && v.owner === 'corp'),
      plan.vehicles.autoTruck.corp,
      () => makeFreeVehicle('autoTruck', 'corp', town, world),
    );
    const autoTrucksCoop = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'autoTruck' && v.owner === 'coop'),
      plan.vehicles.autoTruck.coop,
      () => makeFreeVehicle('autoTruck', 'coop', town, world),
    );
    const robotaxis = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'robotaxi'),
      plan.vehicles.robotaxi,
      () => makeFreeVehicle('robotaxi', 'corp', town, world),
    );
    const shuttles = reconcilePool(
      world.vehicles.filter((v) => v.kind === 'shuttle'),
      plan.vehicles.shuttle,
      () => makeFreeVehicle('shuttle', 'coop', town, world),
    );

    // Routed service vans & fuel tankers reconciled by stable id
    const prevRouted = new Map(world.vehicles.filter((v) => v.routed && v.id).map((v) => [v.id, v]));
    const routed = [];
    for (let i = 0; i < plan.vehicles.serviceVan.corp; i++) {
      const id = `van_corp_${i}`;
      const existing = prevRouted.get(id);
      if (existing) {
        routed.push(existing);
      } else {
        routed.push(
          makeRoutedVehicle(
            {
              id,
              kind: 'serviceVan',
              owner: 'corp',
              dest: 'ridge',
              hubU: i === 0 ? 12 : 8,
              hubV: 8,
              speed: 1.05,
              color: LIVERIES.corp.body,
            },
            town,
            world,
          ),
        );
      }
    }
    for (let i = 0; i < plan.vehicles.serviceVan.coop; i++) {
      const id = `van_coop_${i}`;
      const existing = prevRouted.get(id);
      if (existing) {
        routed.push(existing);
      } else {
        routed.push(
          makeRoutedVehicle(
            {
              id,
              kind: 'serviceVan',
              owner: 'coop',
              dest: state?.flags?.equityDeal ? 'ridge' : 'coop',
              hubU: 11,
              hubV: 8,
              speed: 0.92,
              color: LIVERIES.coop.body,
            },
            town,
            world,
          ),
        );
      }
    }
    for (const tSpec of plan.vehicles.fuelTankers) {
      const existing = prevRouted.get(tSpec.id);
      if (existing && existing.dest === tSpec.dest) {
        routed.push(existing);
      } else {
        routed.push(
          makeRoutedVehicle(
            {
              id: tSpec.id,
              kind: 'fuelTanker',
              owner: 'corp',
              style: tSpec.style,
              dest: tSpec.dest,
              hubU: tSpec.dest === 'diesel' ? 12 : 13,
              hubV: 8,
              speed: 0.84,
              color: LIVERIES.corp.body,
            },
            town,
            world,
          ),
        );
      }
    }

    world.vehicles = [
      ...cars,
      ...humanTrucks,
      ...autoTrucksCorp,
      ...autoTrucksCoop,
      ...robotaxis,
      ...shuttles,
      ...routed,
    ];
  } else {
    world.vehicles.length = 0;
  }

  // 2. Reconcile 6-wheel sidewalk delivery bots by livery
  if (world.mainStreetTiles.length > 0 || world.roadTiles.length > 0) {
    const corpBots = reconcilePool(
      world.deliveryBots.filter((b) => b.owner === 'corp'),
      plan.deliveryBots.corp,
      () => makeDeliveryBot('corp', town, world),
    );
    const coopBots = reconcilePool(
      world.deliveryBots.filter((b) => b.owner === 'coop'),
      plan.deliveryBots.coop,
      () => makeDeliveryBot('coop', town, world),
    );
    world.deliveryBots = [...corpBots, ...coopBots];
  } else {
    world.deliveryBots.length = 0;
  }

  // 3. Reconcile sidewalk human walkers
  while (world.walkers.length < plan.walkers && world.mainStreetTiles.length > 0) {
    const tile = world.mainStreetTiles[Math.floor(Math.random() * world.mainStreetTiles.length)];
    const dir = pickNextRoadDir(tile.u, tile.v, 0, 0, town);
    const side = Math.random() < 0.5 ? 0.14 : 0.86;
    world.walkers.push({
      u: tile.u + side,
      v: tile.v + side,
      tu: tile.u + dir.du + side,
      tv: tile.v + dir.dv + side,
      du: dir.du,
      dv: dir.dv,
      side,
      speed: 0.32 + Math.random() * 0.22,
      bobPhase: Math.random() * Math.PI * 2,
      color: WALKER_COLORS[Math.floor(Math.random() * WALKER_COLORS.length)],
      carryingBot: false,
    });
  }
  if (world.walkers.length > plan.walkers) {
    world.walkers.length = plan.walkers;
  }
  for (let i = 0; i < world.walkers.length; i++) {
    world.walkers[i].carryingBot = i < plan.botLibraryCarriers;
  }

  // 4. Reconcile site-specific agents (crews, picket lines, plaza idlers, high-mood gatherings)
  const prevSite = new Map(world.siteAgents.map((a) => [a.id, a]));
  world.siteAgents = plan.siteSpecs.map((spec, idx) => {
    const prev = prevSite.get(spec.id);
    if (prev && prev.kind === spec.kind && prev.owner === spec.owner && prev.tileU === spec.tileU && prev.tileV === spec.tileV) {
      prev.relaxed = spec.relaxed;
      prev.hasCart = spec.hasCart;
      prev.zOff = spec.zOff;
      prev.baseU = spec.u;
      prev.baseV = spec.v;
      return prev;
    }
    return {
      ...spec,
      baseU: spec.u,
      baseV: spec.v,
      color: WALKER_COLORS[(idx * 3 + Math.floor(spec.u)) % WALKER_COLORS.length],
    };
  });

  // 5. Site effects (DC cooling shimmers & pipe water pulses)
  world.siteEffects = plan.siteEffects;

  // 6. Drones
  if (!world.drones) world.drones = [];
  const existingDrones = new Map(world.drones.map((d) => [d.id, d]));
  world.drones = plan.drones.map((spec) => {
    const prev = existingDrones.get(spec.id);
    if (prev) {
      prev.owner = spec.owner;
      return prev;
    }
    return {
      ...spec,
      angle: spec.phase,
      u: spec.cx + Math.cos(spec.phase) * spec.rx,
      v: spec.cy + Math.sin(spec.phase) * spec.ry,
    };
  });

  // 7. River boats
  if (!world.boats) world.boats = [];
  const existingBoats = new Map(world.boats.map((b) => [b.id, b]));
  world.boats = plan.boats.map((spec) => {
    const prev = existingBoats.get(spec.id);
    if (prev) {
      prev.owner = spec.owner;
      prev.color = spec.color;
      return prev;
    }
    return {
      ...spec,
      v: spec.v0,
      u: riverCenterU(spec.v0) + spec.lane,
      phase: spec.v0 * 0.7,
    };
  });

  syncResidentWalkers(world, state, town);
}

export function getAmbientSummary(world) {
  const deliveryBot = { corp: 0, coop: 0, total: 0 };
  const crewBot = { corp: 0, coop: 0, total: 0 };
  const autoTruckByLivery = { corp: 0, coop: 0 };
  const serviceVan = { corp: 0, coop: 0, total: 0 };
  const drone = { corp: 0, coop: 0, total: 0 };
  const boat = { corp: 0, coop: 0, kayak: 0, total: 0 };

  let car = 0;
  let humanTruck = 0;
  let autoTruck = 0;
  let fuelTanker = 0;
  let robotaxi = 0;
  let shuttle = 0;
  let walker = (world?.walkers || []).length;
  let worker = 0;
  let idle = 0;
  let picket = 0;
  let gather = 0;
  let solarCrew = 0;

  for (const v of world?.vehicles || []) {
    if (v.kind === 'car') car++;
    else if (v.kind === 'humanTruck') humanTruck++;
    else if (v.kind === 'autoTruck') {
      autoTruck++;
      if (v.owner === 'corp') autoTruckByLivery.corp++;
      else autoTruckByLivery.coop++;
    } else if (v.kind === 'serviceVan') {
      serviceVan.total++;
      if (v.owner === 'corp') serviceVan.corp++;
      else serviceVan.coop++;
    } else if (v.kind === 'fuelTanker') fuelTanker++;
    else if (v.kind === 'robotaxi') robotaxi++;
    else if (v.kind === 'shuttle') shuttle++;
  }

  for (const b of world?.deliveryBots || []) {
    deliveryBot.total++;
    if (b.owner === 'corp') deliveryBot.corp++;
    else deliveryBot.coop++;
  }

  for (const a of world?.siteAgents || []) {
    if (a.kind === 'crewBot') {
      crewBot.total++;
      if (a.owner === 'corp') crewBot.corp++;
      else crewBot.coop++;
    } else if (a.kind === 'solarCrew') solarCrew++;
    else if (a.kind === 'worker') worker++;
    else if (a.kind === 'idle') idle++;
    else if (a.kind === 'picket') picket++;
    else if (a.kind === 'gather') gather++;
  }

  for (const d of world?.drones || []) {
    drone.total++;
    if (d.owner === 'corp') drone.corp++;
    else drone.coop++;
  }

  for (const bt of world?.boats || []) {
    boat.total++;
    if (bt.kind === 'corp_barge') boat.corp++;
    else if (bt.kind === 'coop_barge') boat.coop++;
    else boat.kayak++;
  }

  const robotsCorp = deliveryBot.corp + crewBot.corp + autoTruckByLivery.corp + robotaxi + drone.corp;
  const robotsCoop = deliveryBot.coop + crewBot.coop + autoTruckByLivery.coop + drone.coop;
  const total =
    (world?.vehicles || []).length +
    (world?.deliveryBots || []).length +
    walker +
    (world?.siteAgents || []).length +
    drone.total +
    boat.total;

  return {
    automationLevel: +(world?.automationLevel ?? 0).toFixed(3),
    corpShare: +(world?.corpShare ?? 0.5).toFixed(3),
    total,
    cap: world?.ambientCap ?? MAX_AMBIENT_DESKTOP,
    robots: { corp: robotsCorp, coop: robotsCoop, total: robotsCorp + robotsCoop },
    deliveryBot,
    crewBot,
    autoTruck,
    autoTruckByLivery,
    humanTruck,
    serviceVan,
    fuelTanker,
    robotaxi,
    shuttle,
    car,
    walker,
    worker,
    idle,
    picket,
    gather,
    solarCrew,
    drone,
    boat,
  };
}

function stepRoutedVehicle(veh, town, world, stepDt, speedMult) {
  if (veh.pauseTimer > 0) {
    veh.pauseTimer -= stepDt * speedMult;
    if (veh.pauseTimer <= 0) {
      veh.goingToDest = !veh.goingToDest;
      veh.destRoad = resolveRouteDestRoad(veh.dest, town, world);
      const curU = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(veh.u)));
      const curV = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(veh.v)));
      const startRoad = findNearestRoadTile(town, world, curU, curV);
      const goalRoad = veh.goingToDest ? veh.destRoad : veh.hubRoad;
      veh.path = bfsRoadPath(town, startRoad.u, startRoad.v, goalRoad.u, goalRoad.v);
      veh.pathIndex = veh.path.length > 1 ? 1 : 0;
    }
    return;
  }

  const wp = veh.path && veh.path[veh.pathIndex];
  if (!wp) {
    veh.pauseTimer = 1.4;
    return;
  }

  const tx = wp.u + 0.5;
  const ty = wp.v + 0.5;
  const dx = tx - veh.u;
  const dy = ty - veh.v;
  const dist = Math.hypot(dx, dy);
  const move = veh.speed * stepDt * speedMult;

  if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      veh.du = dx >= 0 ? 1 : -1;
      veh.dv = 0;
    } else {
      veh.du = 0;
      veh.dv = dy >= 0 ? 1 : -1;
    }
  }

  if (dist <= move || dist < 0.002) {
    veh.u = tx;
    veh.v = ty;
    if (veh.pathIndex < veh.path.length - 1) {
      veh.pathIndex += 1;
    } else {
      veh.pauseTimer = 1.4;
    }
  } else {
    veh.u += (dx / dist) * move;
    veh.v += (dy / dist) * move;
  }
}

export function stepAgents(world, town, state, dt, opts = {}) {
  const stepDt = Math.min(dt, 0.08);
  const paused = Boolean(opts.paused);
  const speedMult = typeof opts.speedMult === 'number' ? opts.speedMult : 1;

  if (needsResidentSync(world, state)) {
    syncResidentWalkers(world, state, town);
  }

  if (paused) {
    return;
  }

  const vehicles = world.vehicles;
  for (let i = 0; i < vehicles.length; i++) {
    const veh = vehicles[i];
    if (veh.routed) {
      stepRoutedVehicle(veh, town, world, stepDt, speedMult);
      continue;
    }
    const dx = veh.tu - veh.u;
    const dy = veh.tv - veh.v;
    const dist = Math.hypot(dx, dy);
    const move = veh.speed * stepDt * speedMult;
    if (dist <= move || dist < 0.001) {
      veh.u = veh.tu;
      veh.v = veh.tv;
      const cu = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(veh.u)));
      const cv = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(veh.v)));
      const next = pickNextRoadDir(cu, cv, veh.du, veh.dv, town);
      veh.du = next.du;
      veh.dv = next.dv;
      veh.tu = cu + next.du + 0.5;
      veh.tv = cv + next.dv + 0.5;
    } else {
      veh.u += (dx / dist) * move;
      veh.v += (dy / dist) * move;
    }
  }

  const dBots = world.deliveryBots || [];
  for (let i = 0; i < dBots.length; i++) {
    const b = dBots[i];
    b.phase += stepDt * 6.5 * speedMult;
    const dx = b.tu - b.u;
    const dy = b.tv - b.v;
    const dist = Math.hypot(dx, dy);
    const move = b.speed * stepDt * speedMult;
    if (dist <= move || dist < 0.001) {
      b.u = b.tu;
      b.v = b.tv;
      const cu = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(b.u)));
      const cv = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(b.v)));
      const next = pickNextRoadDir(cu, cv, b.du, b.dv, town);
      b.du = next.du;
      b.dv = next.dv;
      b.tu = cu + next.du + b.side;
      b.tv = cv + next.dv + b.side;
    } else {
      b.u += (dx / dist) * move;
      b.v += (dy / dist) * move;
    }
  }

  const walkers = world.walkers;
  for (let i = 0; i < walkers.length; i++) {
    const w = walkers[i];
    w.bobPhase += stepDt * 9 * speedMult;
    const dx = w.tu - w.u;
    const dy = w.tv - w.v;
    const dist = Math.hypot(dx, dy);
    const move = w.speed * stepDt * speedMult;
    if (dist <= move || dist < 0.001) {
      w.u = w.tu;
      w.v = w.tv;
      const cu = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.u)));
      const cv = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.v)));
      const next = pickNextRoadDir(cu, cv, w.du, w.dv, town);
      w.du = next.du;
      w.dv = next.dv;
      w.tu = cu + next.du + w.side;
      w.tv = cv + next.dv + w.side;
    } else {
      w.u += (dx / dist) * move;
      w.v += (dy / dist) * move;
    }
  }

  const siteAgents = world.siteAgents || [];
  for (let i = 0; i < siteAgents.length; i++) {
    const a = siteAgents[i];
    if (a.kind === 'picket') {
      a.phase += stepDt * a.speed * 2.4 * speedMult;
      a.u = a.baseU + Math.sin(a.phase * 0.55) * a.patrolSpan;
    } else if (a.kind === 'crewBot') {
      a.phase += stepDt * a.speed * 3.8 * speedMult;
      if (a.subRole === 'dcSolarBot') {
        a.u = a.baseU + Math.sin(a.phase * 0.35) * a.patrolSpan;
      } else {
        a.u = a.baseU + Math.sin(a.phase * 0.25) * a.patrolSpan;
      }
    } else if (a.kind === 'solarCrew' || a.kind === 'worker') {
      a.phase += stepDt * a.speed * 2.2 * speedMult;
      a.u = a.baseU + Math.sin(a.phase * 0.4) * a.patrolSpan;
    } else if (a.kind === 'gather') {
      a.phase += stepDt * 3.0 * speedMult;
    } else if (a.kind === 'idle') {
      a.phase += stepDt * 1.4 * speedMult;
    }
  }

  stepResidentWalkers(world, town, state, stepDt, speedMult);

  for (const d of world.drones || []) {
    d.angle += d.speed * stepDt;
    d.u = d.cx + Math.cos(d.angle) * d.rx;
    d.v = d.cy + Math.sin(d.angle) * d.ry;
  }

  for (const b of world.boats || []) {
    b.v += b.dir * b.speed * stepDt;
    if (b.v > 16.2) {
      b.v = 16.2;
      b.dir = -1;
    } else if (b.v < 0.5) {
      b.v = 0.5;
      b.dir = 1;
    }
    b.u = riverCenterU(b.v) + b.lane;
    b.phase += stepDt * 3.2;
  }

  for (const c of world.clouds) {
    c.u += c.speed * stepDt;
    c.v -= c.speed * 0.25 * stepDt;
    if (c.u > GRID_SIZE + 3) {
      c.u = -3;
      c.v = 2 + Math.random() * 13;
    }
  }

  // Emit smoke, steam, and active construction/teardown dust plumes
  world.smokeTimer += stepDt;
  if (world.smokeTimer >= 0.34) {
    world.smokeTimer = 0;
    for (const tile of town.tiles) {
      const lot = tile.lot;
      if (!lot) continue;

      if (lot.phase === 'constructing' || lot.phase === 'teardown') {
        if (Math.random() < 0.45) {
          world.puffs.push({
            u: tile.u + 0.3 + Math.random() * 0.4,
            v: tile.v + 0.3 + Math.random() * 0.4,
            z: tile.elev + 0.55,
            age: 0,
            maxAge: 1.9,
            kind: 'dust',
          });
        }
        continue;
      }

      if (lot.role === 'tech_plateau' && lot.level > 0) {
        if (lot.power === 'gas' && Math.random() < 0.78) {
          const stackU = Math.random() < 0.5 ? 0.34 : 0.65;
          world.puffs.push({
            u: tile.u + stackU,
            v: tile.v + 0.33,
            z: tile.elev + (lot.level >= 3 ? 3.25 : 2.65),
            age: 0,
            maxAge: 3.4,
            kind: 'smoke',
          });
        }
        if (lot.cooling === 'river' && Math.random() < 0.78) {
          world.puffs.push({
            u: tile.u + 0.36,
            v: tile.v + 0.64,
            z: tile.elev + (lot.level >= 3 ? 3.0 : 2.4),
            age: 0,
            maxAge: 2.8,
            kind: 'steam',
          });
        }
      } else if (lot.role === 'energy_site' && (lot.archetype === 'diesel_yard' || lot.archetype === 'gas_peaker')) {
        const stackV = lot.archetype === 'diesel_yard' && Math.random() < 0.5 ? 0.66 : 0.28;
        world.puffs.push({
          u: tile.u + 0.7,
          v: tile.v + stackV,
          z: tile.elev + 1.9,
          age: 0,
          maxAge: 3.1,
          kind: lot.archetype === 'diesel_yard' ? 'diesel' : 'smoke',
        });
      } else if (lot.role === 'wetland_bank' && lot.archetype === 'climate_river_hall') {
        if (Math.random() < 0.6) {
          world.puffs.push({
            u: tile.u + 0.38,
            v: tile.v + 0.44,
            z: tile.elev + 2.35,
            age: 0,
            maxAge: 2.5,
            kind: 'steam',
          });
        }
      }
    }
  }

  for (let i = world.puffs.length - 1; i >= 0; i--) {
    const p = world.puffs[i];
    p.age += stepDt;
    p.z += stepDt * (p.kind === 'dust' ? 0.42 : 0.72);
    p.u += stepDt * 0.13;
    if (p.age >= p.maxAge) {
      world.puffs.splice(i, 1);
    }
  }
}
