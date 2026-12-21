import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentWorld, stepAgents, syncAgentCounts } from '../src/sim/agents.js';
import { initResidents } from '../src/sim/residents.js';
import { stepSidewalk } from '../src/sim/sidewalks.js';
import { createInitialState } from '../src/sim/state.js';
import { createTown, evolveTown, isRoadTile } from '../src/sim/town.js';

function game(flags = {}) {
  const town = createTown();
  const state = createInitialState();
  state.residents = initResidents(town);
  state.flags = flags;
  evolveTown(town, state, { isInit: true });
  const world = createAgentWorld(town);
  syncAgentCounts(world, state, town);
  return { town, state, world };
}

function checkPavement(town, w) {
  const x = Math.floor(w.u);
  const y = Math.floor(w.v);
  const u = w.u - x;
  const v = w.v - y;
  const tile = town.get(x, y);
  if (tile.kind === 'bridge') {
    const inset = Math.min(v, 1 - v);
    assert.ok(inset > 0.125 && inset < 0.18, 'Use the bridge footway inside the rail');
    return;
  }
  assert.equal(tile.kind, 'road');
  const onU = Math.min(u, 1 - u) < 0.14;
  const onV = Math.min(v, 1 - v) < 0.14;
  if (onU && onV) return; // Corner
  if (onU && !isRoadTile(x + Math.sign(u - 0.5), y, town)) return;
  if (onV && !isRoadTile(x, y + Math.sign(v - 0.5), town)) return;
  const junction = (isRoadTile(x - 1, y, town) || isRoadTile(x + 1, y, town))
    && (isRoadTile(x, y - 1, town) || isRoadTile(x, y + 1, town));
  assert.ok(junction && (onU || onV) && w.crossing, 'Only cross at a marked junction');
  assert.equal(w.state, 'walking', 'Never linger in a lane');
}

test('people and sidewalk deliveries finish trips on actual pavements as the town grows', () => {
  const { town, state, world } = game({ botLibrary: true, coopMarket: true });
  const original = [...world.walkers, ...world.residentWalkers, ...world.deliveryBots];
  assert.ok(world.deliveryBots.length);
  assert.equal(world.residentWalkers.length, 6);
  assert.equal(new Set(original.map(a => a.id)).size, original.length);
  assert.ok(world.walkers.some(w => w.purpose.includes('lending shed')));
  assert.ok(world.residentWalkers.find(w => w.id === 'tessa').path.some(p => Math.floor(p.u) === 14));
  for (let stage = 0; stage <= 3; stage++) {
    state.roadStage = stage;
    evolveTown(town, state);
    syncAgentCounts(world, state, town);
    const agents = [...world.walkers, ...world.residentWalkers, ...world.deliveryBots];
    for (let i = 0; i < 500; i++) {
      stepAgents(world, town, state, 0.08);
      for (const w of agents) {
        assert.ok(w.purpose && w.path.length > 1);
        assert.ok(Math.abs(Math.hypot(w.du, w.dv) - 1) < 1e-6);
        checkPavement(town, w);
      }
    }
  }
  for (const w of original) assert.ok(w.legCount >= 2, w.id + ' completes a round trip');
});

test('a conversation holds only its speaker and preserves their route, including across sync', () => {
  const { town, state, world } = game({ unionStrike: true });
  const neighbor = world.walkers[0];
  const resident = world.residentWalkers[0];
  const picket = world.siteAgents.find(a => a.kind === 'picket');
  for (const w of [neighbor, resident, picket]) {
    const before = [w.u, w.v, w.pathIndex, w.bobPhase];
    const other = world.residentWalkers[1];
    const steps = other.bobPhase;
    w.talking = true;
    syncAgentCounts(world, state, town);
    for (let i = 0; i < 5; i++) stepAgents(world, town, state, 0.05);
    assert.deepEqual([w.u, w.v, w.pathIndex, w.bobPhase], before);
    assert.ok(other.bobPhase > steps);
    w.talking = false;
    stepAgents(world, town, state, 0.05);
    assert.notDeepEqual([w.u, w.v], before.slice(0, 2));
  }
});

test('a passing car delays departure at the curb, never in the middle of a crossing', () => {
  const path = [{ u: 8.095, v: 8.095 }, { u: 8.905, v: 8.095, crossing: true }];
  const w = { ...path[0], path, pathIndex: 1, speed: 0.45 };
  const car = { u: 8.68, v: 8.22, du: 0, dv: -1, halfLength: 0.18, velocity: 1 };
  const world = { vehicles: [car] };
  stepSidewalk(world, w, 0.05);
  assert.equal(w.state, 'waiting');
  assert.equal(w.u, path[0].u);
  car.v = 7.7;
  stepSidewalk(world, w, 0.05);
  assert.ok(w.crossing && w.u > path[0].u);
  car.v = 8.6;
  for (let i = 0; i < 35; i++) stepSidewalk(world, w, 0.05);
  assert.equal(w.u, path.at(-1).u);
  assert.equal(w.crossing, false);
});

test('changes of work and departures affect the cast without resetting current walks', () => {
  const { town, state, world } = game();
  const dale = world.residentWalkers.find(w => w.id === 'dale');
  const res = state.residents.find(r => r.id === 'dale');
  res.status = 'struggling';
  res.situation = 'Lost his job';
  syncAgentCounts(world, state, town);
  assert.ok(dale.purpose.includes('bridge'));
  // Allow the same travel distance at Dale's walking pace, including curb waits.
  const steps = Math.ceil(29 / dale.speed / .08);
  for (let i = 0; i < steps && dale.legCount < 2; i++) stepAgents(world, town, state, 0.08);
  assert.equal(dale.legCount, 2);
  assert.ok(dale.purpose.includes('job board'));
  assert.equal(town.get(dale.destTile.u, dale.destTile.v).lot.role, 'civic_square');
  res.status = 'left';
  stepAgents(world, town, state, 0.01);
  assert.ok(!world.residentWalkers.includes(dale));
});

test('a short sidewalk queue moves again once the person ahead clears the way', () => {
  const path = [{ u: 7.1, v: 8.095 }, { u: 7.9, v: 8.095 }];
  const w = { ...path[0], id: 'behind', path, pathIndex: 1, speed: 0.5 };
  const ahead = { u: 7.4, v: 8.095, du: 1, dv: 0, state: 'waiting' };
  const world = { walkers: [w, ahead] };
  for (let i = 0; i < 20; i++) stepSidewalk(world, w, 0.05);
  assert.equal(w.state, 'queued');
  assert.ok(ahead.u - w.u > 0.15);
  ahead.u += 0.35;
  stepSidewalk(world, w, 0.05);
  assert.equal(w.state, 'walking');
});

test('gatherings leave the fountain, market stalls and dining tables clear', () => {
  const { town, state, world } = game({ coopMarket: true, supperHalls: true });
  state.forces.mood = 90;
  state.forces.jobs = 15;
  state.roadStage = 3;
  evolveTown(town, state);
  syncAgentCounts(world, state, town);
  const people = world.siteAgents.filter(a => a.kind === 'gather' || a.kind === 'idle');
  assert.ok(people.length > 6);
  for (const a of people) {
    assert.ok(a.purpose);
    const x = a.u - a.tileU;
    const y = a.v - a.tileV;
    if (a.subRole === 'supper' || a.subRole === 'market') assert.ok(y > 0.9);
    else assert.ok(x <= 0.2 || y <= 0.2 || x >= 0.8 || y >= 0.9);
  }
});
