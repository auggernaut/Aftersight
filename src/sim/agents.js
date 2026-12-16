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
  const world = {
    roadTiles: [],
    mainStreetTiles: [],
    vehicles: [],
    walkers: [],
    drones: [],
    boats: [],
    puffs: [],
    clouds: [
      { u: 2, v: 13, size: 1.8, speed: 0.14 },
      { u: 10, v: 4, size: 2.3, speed: 0.11 },
      { u: 15, v: 11, size: 1.6, speed: 0.16 },
    ],
    smokeTimer: 0,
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
  for (const d of DIRS) {
    const nu = u + d.du;
    const nv = v + d.dv;
    if (nu >= 0 && nv >= 0 && nu < GRID_SIZE && nv < GRID_SIZE && isRoadTile(nu, nv, town)) {
      const isReverse = d.du === -curDu && d.dv === -curDv;
      opts.push({ ...d, isReverse });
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

export function syncAgentCounts(world, state, town) {
  if (town) refreshRoadNetwork(world, town);

  const vitality = computeVitality(state);
  const hasCoopBots = Boolean(state.flags.robotCrewsCoop || state.flags.agriCoop);
  const hasCorpBots = Boolean(state.flags.robotCrewsCorp || state.flags.dcApproved);
  const hasCoopShuttles = Boolean(state.flags.shuttleCoop);
  const hasCorpTaxis = Boolean(state.flags.corpRobotaxis);
  const stageBonus = (state.roadStage || 0) * 2;

  const targetCars = Math.max(3, Math.min(24, Math.round(4 + (vitality / 100) * 14 + stageBonus - (hasCoopShuttles ? 3 : 0))));
  const targetBots = (hasCoopBots ? 5 : 0) + (hasCorpBots ? 3 : 0);
  const targetCoopShuttles = hasCoopShuttles ? 3 : 0;
  const targetCorpTaxis = hasCorpTaxis ? 3 : 0;
  const targetWalkers = Math.max(3, Math.min(38, Math.round(3 + Math.pow(vitality / 100, 1.35) * 32 + stageBonus + (hasCoopShuttles ? 4 : 0))));

  const spawnVehicle = (kind, botOwner = 'coop') => {
    const tile = world.roadTiles[Math.floor(Math.random() * world.roadTiles.length)];
    const dir = pickNextRoadDir(tile.u, tile.v, 0, 0, town);
    world.vehicles.push({
      u: tile.u + 0.5,
      v: tile.v + 0.5,
      tu: tile.u + dir.du + 0.5,
      tv: tile.v + dir.dv + 0.5,
      du: dir.du,
      dv: dir.dv,
      speed: kind === 'shuttle' ? 1.05 + Math.random() * 0.25 : kind === 'bot' ? 0.85 + Math.random() * 0.35 : 1.15 + Math.random() * 0.55,
      kind,
      botOwner,
      color: kind === 'shuttle'
        ? (botOwner === 'coop' ? '#25a87e' : '#9c54f0')
        : kind === 'bot'
          ? (botOwner === 'coop' ? '#29b885' : '#8b4be0')
          : CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
    });
  };

  if (world.roadTiles.length > 0) {
    let cars = world.vehicles.filter((v) => v.kind === 'car');
    let bots = world.vehicles.filter((v) => v.kind === 'bot');
    let coopShuttles = world.vehicles.filter((v) => v.kind === 'shuttle' && v.botOwner === 'coop');
    let corpTaxis = world.vehicles.filter((v) => v.kind === 'shuttle' && v.botOwner === 'keystone');

    if (cars.length > targetCars) cars = cars.slice(0, targetCars);
    if (bots.length > targetBots) bots = bots.slice(0, targetBots);
    if (coopShuttles.length > targetCoopShuttles) coopShuttles = coopShuttles.slice(0, targetCoopShuttles);
    if (corpTaxis.length > targetCorpTaxis) corpTaxis = corpTaxis.slice(0, targetCorpTaxis);

    world.vehicles = [...cars, ...bots, ...coopShuttles, ...corpTaxis];

    while (cars.length < targetCars) {
      spawnVehicle('car');
      cars.push(world.vehicles[world.vehicles.length - 1]);
    }
    while (bots.length < targetBots) {
      let botOwner = 'coop';
      if (hasCoopBots && hasCorpBots) botOwner = Math.random() < 0.6 ? 'coop' : 'keystone';
      else if (hasCorpBots) botOwner = 'keystone';
      spawnVehicle('bot', botOwner);
      bots.push(world.vehicles[world.vehicles.length - 1]);
    }
    while (coopShuttles.length < targetCoopShuttles) {
      spawnVehicle('shuttle', 'coop');
      coopShuttles.push(world.vehicles[world.vehicles.length - 1]);
    }
    while (corpTaxis.length < targetCorpTaxis) {
      spawnVehicle('shuttle', 'keystone');
      corpTaxis.push(world.vehicles[world.vehicles.length - 1]);
    }
  }

  while (world.walkers.length < targetWalkers && world.mainStreetTiles.length > 0) {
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
      speed: 0.32 + Math.random() * 0.24,
      bobPhase: Math.random() * Math.PI * 2,
      color: WALKER_COLORS[Math.floor(Math.random() * WALKER_COLORS.length)],
    });
  }
  if (world.walkers.length > targetWalkers) {
    world.walkers.length = targetWalkers;
  }

  // Sync flying drones (ridge fire-scout bots, civic patrol drones, corporate insurer drones)
  if (!world.drones) world.drones = [];
  const desiredDrones = [];
  if (state.flags.townFireBots) {
    desiredDrones.push(
      { id: 'fire_0', kind: 'fire_scout', cx: 2.6, cy: 2.4, rx: 1.9, ry: 1.7, speed: 0.48, phase: 0.4, z: 3.1 },
      { id: 'fire_1', kind: 'fire_scout', cx: 3.2, cy: 3.4, rx: 2.2, ry: 1.5, speed: -0.42, phase: 3.3, z: 3.4 }
    );
  }
  if (state.flags.surveillanceDrones) {
    desiredDrones.push(
      { id: 'patrol_0', kind: 'patrol', cx: 8.5, cy: 8.0, rx: 3.2, ry: 2.4, speed: 0.56, phase: 0.0, z: 3.3 },
      { id: 'patrol_1', kind: 'patrol', cx: 7.2, cy: 10.2, rx: 2.6, ry: 2.0, speed: -0.5, phase: 2.1, z: 3.0 },
      { id: 'patrol_2', kind: 'patrol', cx: 10.6, cy: 6.4, rx: 2.4, ry: 2.2, speed: 0.45, phase: 4.2, z: 3.5 }
    );
  }
  if (state.flags.insurerDrones) {
    desiredDrones.push(
      { id: 'insurer_0', kind: 'insurer', cx: 6.5, cy: 7.5, rx: 2.8, ry: 2.6, speed: 0.52, phase: 1.2, z: 2.9 },
      { id: 'insurer_1', kind: 'insurer', cx: 10.4, cy: 11.0, rx: 2.5, ry: 2.3, speed: -0.48, phase: 4.5, z: 3.1 }
    );
  }
  const existing = new Map(world.drones.map((d) => [d.id, d]));
  world.drones = desiredDrones.map((spec) => {
    const prev = existing.get(spec.id);
    if (prev) return prev;
    return {
      ...spec,
      angle: spec.phase,
      u: spec.cx + Math.cos(spec.phase) * spec.rx,
      v: spec.cy + Math.sin(spec.phase) * spec.ry,
    };
  });

  // Sync Cedar River watercraft: co-op solar barges, corporate autonomous freighters, or kayaks
  if (!world.boats) world.boats = [];
  const desiredBoats = [];
  if (state.flags.riverBarges) {
    desiredBoats.push(
      { id: 'coop_barge_0', kind: 'coop_barge', v0: 4.2, dir: 1, speed: 0.42, lane: -0.14, color: '#249975' },
      { id: 'coop_barge_1', kind: 'coop_barge', v0: 13.6, dir: -1, speed: 0.40, lane: 0.14, color: '#2b8f74' },
      { id: 'kayak_lane_0', kind: 'kayak', v0: 9.8, dir: 1, speed: 0.34, lane: 0.24, color: '#e57c3a' },
    );
  } else if (state.flags.corpRiverFreight) {
    desiredBoats.push(
      { id: 'corp_barge_0', kind: 'corp_barge', v0: 2.5, dir: 1, speed: 0.68, lane: -0.14, color: '#3b4252' },
      { id: 'corp_barge_1', kind: 'corp_barge', v0: 10.2, dir: 1, speed: 0.64, lane: 0.14, color: '#454c5e' },
      { id: 'corp_barge_2', kind: 'corp_barge', v0: 15.0, dir: -1, speed: 0.66, lane: -0.12, color: '#363c4a' },
    );
  } else if (state.flags.kayakRiver) {
    desiredBoats.push(
      { id: 'kayak_0', kind: 'kayak', v0: 3.4, dir: 1, speed: 0.34, lane: -0.16, color: '#e05d44' },
      { id: 'kayak_1', kind: 'kayak', v0: 10.6, dir: -1, speed: 0.32, lane: 0.18, color: '#e8aa35' },
      { id: 'kayak_2', kind: 'kayak', v0: 14.2, dir: -1, speed: 0.36, lane: -0.12, color: '#2aa887' },
    );
  } else if (state.forces.energyWater >= 62 && vitality >= 54) {
    desiredBoats.push(
      { id: 'kayak_calm_0', kind: 'kayak', v0: 5.5, dir: 1, speed: 0.30, lane: -0.14, color: '#e06748' },
      { id: 'kayak_calm_1', kind: 'kayak', v0: 13.4, dir: -1, speed: 0.28, lane: 0.16, color: '#e5a838' },
    );
  }
  const existingBoats = new Map(world.boats.map((b) => [b.id, b]));
  world.boats = desiredBoats.map((spec) => {
    const prev = existingBoats.get(spec.id);
    if (prev) return prev;
    return {
      ...spec,
      v: spec.v0,
      u: riverCenterU(spec.v0) + spec.lane,
      phase: spec.v0 * 0.7,
    };
  });
}

export function stepAgents(world, town, state, dt) {
  const stepDt = Math.min(dt, 0.08);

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
      } else if (lot.role === 'energy_site' && (lot.archetype === 'diesel_yard' || lot.archetype === 'gas_peaker')) {
        world.puffs.push({
          u: tile.u + 0.5,
          v: tile.v + 0.45,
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
