import assert from 'node:assert/strict';
import test from 'node:test';
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { GameEngine } from '../src/sim/engine.js';
import { TownRenderer } from '../src/render/renderer.js';
import { Buildings3D } from '../src/render/buildings3d.js';
import { Terrain3D } from '../src/render/terrain3d.js';
import { HUMAN_SCALE } from '../src/render/humanScale.js';
import { Characters3D } from '../src/render/characters3d.js';
import { SceneryCache } from '../src/render/sceneryCache.js';

// Exercise actual town geometry and camera math without a WebGL context.
function makeView() {
  const { town, agents } = new GameEngine();
  const terrain3d = new Terrain3D();
  const buildings3d = new Buildings3D(terrain3d);
  const env = { season: 'spring', dusk: 0, vitality: 60, waterHealth: 74 };
  terrain3d.rebuild(town, env);
  buildings3d.rebuild(town, env);
  return Object.assign(Object.create(TownRenderer.prototype), {
    width: 1366, height: 768, lastTown: town, lastAgents: agents, terrain3d, buildings3d,
    cameraMode: 'street', camera: new PerspectiveCamera(), reducedMotion: { matches: false },
    streetRig: {
      pos: new Vector3(6.5, 0.25, 5.5), curTarget: new Vector3(),
      basePos: new Vector3(), baseTarget: new Vector3(),
      yaw: 0, pitch: 0, fov: 48, zoomFactor: 1,
    },
  });
}

test('interrupting street focus cannot strand the camera in the rail shed or river', () => {
  const view = makeView();
  const rig = view.streetRig;
  const river = view.lastTown.tiles.filter(t => t.lot && t.u === 13);
  assert.ok(river.length);
  for (const { u, v } of [{ u: 5, v: 7 }, ...river]) {
    rig.pos.set(6.5, 0.25, 5.5);
    view.streetFocusBuilding(u, v);
    if (rig.glide) {
      for (let i = 0; i <= 50; i++) {
        const point = new Vector3().lerpVectors(rig.glide.startPos, rig.glide.endPos, i / 50);
        assert.ok(view._isWalkablePoint(point.x, point.z), 'walkable if interrupted');
      }
      rig.pos.lerpVectors(rig.glide.startPos, rig.glide.endPos, 0.2);
    }
    view.releaseStreetFocus();
    assert.ok(view._isWalkablePoint(rig.pos.x, rig.pos.z));
    assert.ok(!rig.glide && rig.freeRoam);
  }
});

test('a busy GPU skips obsolete camera poses but never the landing frame', () => {
  const released = [];
  let finished = false;
  const context = {
    TIMEOUT_EXPIRED: 1,
    clientWaitSync(sync, flags, timeout) {
      assert.equal(timeout, 0, 'never block input waiting for a draw');
      return finished ? 2 : this.TIMEOUT_EXPIRED;
    },
    deleteSync(sync) { released.push(sync); },
  };
  const cache = Object.create(SceneryCache.prototype);
  cache.view = { glRenderer: { getContext: () => context } };
  assert.equal(cache.motionBusy(true), false);
  cache.motionFence = 'first';
  assert.equal(cache.motionBusy(true), true);
  assert.deepEqual(released, []);
  finished = true;
  assert.equal(cache.motionBusy(true), false);
  cache.motionFence = 'last';
  finished = false;
  assert.equal(cache.motionBusy(false), false);
  assert.deepEqual(released, ['first', 'last']);
  assert.equal(cache.motionFence, null);
});

test('the calendar resumes after Street View even on slow frames and stays bounded after sleep', () => {
  const engine = new GameEngine();
  engine.save = () => {};
  engine.newGame();
  engine.setSpeed(2);
  engine.setStreetViewOpen(true);
  for (let i = 0; i < 12; i++) engine.tickVisual(0.2);
  assert.equal(engine.state.month, 0);
  engine.setStreetViewOpen(false);
  for (const dt of [0.5, 0.45, 0.2, 0.15, 0.5]) engine.tickVisual(dt);
  assert.equal(engine.state.month, 1);
  engine.tickVisual(3600);
  assert.equal(engine.state.month, 1);
  engine.setSpeed(0);
  const stopped = engine.monthAccumulator;
  for (let i = 0; i < 12; i++) engine.tickVisual(0.2);
  assert.equal(engine.monthAccumulator, stopped);
});

