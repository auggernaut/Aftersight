import assert from 'node:assert/strict';
import test from 'node:test';
import { Terrain3D } from '../src/render/terrain3d.js';
import { createAgentWorld, syncAgentCounts } from '../src/sim/agents.js';
import { createInitialState } from '../src/sim/state.js';
import { createTown, evolveTown } from '../src/sim/town.js';

test('only active migration and recession change traffic, preserving trips in progress', () => {
  const state = createInitialState();
  const town = createTown();
  evolveTown(town, state, { isInit: true });
  for (const isPhone of [false, true]) {
    const world = createAgentWorld(town);
    const sample = (kind, start = 0, end = 4) => {
      state.outlook = { event: kind ? { kind, start, end, severity: 3 } : null };
      syncAgentCounts(world, state, town, { isPhone });
      const trips = kind => world.vehicles.filter(v => v.kind === kind).length;
      return { cars: trips('car'), trucks: trips('humanTruck'), walkers: world.walkers.length };
    };
    const normal = sample(null);
    const car = world.vehicles[0];
    const walker = world.walkers[0];
    assert.deepEqual(sample('migration', 1), normal);
    const migration = sample('migration');
    assert.ok(migration.cars > normal.cars && migration.walkers > normal.walkers);
    assert.ok([...world.vehicles, ...world.walkers].every(a => a.purpose && a.path.length >= 2));
    assert.equal(world.vehicles.some(v => v.kind === 'autoTruck'), false);
    assert.ok(sample('recession').trucks < normal.trucks);
    assert.deepEqual(sample('recession', -4, 0), normal);
    assert.equal(world.vehicles[0], car);
    assert.equal(world.walkers[0], walker);
  }
});

test('drought exposes river banks in the existing scenery batch and clears on recovery', () => {
  const terrain = new Terrain3D();
  const town = createTown();
  evolveTown(town, createInitialState(), { isInit: true });
  const sample = drought => {
    terrain.rebuild(town, { season: 'summer', vitality: 60, waterHealth: 70, drought });
    return terrain.scenery.geometry.attributes.position.count;
  };
  const normal = sample(0);
  const batches = terrain.townGroup.children.length;
  assert.ok(sample(3) > normal);
  assert.equal(terrain.townGroup.children.length, batches);
  assert.equal(sample(0), normal);
  terrain.clearTownMeshes();
});
