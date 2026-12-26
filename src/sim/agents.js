import { GRID_SIZE, isRoadTile } from './town.js';
import { refreshSidewalks } from './sidewalks.js';
import {
  WALKER_COLORS, syncWalkers, syncResidentWalkers, needsResidentSync,
  sitePurpose, stepWalkers,
} from './pedestrians.js';
import { syncTraffic, stepTraffic } from './traffic.js';
import {
  MAX_AMBIENT_DESKTOP,
  computeAutomationLevel,
  planAmbientMix,
} from './ambientDirector.js';

export { computeAutomationLevel, syncResidentWalkers };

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
  refreshSidewalks(town, world.roadTiles);
}

// The river widens across two cells on row 11. Turn with its tangent,
// keeping the bow clear of the bank on both sides of the bend.
function positionBoat(b) {
  const t = Math.max(0, Math.min(1, (b.v - 10.8) / 1.4));
  b.u = 14.5 + t * t * (3 - 2 * t) - b.dir * b.radius * Math.cos(b.turn);
  b.yaw = Math.atan(6 * t * (1 - t) / 1.4) + (b.dir < 0 ? Math.PI : 0) + b.turn;
}

function detectPhoneViewport(opts) {
  if (opts && typeof opts.isPhone === 'boolean') return opts.isPhone;
  if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
    return window.innerWidth < 840;
  }
  return false;
}

export function syncAgentCounts(world, state, town, opts = {}) {
  if (town) refreshRoadNetwork(world, town);
  const isPhone = detectPhoneViewport(opts);
  const plan = planAmbientMix(state, town, { isPhone, maxAgents: opts.maxAgents });

  world.roadStage = state.roadStage;
  world.automationLevel = plan.automation;
  world.corpShare = plan.corpShare;
  world.ambientCap = plan.cap;
  if (!world.deliveryBots) world.deliveryBots = [];
  if (!world.siteAgents) world.siteAgents = [];
  if (!world.siteEffects) world.siteEffects = [];

  syncTraffic(world, plan, town, state);
  syncWalkers(world, town, state, plan);

  // Reconcile site-specific agents (crews, picket lines, plaza idlers, high-mood gatherings)
  const prevSite = new Map(world.siteAgents.map((a) => [a.id, a]));
  world.siteAgents = plan.siteSpecs.map((spec, idx) => {
    const prev = prevSite.get(spec.id);
    if (prev && prev.kind === spec.kind && prev.owner === spec.owner && prev.tileU === spec.tileU && prev.tileV === spec.tileV) {
      prev.relaxed = spec.relaxed;
      prev.purpose = sitePurpose(spec);
      prev.hasCart = spec.hasCart;
      prev.zOff = spec.zOff;
      prev.baseU = spec.u;
      prev.baseV = spec.v;
      return prev;
    }
    return {
      ...spec,
      talking: false,
      purpose: sitePurpose(spec),
      baseU: spec.u,
      baseV: spec.v,
      color: WALKER_COLORS[(idx * 3 + Math.floor(spec.u)) % WALKER_COLORS.length],
    };
  });

  // Site effects (DC cooling shimmers & pipe water pulses)
  world.siteEffects = plan.siteEffects;

  // Drones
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

  // River boats
  if (!world.boats) world.boats = [];
  const existingBoats = new Map(world.boats.map((b) => [b.id, b]));
  world.boats = plan.boats.map((spec) => {
    const prev = existingBoats.get(spec.id);
    if (prev) {
      prev.owner = spec.owner;
      prev.color = spec.color;
      return prev;
    }
    const radius = spec.kind === 'kayak' ? 0.31 : 0.15;
    const boat = { ...spec, v: spec.v0, phase: spec.v0 * 0.7, turn: 0, radius };
    positionBoat(boat);
    return boat;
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

  stepTraffic(world, town, stepDt * speedMult);
  stepWalkers(world, town, state, stepDt * speedMult);

  const siteAgents = world.siteAgents || [];
  for (let i = 0; i < siteAgents.length; i++) {
    const a = siteAgents[i];
    if (a.talking) continue;
    if (a.kind === 'picket' || a.kind === 'solarCrew' || a.kind === 'worker') {
      const picket = a.kind === 'picket';
      a.phase += stepDt * a.speed * (picket ? 2.4 : 2.2) * speedMult;
      const cycle = a.phase * (picket ? 0.55 : 0.4);
      const previousU = a.u;
      a.u = a.baseU + Math.sin(cycle) * a.patrolSpan;
      a.du = Math.sign(Math.cos(cycle));
      a.dv = 0;
      a.state = 'walking';
      a.bobPhase = (a.bobPhase || 0) + Math.abs(a.u - previousU) * 20;
    } else if (a.kind === 'crewBot') {
      a.phase += stepDt * a.speed * 3.8 * speedMult;
      if (a.subRole === 'dcSolarBot') {
        a.u = a.baseU + Math.sin(a.phase * 0.35) * a.patrolSpan;
      } else {
        a.u = a.baseU + Math.sin(a.phase * 0.25) * a.patrolSpan;
      }
    } else if (a.kind === 'gather') {
      a.phase += stepDt * 3.0 * speedMult;
    } else if (a.kind === 'idle') {
      a.phase += stepDt * 1.4 * speedMult;
    }
  }

  for (const d of world.drones || []) {
    d.angle += d.speed * stepDt;
    d.u = d.cx + Math.cos(d.angle) * d.rx;
    d.v = d.cy + Math.sin(d.angle) * d.ry;
  }

  for (const b of world.boats || []) {
    // Sweep around the landing onto the return lane instead of reversing
    // into oncoming freight. Kayaks keep to the outer channel.
    const landing = b.dir > 0 ? 16.2 : 0.5;
    const step = b.speed * stepDt;
    if (b.turn || Math.abs(b.v - landing) < step) {
      b.turn += step / b.radius;
      b.v = landing + b.dir * b.radius * Math.sin(b.turn);
      if (b.turn >= Math.PI) {
        b.dir *= -1;
        b.turn = 0;
      }
    } else {
      b.v += b.dir * step * Math.abs(Math.cos(b.yaw));
    }
    positionBoat(b);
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
