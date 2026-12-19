import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4 } from 'three';
import { Traffic3D } from '../src/render/traffic3d.js';
import { createAgentWorld, stepAgents, syncAgentCounts } from '../src/sim/agents.js';
import { GameEngine } from '../src/sim/engine.js';
import { crosswalkGap } from '../src/sim/sidewalks.js';
import { createInitialState } from '../src/sim/state.js';
import { createTown, evolveTown, isRoadTile } from '../src/sim/town.js';

test('the morning fleet has named destinations and completes round trips in its lanes', () => {
  const { agents: world, state, town } = new GameEngine();
  const visitors = world.vehicles.filter(v => v.origin.gate || v.destination.gate);
  assert.ok(visitors.length);
  const freight = visitors.find(v => v.origin.gate && v.destination.gate);
  assert.ok(freight.path.some(({ u, v }) => town.get(u, v).kind === 'bridge'));
  const initial = new Map(world.vehicles.map(v => [v.id, v.destination]));
  assert.equal(initial.size, world.vehicles.length);

  let turns = 0;
  for (let i = 0; i < 1800; i++) {
    stepAgents(world, town, state, 0.08);
    for (const v of world.vehicles) {
      assert.ok(v.purpose && v.origin.label && v.destination.label);
      assert.notDeepEqual(v.origin.road, v.destination.road);
      assert.ok(isRoadTile(Math.floor(v.u), Math.floor(v.v), town));
      if (v.legCount === 1) assert.equal(v.origin, initial.get(v.id));
      if (Math.abs(v.du * v.dv) > 0.1) turns++;
      if (v.kind === freight.kind && v.origin.gate && v.destination.gate) {
        assert.ok(Math.abs(v.v - (v.du > 0 ? 8.68 : 8.32)) < 0.001);
      }
    }
  }
  assert.ok(turns > 0);
  for (const v of world.vehicles) assert.ok(v.legCount >= 2, v.id);
});

test('automation and expansion add real delivery and service routes without resetting traffic', () => {
  const town = createTown();
  const state = createInitialState();
  const world = createAgentWorld(town);
  evolveTown(town, state, { isInit: true });
  syncAgentCounts(world, state, town);
  const first = world.vehicles[0];
  Object.assign(state, {
    month: 90,
    population: 20500,
    flags: { dcApproved: true, dcGasTurbines: true, corpRobotaxis: true, corpWarehouses: true, robotCrewsCorp: true },
  });
  evolveTown(town, state, { isInit: true });
  syncAgentCounts(world, state, town);
  assert.equal(world.vehicles[0], first);
  assert.ok(world.vehicles.some(v => v.kind === 'robotaxi'));
  for (const kind of ['fuelTanker', 'serviceVan']) {
    assert.equal(world.vehicles.find(v => v.kind === kind).destination.role, 'tech_plateau');
  }
  assert.ok(world.deliveryBots.length);
  for (const bot of world.deliveryBots) {
    assert.equal(bot.destination.role, 'residential');
    assert.ok(bot.path.length > 1);
  }
  for (let i = 0; i < 2000; i++) stepAgents(world, town, state, 0.08);
  for (const a of [...world.deliveryBots, ...world.vehicles]) assert.ok(a.legCount >= 2, a.id);
});

test('street models stay aligned with moving targets and clear the view for conversations', () => {
  const { agents: world, town } = new GameEngine();
  const traffic = new Traffic3D();
  const car = world.vehicles[0];
  const cameraPos = { x: car.u - 0.65, z: car.v };
  const opts = { cameraPos, cullNearCamera: true, streetViewActive: true, streetClock: 12, dusk: 0.6 };
  traffic.update(world, town, 0, opts);
  const matrix = new Matrix4();
  traffic.carBodies.getMatrixAt(0, matrix);
  assert.ok(Math.hypot(matrix.elements[12] - car.u, matrix.elements[14] - car.v) < 0.00001);
  assert.ok(car.visible && car.height);
  assert.ok(traffic.headlights.count);
  traffic.update(world, town, 0, { ...opts, speaker: { u: car.u + 0.35, v: car.v } });
  assert.equal(car.visible, false);
  traffic.update(world, town, 0, opts);
  assert.equal(car.visible, true);
});

test('a turning truck yields at the exit crossing even while its cab still points across it', () => {
  const w = {
    path: [{ u: 5.905, v: 8.095 }, { u: 5.905, v: 8.905 }],
    pathIndex: 1,
  };
  const truck = {
    u: 5.68, v: 8.91, du: 0, dv: -1, halfLength: 0.25,
    pathIndex: 1, distance: 3,
    track: [{}, { turn: { u: 5.91, v: 8.5, exit: 3.36 } }],
  };
  assert.ok(Math.abs(crosswalkGap(w, truck) - 0.11) < 1e-6);
  truck.track[1].turn = null;
  assert.equal(crosswalkGap(w, truck), Infinity);
});

test('river traffic tracks the bend, turns at the landing and fits under the bridge', () => {
  const { agents: world, town, state } = new GameEngine();
  state.flags.riverBarges = true;
  syncAgentCounts(world, state, town);
  const traffic = new Traffic3D();
  const boat = world.boats.find(b => b.kind === 'coop_barge');
  let underBridge = false;
  for (let i = 0; i < 600; i++) {
    stepAgents(world, town, state, 0.08);
    for (const b of world.boats) {
      const tile = town.get(Math.floor(b.u), Math.floor(b.v));
      assert.ok(tile.kind === 'water' || tile.kind === 'bridge');
      if (tile.kind === 'bridge') underBridge = true;
    }
  }
  assert.ok(underBridge && boat.dir === -1);
  for (const fleet of [traffic.coopBarges, traffic.corpBarges, traffic.kayaks]) {
    assert.ok(fleet.geometry.boundingBox.max.y + 0.0025 < (0.35 - 0.12) * 0.36);
  }
});
