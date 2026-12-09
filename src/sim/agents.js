import { GRID_SIZE, isRoadTile } from './town.js';
import { computeVitality } from './state.js';

const CAR_COLORS = ['#d85745', '#3e7fb5', '#e0a93b', '#4d9b6a', '#e8e4da', '#5b6778', '#c96f44'];
const WALKER_COLORS = ['#e05a47', '#3a82b8', '#e5b142', '#3da674', '#8f5bc2', '#d97b38', '#f2ece1'];

const DIRS = [
  { du: 1, dv: 0 },
  { du: -1, dv: 0 },
  { du: 0, dv: 1 },
  { du: 0, dv: -1 },
];

export function createAgentWorld(town) {
  const roadTiles = [];
  const mainStreetTiles = [];
  for (let v = 0; v < GRID_SIZE; v++) {
    for (let u = 0; u < GRID_SIZE; u++) {
      if (isRoadTile(u, v)) {
        roadTiles.push({ u, v });
        if (v === 7 || (u >= 5 && u <= 10 && v >= 5 && v <= 8)) {
          mainStreetTiles.push({ u, v });
        }
      }
    }
  }

  return {
    roadTiles,
    mainStreetTiles,
    vehicles: [],
    walkers: [],
    puffs: [],
    clouds: [
      { u: 2, v: 12, size: 1.8, speed: 0.14 },
      { u: 9, v: 4, size: 2.3, speed: 0.11 },
      { u: 14, v: 10, size: 1.6, speed: 0.16 },
    ],
    smokeTimer: 0,
  };
}

