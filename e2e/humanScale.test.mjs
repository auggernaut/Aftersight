import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Matrix4, Vector3 } from 'three';
import { Characters3D } from '../src/render/characters3d.js';
import { HUMAN_EYES, HUMAN_HEIGHT } from '../src/render/humanScale.js';
import { GameEngine } from '../src/sim/engine.js';

function bounds(pool, index = 0) {
  assert.ok(index < pool.count);
  const transform = new Matrix4();
  pool.getMatrixAt(index, transform);
  pool.geometry.computeBoundingBox();
  return pool.geometry.boundingBox.clone().applyMatrix4(transform);
}

test('resident soles, crowns and eyes stay at human height at every zoom', () => {
  const people = new Characters3D();
  const { agents, town } = new GameEngine();
  for (const resident of agents.residentWalkers) {
    const walker = { ...resident, state: 'idle' };
    for (const [level, distance] of [[0, 6], [1, 2], [2, 0.5]]) {
      const cameraPos = { x: walker.u + distance, z: walker.v };
      people.update({ residentWalkers: [walker] }, town, 0, { inStreet: true, cameraPos });
      const rig = people.residentRigs.get(walker.id);
      assert.equal(rig.level, level);
      const box = new Box3().setFromObject(rig.root, true);
      if (level === 0) {
        box.union(bounds(people.crowdLegs)).union(bounds(people.crowdLegs, 1));
      } else {
        const eyes = rig.eyes.getWorldPosition(new Vector3());
        assert.ok(Math.abs(eyes.y - walker.surfaceY - HUMAN_EYES) < 0.001);
      }
      // One tile spans 10 metres. Keep adults near 1.74 m, regardless of headwear.
      assert.ok(Math.abs(box.min.y - walker.surfaceY) < 0.002);
      assert.ok(Math.abs(box.max.y - box.min.y - 0.174) < 0.006);
      assert.ok(Math.abs(box.max.y - walker.surfaceY - HUMAN_HEIGHT) < 0.005);
    }
  }
});

test('crowd members and site crews share the resident scale and keep their gear', () => {
  const people = new Characters3D();
  for (const kind of ['walker', 'solarCrew', 'picket']) {
    const person = { id: kind, kind, state: 'walking', u: 5, v: 7, du: 0, dv: 1, hasCart: true };
    const world = kind === 'walker' ? { walkers: [person] } : { siteAgents: [person] };
    for (const phase of [0, 1, 3]) {
      person.bobPhase = phase;
      people.update(world, null, 0, { overview: phase === 0 });
      const feet = bounds(people.crowdLegs).union(bounds(people.crowdLegs, 1));
      const torso = bounds(people.crowdTorsos);
      const head = bounds(people.crowdHeads);
      assert.ok(Math.abs(feet.min.y - person.surfaceY) < 0.006);
      assert.ok(feet.intersectsBox(torso) && torso.intersectsBox(head));
      assert.ok(Math.abs(head.max.y - person.surfaceY - HUMAN_HEIGHT) < 0.012);
      if (kind === 'solarCrew') {
        assert.ok(bounds(people.hardHats).intersectsBox(head));
        assert.ok(bounds(people.carts).max.y - person.surfaceY < 0.06);
      }
      if (kind === 'picket') assert.ok(bounds(people.picketSigns).intersectsBox(torso));
    }
  }
});
