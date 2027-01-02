import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { readModel } from '../src/render/models.js';
import { nearestTraffic, tripVantage } from '../src/render/tripView.js';
import { Traffic3D } from '../src/render/traffic3d.js';
import { stepAgents, syncAgentCounts } from '../src/sim/agents.js';
import { GameEngine } from '../src/sim/engine.js';
import { isRoadTile } from '../src/sim/town.js';

test('a street tap uses a reachable lane, skips hidden traffic and respects the street-level range', () => {
  const { town } = new GameEngine();
  const trip = (u, v) => ({ u, v, origin: {}, destination: {}, visible: true });
  const crossTown = trip(6.5, 5.6); // Across the shops on Oak
  const main = trip(3.6, 8.32);
  const hidden = { ...trip(6.51, 8.4), visible: false };
  const fleet = [crossTown, hidden, main];
  assert.equal(nearestTraffic(town, fleet, 6.5, 8.4), main);
  assert.equal(nearestTraffic(town, fleet, 6.5, 8.4, 0.7), null);
  const passing = trip(6.68, 8.64);
  assert.equal(nearestTraffic(town, [...fleet, passing], 6.5, 8.4, 0.7), passing);
  assert.equal(nearestTraffic(town, [passing], 6.5, 8.4, 0.7, () => false), null);
  assert.equal(nearestTraffic(town, fleet, 7.5, 7.5), null);
});

test('pausing a van next to a corner holds the camera still', () => {
  const { town } = new GameEngine();
  const van = { u: 6.1406, v: 12.68, du: 1, dv: 0, height: 0.25 };
  const initial = tripVantage(van, town, 0.53).pos;
  let previous = initial;
  for (let i = 0; i < 120; i++) {
    const { pos } = tripVantage(van, town, 0.53, previous, 1 / 60);
    assert.ok(pos.distanceTo(initial) < 1e-8);
    previous = pos;
  }
});

test('the autonomous coupe and van fit their traffic space and trip view through turns', async () => {
  const { town, agents, state } = new GameEngine();
  Object.assign(state.flags, { corpRobotaxis: true, shuttleCoop: true });
  syncAgentCounts(agents, state, town);
  const traffic = new Traffic3D();
  const point = new Vector3();
  for (const [kind, asset, pool] of [['robotaxi', 'glider', traffic.robotaxis], ['shuttle', 'arcvan', traffic.shuttles]]) {
    const file = await readFile(new URL('../public/assets/models/' + asset + '.glb', import.meta.url));
    const mesh = await readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    const car = { ...agents.vehicles.find(v => v.kind === kind), u: 8.5, v: 8.5, du: 1, dv: 0 };
    traffic.update({ vehicles: [car] }, town, 0, { overview: true });
    for (const geometry of [pool.geometry, mesh]) {
      geometry.computeBoundingBox();
      const size = geometry.boundingBox.getSize(point);
      assert.ok(Math.abs(size.y - car.height) < 0.005, asset);
      assert.ok(Math.abs(size.z - 2 * car.halfLength) < 0.005, asset);
    }
    // Swing the vehicle broadside under a stationary camera to include
    // headings seen as the camera catches up with a tight turn.
    for (const aspect of [1.6, 0.53, 0.45]) {
      const { pos, target, fov } = tripVantage(car, town, aspect);
      const camera = new PerspectiveCamera(fov, aspect, 0.01, 10);
      camera.position.copy(pos);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const matrix = new Matrix4();
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        traffic.update({ vehicles: [{ ...car, du: Math.sin(angle), dv: Math.cos(angle) }] }, town, 0);
        pool.getMatrixAt(0, matrix);
        matrix.premultiply(camera.matrixWorldInverse).premultiply(camera.projectionMatrix);
        const { position } = mesh.attributes;
        for (let index = 0; index < position.count; index++) {
          point.fromBufferAttribute(position, index).applyMatrix4(matrix);
          assert.ok(Math.abs(point.x) < 0.97 && Math.abs(point.y) < 0.72, asset);
        }
      }
    }
    mesh.dispose();
  }
});

test('the trip camera rounds corners without jumps or cutting across shops', () => {
  const { town, agents, state } = new GameEngine();
  const traffic = new Traffic3D();
  const views = [1.6, 0.53].map(aspect => ({ aspect, last: new Map() }));
  const dt = 1 / 60;
  for (let frame = 0; frame < 12 * 60; frame++) {
    stepAgents(agents, town, state, dt);
    traffic.update(agents, town, frame * dt);
    for (const car of agents.vehicles) {
      for (const { aspect, last } of views) {
        if (!car.visible) {
          // The player leaves the trip when the car exits for another city.
          last.delete(car);
          continue;
        }
        const previous = last.get(car);
        const { pos, target } = tripVantage(car, town, aspect, previous, dt);
        if (previous) assert.ok(pos.distanceTo(previous) < 0.1, car.id);
        last.set(car, pos);
        for (let i = 1; i <= 12; i++) {
          const x = target.x + (pos.x - target.x) * i / 12;
          const z = target.z + (pos.z - target.z) * i / 12;
          assert.ok(isRoadTile(Math.floor(x), Math.floor(z), town), car.id);
        }
      }
    }
  }
});