function pickNextRoadDir(u, v, curDu, curDv) {
  const opts = [];
  for (const d of DIRS) {
    const nu = u + d.du;
    const nv = v + d.dv;
    if (nu >= 0 && nv >= 0 && nu < GRID_SIZE && nv < GRID_SIZE && isRoadTile(nu, nv)) {
      const isReverse = d.du === -curDu && d.dv === -curDv;
      opts.push({ ...d, isReverse });
    }
  }
  if (!opts.length) return { du: 0, dv: 0 };
  const nonRev = opts.filter((o) => !o.isReverse);
  const pool = nonRev.length ? nonRev : opts;
  // Slightly prefer continuing straight
  const straight = pool.find((o) => o.du === curDu && o.dv === curDv);
  if (straight && Math.random() < 0.58) return straight;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function syncAgentCounts(world, state) {
  const vitality = computeVitality(state);
  const hasCoopBots = Boolean(state.flags.robotCrewsCoop || state.flags.agriCoop);
  const hasCorpBots = Boolean(state.flags.robotCrewsCorp || state.flags.dcApproved);

  const targetCars = Math.max(4, Math.min(20, Math.round(4 + (vitality / 100) * 14)));
  const targetBots = (hasCoopBots ? 4 : 0) + (hasCorpBots ? 3 : 0);
  const targetVehicles = targetCars + targetBots;

  const targetWalkers = Math.max(4, Math.min(34, Math.round(3 + Math.pow(vitality / 100, 1.35) * 30)));

  while (world.vehicles.length < targetVehicles && world.roadTiles.length > 0) {
    const tile = world.roadTiles[Math.floor(Math.random() * world.roadTiles.length)];
    const dir = pickNextRoadDir(tile.u, tile.v, 0, 0);
    const isBot = world.vehicles.length >= targetCars;
    let botOwner = 'coop';
    if (isBot) {
      if (hasCoopBots && hasCorpBots) botOwner = Math.random() < 0.6 ? 'coop' : 'keystone';
      else if (hasCorpBots) botOwner = 'keystone';
    }
    world.vehicles.push({
      u: tile.u + 0.5,
      v: tile.v + 0.5,
      tu: tile.u + dir.du + 0.5,
      tv: tile.v + dir.dv + 0.5,
      du: dir.du,
      dv: dir.dv,
      speed: isBot ? 0.85 + Math.random() * 0.35 : 1.15 + Math.random() * 0.55,
      kind: isBot ? 'bot' : 'car',
      botOwner,
      color: isBot
        ? (botOwner === 'coop' ? '#29b885' : '#8b4be0')
        : CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
    });
  }
  if (world.vehicles.length > targetVehicles) {
    world.vehicles.length = targetVehicles;
  }

  while (world.walkers.length < targetWalkers && world.mainStreetTiles.length > 0) {
    const tile = world.mainStreetTiles[Math.floor(Math.random() * world.mainStreetTiles.length)];
    const dir = pickNextRoadDir(tile.u, tile.v, 0, 0);
    const side = Math.random() < 0.5 ? 0.14 : 0.86;
    world.walkers.push({
      u: tile.u + side,
      v: tile.v + side,
      tu: tile.u + dir.du + side,
      tv: tile.v + dir.dv + side,
      du: dir.du,
      dv: dir.dv,
      side,
      speed: 0.32 + Math.random() * 0.24,
      bobPhase: Math.random() * Math.PI * 2,
      color: WALKER_COLORS[Math.floor(Math.random() * WALKER_COLORS.length)],
    });
  }
  if (world.walkers.length > targetWalkers) {
    world.walkers.length = targetWalkers;
  }
}

export function stepAgents(world, town, state, dt) {
  const stepDt = Math.min(dt, 0.08);

  // Move vehicles along road centerlines
  for (const veh of world.vehicles) {
    const dx = veh.tu - veh.u;
    const dy = veh.tv - veh.v;
    const dist = Math.hypot(dx, dy);
    const move = veh.speed * stepDt;
    if (dist <= move || dist < 0.001) {
      veh.u = veh.tu;
      veh.v = veh.tv;
      const cu = Math.floor(veh.u);
      const cv = Math.floor(veh.v);
      const next = pickNextRoadDir(cu, cv, veh.du, veh.dv);
      veh.du = next.du;
      veh.dv = next.dv;
      veh.tu = cu + next.du + 0.5;
      veh.tv = cv + next.dv + 0.5;
    } else {
      veh.u += (dx / dist) * move;
      veh.v += (dy / dist) * move;
    }
  }

  // Move pedestrians along sidewalks
  for (const w of world.walkers) {
    w.bobPhase += stepDt * 9;
    const dx = w.tu - w.u;
    const dy = w.tv - w.v;
    const dist = Math.hypot(dx, dy);
    const move = w.speed * stepDt;
    if (dist <= move || dist < 0.001) {
      w.u = w.tu;
      w.v = w.tv;
      const cu = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.u)));
      const cv = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(w.v)));
      const next = pickNextRoadDir(cu, cv, w.du, w.dv);
      w.du = next.du;
      w.dv = next.dv;
      w.tu = cu + next.du + w.side;
      w.tv = cv + next.dv + w.side;
    } else {
      w.u += (dx / dist) * move;
      w.v += (dy / dist) * move;
    }
  }

  // Drift clouds gently across valley
  for (const c of world.clouds) {
    c.u += c.speed * stepDt;
    c.v -= c.speed * 0.25 * stepDt;
    if (c.u > GRID_SIZE + 3) {
      c.u = -3;
      c.v = 2 + Math.random() * 12;
    }
  }

  // Emit steam/smoke plumes from Keystone gas turbines or evaporative cooling towers
  world.smokeTimer += stepDt;
  if (world.smokeTimer >= 0.35) {
    world.smokeTimer = 0;
    for (const tile of town.tiles) {
      const lot = tile.lot;
      if (!lot) continue;
      if (lot.role === 'tech_plateau' && lot.level > 0) {
        if (lot.power === 'gas') {
          world.puffs.push({
            u: tile.u + 0.65,
            v: tile.v + 0.35,
            z: tile.elev + 2.5,
            age: 0,
            maxAge: 3.4,
            kind: 'smoke',
          });
        } else if (lot.cooling === 'river') {
          world.puffs.push({
            u: tile.u + 0.38,
            v: tile.v + 0.55,
            z: tile.elev + 2.2,
            age: 0,
            maxAge: 2.8,
            kind: 'steam',
          });
        }
      }
    }
  }

  // Update plumes
  for (let i = world.puffs.length - 1; i >= 0; i--) {
    const p = world.puffs[i];
    p.age += stepDt;
    p.z += stepDt * 0.72;
    p.u += stepDt * 0.14;
    if (p.age >= p.maxAge) {
      world.puffs.splice(i, 1);
    }
  }
}
