import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { buildingNames, modelNames, peopleNames, readModel } from '../src/render/models.js';

// Bounds are in tiles, in the order width, height and depth. This catches
// swapping Blender's Z-up convention with the game's Y-up, or missing the
// conversion from metres when saving a new version by hand.
const envelopes = {
  dale: [.064, .175, .045],
  rosa: [.062, .178, .043],
  tessa: [.062, .173, .053],
  jaylen: [.064, .178, .053],
  mei: [.062, .170, .04],
  priya: [.064, .170, .048],
  neighbor: [.064, .17, .038],
  neighbor_bun: [.064, .178, .043],
  neighbor_curls: [.064, .178, .038],
  neighbor_beanie: [.064, .175, .041],
  neighbor_hardhat: [.064, .176, .043],
  bungalow: [.771, .58, .888],
  victorian: [.779, .977, .855],
  craftsman: [.873, .806, .862],
  townhall: [.854, 1.29, .857],
  schoolhouse: [.87, .926, .843],
  schoolwing: [.85, .718, .865],
  clinic: [.875, .605, .824],
  clinicwing: [.91, .605, .869],
  pharmacy: [.91, .605, .884],
  barn: [.877, .86, .843],
  machineshop: [.836, .782, .861],
  railshed: [.879, .625, .916],
  serverhall: [.906, .669, .942],
  diner: [.824, 1.111, .834],
  hardware: [.852, .693, .902],
  bookshop: [.852, .939, .902],
  grocer: [.865, .993, .902],
  bikeshop: [.832, .734, .902],
  glider: [0.192, 0.143, 0.449],
  arcvan: [0.252, 0.277, 0.617],
  stride: [0.062, 0.178, 0.041],
  robotaxi: [0.195, 0.215, 0.35],
  shuttle: [0.225, 0.292, 0.5],
  hauler: [0.232, 0.28, 0.5],
  cooperative: [0.232, 0.28, 0.5],
  service: [0.205, 0.255, 0.389],
  repair: [0.205, 0.255, 0.389],
  sedan: [0.202, 0.169, 0.348],
  courier: [0.131, 0.170, 0.162],
  parcel: [0.131, 0.170, 0.162],
  scout: [0.261, 0.079, 0.259],
  kestrel: [0.261, 0.079, 0.259],
  workbot: [0.187, 0.231, 0.16],
  partner: [0.187, 0.231, 0.16],
  bench: [0.20, 0.103, 0.071],
  awning: [0.75, 0.12, 0.16],
  bicycle: [0.29, 0.18, 0.086],
  cornice: [0.87, 0.12, 0.046],
  freight: [0.24, 0.25, 0.45],
  lantern: [0.108, 0.60, 0.108],
  marquee: [0.6, 0.108, 0.052],
  pickup: [0.2, 0.164, 0.354],
  planter: [0.163, 0.176, 0.163],
};

// The previous cab and bus remain in the studio collection.
for (const name of [...modelNames, 'robotaxi', 'shuttle']) {
  test(name + ' loads as a single game-scale painted mesh', async () => {
    const file = await readFile(new URL('../public/assets/models/' + name + '.glb', import.meta.url));
    const result = await readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), name);
    const human = peopleNames.includes(name);
    const geometry = human || name === 'stride' ? result.getObjectByProperty('isSkinnedMesh', true).geometry : result;
    try {
      const { position, normal, color } = geometry.attributes;
      assert.equal(position.count, normal.count);
      assert.equal(position.count, color.count);
      const limit = human ? 30000 : 10000;
      assert.ok(geometry.index.count > 0 && geometry.index.count <= limit * 3);
      if (human) {
        const { skinWeight, skinIndex } = geometry.attributes;
        assert.equal(result.getObjectByProperty('isSkinnedMesh', true).skeleton.bones.length, 19);
        assert.ok(skinIndex.array.every(i => i < 19));
        for (let i = 0; i < position.count; i++) {
          const sum = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
          assert.ok(Math.abs(sum - 1) < 1e-5);
        }
      }
      assert.equal(geometry.index.count % 3, 0);
      assert.ok(geometry.index.array.every(i => i < position.count));
      assert.ok(position.array.every(Number.isFinite));
      const vector = new Vector3();
      for (let i = 0; i < normal.count; i++) {
        assert.ok(Math.abs(vector.fromBufferAttribute(normal, i).length() - 1) < 0.002);
      }
      geometry.computeBoundingBox();
      if (buildingNames.includes(name)) {
        const { min, max } = geometry.boundingBox;
        assert.ok(Math.max(-min.x, -min.z, max.x, max.z) <= .5, 'fits in a single lot');
        assert.ok(geometry.userData.overviewIndices < geometry.index.count, 'cheaper town mesh');
        assert.equal(color.itemSize, 4);
        assert.ok(Array.from({ length: color.count }, (_, i) => color.getW(i)).some(a => a < .95), 'baked occlusion');
      }
      const size = geometry.boundingBox.getSize(vector).toArray();
      assert.ok(size.every((v, i) => Math.abs(v / envelopes[name][i] - 1) < 0.12), size);
      if (!['awning', 'cornice', 'marquee', 'lantern', 'scout', 'kestrel'].includes(name)) {
        assert.ok(Math.abs(geometry.boundingBox.min.y) < 0.001, 'base rests on the ground');
      }
    } finally {
      geometry.dispose();
    }
  });
}
