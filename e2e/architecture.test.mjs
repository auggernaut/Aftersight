import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { GameEngine } from '../src/sim/engine.js';
import { evolveTown } from '../src/sim/town.js';
import { Terrain3D } from '../src/render/terrain3d.js';
import { Buildings3D } from '../src/render/buildings3d.js';
import { TownRenderer } from '../src/render/renderer.js';
import { buildingFor } from '../src/render/architecture.js';
import { buildingNames, models, readModel } from '../src/render/models.js';

test('construction, closure, upgrades and reopening retain their own visuals', () => {
  const { town } = new GameEngine();
  const shop = town.get(11, 7).lot;
  assert.equal(buildingFor(shop), 'bookshop');
  for (const change of [
    { phase: 'constructing' }, { phase: 'teardown' }, { condition: 'boarded' },
    { condition: 'ruin' }, { level: 3 }, { newsroom: true }, { solar: true },
    { archetype: 'supper_hall' }, { label: 'Another shop' },
  ]) assert.equal(buildingFor({ ...shop, ...change }), undefined);
  assert.equal(buildingFor({ ...town.get(10, 10).lot, archetype: 'pharmacy_coop' }), 'pharmacy');
  assert.equal(buildingFor({ role: 'tech_plateau', level: 3 }), 'serverhall');
  assert.equal(buildingFor({ role: 'tech_plateau', level: 0 }), undefined);
  for (const arch of [
    'ridge_observatory',
    'geothermal_vault',
    'geothermal_gas_vault',
    'inference_solar_hub',
    'inference_evap_hub',
    'district_heat_hub',
    'evap_materials_annex',
  ]) {
    assert.equal(
      buildingFor({ role: 'tech_plateau', level: 2, condition: 'vibrant', archetype: arch }),
      undefined,
      `${arch} keeps its custom procedural model without overlapping serverhall`,
    );
  }
  assert.equal(buildingFor(town.get(9, 7).lot), undefined, 'leave the promenade clear');
  for (const [role, arch] of [
    ['energy_site', 'research_solar_hub'],
    ['energy_site', 'evap_research_annex'],
    ['wetland_bank', 'watershed_station'],
    ['wetland_bank', 'water_broker_kiosk'],
    ['civic_square', 'timebank_pavilion'],
    ['civic_square', 'gig_care_kiosk'],
    ['farm_barn', 'agri_compute_barn'],
    ['farm_barn', 'evap_agri_node'],
  ]) {
    assert.equal(
      buildingFor({ role, level: 2, condition: 'vibrant', archetype: arch }),
      undefined,
      `${arch} keeps its custom procedural model without overlapping a Blender building`,
    );
  }
});

test('all starting buildings have a reachable view and reusable near and far meshes', async t => {
  const previous = { ...models };
  t.after(() => {
    for (const name of buildingNames) delete models[name];
    Object.assign(models, previous);
  });
  for (const name of buildingNames) {
    const file = await readFile(new URL('../public/assets/models/' + name + '.glb', import.meta.url));
    models[name] = await readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), name);
  }
  const { town } = new GameEngine();
  const env = { season: 'spring', dusk: 0, vitality: 60, waterHealth: 74 };
  const terrain3d = new Terrain3D();
  const buildings3d = new Buildings3D(terrain3d);
  terrain3d.rebuild(town, env);
  buildings3d.rebuild(town, env);
  const camera = new PerspectiveCamera();
  const r = Object.assign(Object.create(TownRenderer.prototype), { lastTown: town, terrain3d, buildings3d, camera });
  const lots = [...buildings3d.lotMeta.values()].filter(m => m.name);
  assert.equal(lots.length, 32);
  assert.equal(new Set(lots.map(m => m.name)).size, 16);
  let close = 0, distant = 0;
  for (const m of lots) {
    const lod = m.mesh.parent;
    const [a,b] = lod.levels.map(l => l.object.geometry);
    assert.equal(a.index, b.index);
    close += a.drawRange.count;
    distant += b.drawRange.count;
    const center = new Vector3(m.u + .5, m.baseY + .28, m.v + .5);
    for (const [width, height] of [[1360,850], [390,780]]) {
      Object.assign(r, {width, height});
      const {pos, fov} = r._pickBuildingVantage(m.u, m.v, town);
      assert.ok(r._isWalkablePoint(pos.x, pos.z), m.name);
      assert.ok(fov > 20 && fov < 90);
      const offset = pos.clone().sub(center).setY(0).normalize();
      assert.ok(offset.x*m.front[0] + offset.z*m.front[1] > .3, m.name + ' shows the entrance');
      camera.position.copy(pos);
      camera.updateMatrixWorld();
      lod.update(camera);
      assert.equal(lod.getCurrentLevel(), 0);
      const ray = new Raycaster(pos, center.clone().sub(pos).normalize());
      const hit = ray.intersectObjects(buildings3d.buildingMeshes, false)[0];
      assert.equal(hit?.object.userData.label, m.mesh.userData.label, m.name);
    }
    camera.position.set(9, 18, 9);
    camera.updateMatrixWorld();
    lod.update(camera);
    assert.equal(lod.getCurrentLevel(), 1);
  }
  assert.ok(distant < close * .4);
  // A shop's collision padding overlaps the sidewalk near its awning.
  // Its merchandise stays selectable without taking that sidewalk away.
  r.cameraMode = 'street';
  r.canvas = { getBoundingClientRect: () => ({left: 0, top: 0}) };
  camera.position.set(11.5, .22, 8.48);
  assert.equal(r._isInsideSolidBuilding(11.5, 8.04)?.label, 'Main St. Books');
  for (const [y, z, kind] of [[.01944, 8.04, 'ground'], [.31, 7.8, 'building']]) {
    camera.lookAt(11.5, y, z);
    camera.updateMatrixWorld();
    const selection = r.pickStreetTarget(r.width / 2, r.height / 2, {pointerType: 'touch'});
    assert.equal(selection?.kind, kind, 'touch near the bookshop');
  }
  for (const shared of [false, true]) {
    const next = new GameEngine();
    Object.assign(next.state.flags, {dcApproved: true, pharmacyCoop: true, equityDeal: shared,
      keystoneExpanded: shared, dcClosedLoop: shared, dcSolarPowered: shared});
    next.state.tileMeta = {};
    evolveTown(next.town, next.state, {isInit: true});
    buildings3d.rebuild(next.town, env);
    const halls = [...buildings3d.lotMeta.values()].filter(m => m.name === 'serverhall');
    assert.equal(halls.length, shared ? 6 : 4);
    assert.ok(Math.abs(halls[0].heightY - (shared ? .885 : .669)) < .01);
    assert.equal(buildings3d.getLotMeta(10, 10).name, 'pharmacy');
  }
  buildings3d.rebuild(town, env);
  const old = buildings3d.getLotMeta(6, 9).mesh.geometry;
  delete models.bookshop;
  buildings3d.rebuild(town, { ...env, dusk: .6 });
  assert.equal(buildings3d.getLotMeta(6, 9).mesh.geometry, old);
  assert.equal(buildings3d.getLotMeta(11, 7).name, undefined);
  assert.ok(buildings3d.getLotMeta(11, 7).isSolid, 'missing asset falls back to the procedural shop');
});
