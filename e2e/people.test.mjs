import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { RESIDENT_DEFS } from '../src/data/residents.js';
import { Characters3D } from '../src/render/characters3d.js';
import { HUMAN_EYES, strideLength } from '../src/render/humanScale.js';
import { models, readModel } from '../src/render/models.js';
import { newPerson, personModel } from '../src/render/people.js';
import { GameEngine } from '../src/sim/engine.js';

async function load(id) {
  const file = await readFile(new URL('../public/assets/models/' + id + '.glb', import.meta.url));
  return readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), id);
}

test('all six walking styles plant each foot in world space and return to eye level', async () => {
  for (const resident of RESIDENT_DEFS) {
    const { id } = resident;
    assert.equal(personModel(resident), id);
    const actor = newPerson(await load(id), id);
    const { body, root, pose } = actor;
    const foot = side => body.skeleton.getBoneByName('Ankle' + side);
    const stride = strideLength(id);
    const p = new Vector3();
    for (let i = 0; i < 80; ++i) {
      const t = i / 80;
      root.position.z = t * stride;
      pose(t * stride, 1, t);
      root.updateMatrixWorld(true);
      const left = t < .5;
      foot(left ? 'L' : 'R').getWorldPosition(p);
      assert.ok(Math.abs(p.x - (left ? .01 : -.01)) < 1e-5, id + ' lateral slide');
      assert.ok(Math.abs(p.y - .008) < 1e-5, id + ' support height');
      assert.ok(Math.abs(p.z - (left ? .25 : .75) * stride) < 1e-5, id + ' forward slide');
      if (i % 40 === 20) assert.ok(foot(left ? 'R' : 'L').getWorldPosition(p).y > .016);
    }
    pose(0, 0, 1, 1, .65);
    root.updateMatrixWorld(true);
    for (const side of ['R','L']) assert.ok(Math.abs(foot(side).getWorldPosition(p).y - .008) < 1e-5);
    const eyes = body.skeleton.getBoneByName('Eyes').getWorldPosition(p);
    assert.ok(Math.abs(eyes.y - HUMAN_EYES) < .002, id + ' camera scale');
    actor.dispose();
  }
});

test('neighbors share a hairstyle without sharing a wardrobe, pose or expression', async () => {
  const source = await load('neighbor');
  const original = source.getObjectByProperty('isSkinnedMesh', true).geometry;
  const app = { skin: '#8b523b', hair: '#452d26', accent: '#f7c561', outfit: '#3da674' };
  const a = newPerson(source, 'A', app);
  const b = newPerson(source, 'B', { ...app, outfit: '#e05a47' });
  assert.notEqual(a.body.geometry, original);
  assert.notEqual(a.body.skeleton, b.body.skeleton);
  assert.notDeepEqual(a.body.geometry.attributes.color.array, b.body.geometry.attributes.color.array);
  a.pose(0, 0, 3, 1, 0, 0, -1);
  b.pose(.11, 1, 3, 0, 0, 0, 1);
  assert.ok(a.body.morphTargetInfluences[0] > b.body.morphTargetInfluences[0]);
  assert.equal(personModel({ id: 'dale', name: 'Ben', appearance: { prop: 'trucker_cap' } }), 'neighbor_hardhat');
  a.dispose();
  b.dispose();
});

test('a turn preserves nearby passersby and walking away frees them', () => {
  const { agents, town } = new GameEngine();
  const w = agents.walkers[0];
  const people = new Characters3D();
  const cameraPos = { x: w.u + .65, z: w.v };
  const update = visible => people.update({ walkers: [w] }, town, 1, {
    inStreet: true, cameraPos, frustum: { intersectsSphere: () => visible },
  });
  update(false);
  assert.ok(!people.residentRigs.has(w.id));
  update(true);
  const actor = people.residentRigs.get(w.id);
  assert.ok(actor.root.visible);
  update(false);
  assert.ok(!actor.root.visible);
  update(true);
  assert.equal(people.residentRigs.get(w.id), actor);
  cameraPos.x += 5;
  update(false);
  assert.ok(!people.residentRigs.has(w.id));
});

test('a late asset replaces the fallback without moving the walker or losing focus', async () => {
  const { agents, town } = new GameEngine();
  const walker = agents.residentWalkers.find(w => w.id === 'dale');
  const view = new Characters3D();
  const world = { residentWalkers: [walker] };
  const opts = { inStreet: true, speaker: walker, cameraPos: { x: walker.u + .3, z: walker.v }, dt: .1 };
  try {
    view.update(world, town, 1, opts);
    const before = view.residentRigs.get('dale');
    assert.equal(before.person, undefined);
    models.dale = await load('dale');
    view.update(world, town, 1.1, opts);
    const close = view.residentRigs.get('dale');
    assert.ok(close.person && close.attention > before.attention);
    assert.deepEqual(close.root.position, before.root.position);
    assert.equal(close.yaw, before.yaw);
    view.update(world, town, 1.2, { ...opts, speaker: null, cameraPos: { x: walker.u + 2, z: walker.v } });
    assert.equal(view.residentRigs.get('dale').person, close.person);
    view.update({}, town, 1.3, opts);
    assert.equal(view.residentRigs.size, 0);
  } finally {
    delete models.dale;
  }
});