test('a speaker faces the lens from every bearing, then turns back to the route', () => {
  const view = makeView();
  const people = new Characters3D();
  const agents = view.lastAgents;
  const w = agents.residentWalkers[0];
  const cameraPos = new Vector3();
  let time = 0;
  function animate(speaker, yaw) {
    for (let i = 0; i < 20; i++) {
      time += 0.025;
      people.update(agents, view.lastTown, time, { dt: 0.025, speaker, cameraPos, inStreet: true });
    }
    const rig = people.residentRigs.get(w.id);
    assert.ok(rig.root.visible && Math.cos(rig.root.rotation.y - yaw) > 0.999);
  }
  for (let i = 0; i < 8; i++) {
    const yaw = i * Math.PI / 4;
    cameraPos.set(w.u + Math.sin(yaw), 0.25, w.v + Math.cos(yaw));
    animate(w, yaw);
  }
  animate(null, Math.atan2(w.du, w.dv));
});

test('turning away and back restores people and water without changing the trip', () => {
  const { camera, lastAgents, lastTown, terrain3d } = makeView();
  const people = new Characters3D();
  const resident = lastAgents.residentWalkers[0];
  const { u, v, purpose } = resident;
  const draw = () => {
    camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    people.update(lastAgents, lastTown, 0, { cameraPos: camera.position, inStreet: true, frustum });
    terrain3d.updateAnimation(0, false, false, frustum);
  };
  camera.position.set(u - 1, 0.2, v);
  camera.lookAt(u, 0.2, v);
  draw();
  assert.ok(people.residentRigs.get(resident.id).root.visible);
  const glints = terrain3d.glintMesh.count;
  assert.ok(glints > 0);
  camera.lookAt(u - 2, 0.2, v);
  draw();
  assert.equal(people.residentRigs.get(resident.id).root.visible, false);
  assert.equal(terrain3d.glintMesh.count, 0);
  camera.lookAt(u, 0.2, v);
  draw();
  assert.ok(people.residentRigs.get(resident.id).root.visible);
  assert.equal(terrain3d.glintMesh.count, glints);
  assert.deepEqual([resident.u, resident.v, resident.purpose], [u, v, purpose]);
});

test('a conversation leaves the face clear of the phone sheet and desktop card', () => {
  const view = makeView();
  const { camera, lastTown, lastAgents } = view;
  for (const [width, height] of [[1280, 800], [390, 664]]) {
    Object.assign(view, { width, height });
    for (const speaker of lastAgents.residentWalkers) {
      view.speaker = speaker;
      const { u, v } = speaker;
      const foot = speaker.surfaceY ?? view._sampleActualSurfaceY(u, v, lastTown);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * i / 4;
        const from = new Vector3(u + Math.sin(a), 0.27, v + Math.cos(a));
        const { pos, target, fov } = view._pickResidentVantage(u, v, lastTown, from);
        assert.ok(view._isWalkablePoint(pos.x, pos.z, lastTown));
        camera.position.copy(pos);
        camera.fov = fov;
        camera.aspect = width / height;
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const project = y => new Vector3(u, foot + y, v).project(camera);
        const hat = project(0.316 * HUMAN_SCALE);
        const chin = project(0.224 * HUMAN_SCALE);
        const label = speaker.id + ' at ' + width + ' from angle ' + i;
        assert.ok(0.5 * (1 - hat.y) * height > 61, label + ' clears the top buttons');
        assert.ok(chin.y > -0.15 && chin.y < hat.y, label + ' clears the dialogue');
        assert.ok(Math.abs(chin.x) < 0.5 && Math.abs(chin.z) < 1, label + ' in frame');
        if (width > 840) assert.ok(chin.x > 0.14, label + ' leaves room on left');
      }
    }
  }
});

test('ground batches preserve road and curb materials and refresh vegetation only when needed', () => {
  const { terrain3d, lastTown } = makeView();
  const env = { season: 'spring', dusk: 0.6, vitality: 60, waterHealth: 74 };
  const scenery = terrain3d.scenery.geometry;
  let disposed = false;
  scenery.addEventListener('dispose', () => { disposed = true; });
  terrain3d.rebuild(lastTown, env);
  assert.equal(terrain3d.scenery.geometry, scenery);
  assert.equal(disposed, false);
  const { position, streetLayer } = terrain3d.groundMesh.geometry.attributes;
  assert.equal(streetLayer.count, position.count);
  assert.deepEqual([...new Set(streetLayer.array)].sort(), [0,1,2]);
  for (let i = 0; i < streetLayer.count; i += 3) {
    assert.equal(streetLayer.getX(i), streetLayer.getX(i+1));
    assert.equal(streetLayer.getX(i), streetLayer.getX(i+2));
  }
  terrain3d.rebuild(lastTown, { ...env, season: 'winter' });
  assert.ok(disposed);
  assert.notEqual(terrain3d.scenery.geometry, scenery);
  assert.ok(terrain3d.scenery.geometry.attributes.position.array.every(Number.isFinite));
});
