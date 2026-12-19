// Run against the production build with node e2e/blender.mjs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';

const dir = process.env.OUT || 'shots/blender/game';
mkdirSync(dir, { recursive: true });
const offline = process.env.PREVIEW_FILE;
const server = offline ? null : await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = offline ? pathToFileURL(offline).href : server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce',
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.text().includes('Could not load')) errors.push(msg.text());
  });
  const capture = async name => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({ path: dir + '/' + name + '.png' });
  };
  await page.goto(url);
  await page.click('#btnStart');
  const info = await page.evaluate(() => {
    const api = window.__AS;
    api.startNew();
    api.setDaylight(true);
    api.renderer.resetCamera({instant:true});
    api.engine.setSpeed(0);
    return api.cameraState();
  });
  await capture('town');
  const scene = await page.evaluate(() => {
    const { buildings3d, traffic3d, terrain3d } = window.__AS.renderer;
    return {
      props: buildings3d.group.children.filter(c => c.name.startsWith('Diner ')).map(c => c.name).sort(),
      lamps: terrain3d.townGroup.getObjectByName('Main Street lanterns')?.count,
      trucks: traffic3d.pickups?.count,
      truckTriangles: traffic3d.pickups.geometry.attributes.position.count / 3,
    };
  });
  console.log('Overview', info.mode, scene);
  assert.deepEqual(errors, []);
  assert.deepEqual(scene.props, ['awning', 'awning', 'bicycle', 'cornice', 'cornice', 'marquee', 'planter', 'planter'].map(n => 'Diner ' + n));
  assert.ok(scene.lamps > 1 && scene.trucks >= 1);
  await page.evaluate(() => window.__AS.openStreetBuilding(7, 7));
  await page.waitForFunction(() => window.__AS.cameraState().mode === 'street');
  await capture('diner');
  const fleet = await page.evaluate(() => {
    const { pickups, humanTrucks } = window.__AS.renderer.traffic3d;
    return [pickups, humanTrucks].map(m => m.geometry.index.count / 3);
  });
  assert.ok(scene.truckTriangles < 200 && fleet[0] > 5000 && fleet[1] > 4000);
  const trip = await page.evaluate(() => {
    const { engine, renderer: r } = window.__AS;
    const pickup = engine.agents.vehicles.find(v => v.pickup && v.index === 4);
    const rig = r.streetRig;
    r.streetLook(Math.atan2(pickup.u - rig.pos.x, pickup.v - rig.pos.z) - rig.targetYaw,
      -0.16 - rig.targetPitch, { immediate: true });
    const { x, y } = r._projectRaw(pickup.u, 0.08, pickup.v);
    return { x, y, id: pickup.id, from: pickup.origin.label, to: pickup.destination.label,
      hit: r.pickStreetTarget(x, y)?.vehicle?.id };
  });
  console.log('Vehicle details', fleet, trip);
  assert.equal(trip.hit, trip.id);
  await page.mouse.click(trip.x, trip.y);
  const card = await page.locator('#streetInfo').innerText();
  for (const label of ['Orchard pickup', trip.from, trip.to]) assert.ok(card.includes(label), card);
  await capture('pickup');
  await page.evaluate(() => window.__AS.openStreetBuilding(7, 7));
  await page.waitForFunction(() => window.__AS.cameraState().mode === 'street');
  console.log('Diner', await page.evaluate(() => window.__AS.cameraState()));
  await page.evaluate(() => {
    const { engine, renderer } = window.__AS;
    engine.setSpeed(1);
    for (let i=0; i<128; i++) engine.tickVisual(0.1);
    engine.setSpeed(0);
    renderer.autoDayCycle = true;
    renderer.clock = 13.2;
  });
  await capture('blue-hour');

  // A profile shows a changed job and news in the same view with no dialogue tree.
  const update = {
    job: 'Dental assistant',
    situation: 'Working mornings at the clinic while training for a new role.',
    text: 'Rosa started a dental training program.',
    status: 'thriving',
  };
  await page.evaluate(change => {
    const api = window.__AS;
    api.closeStreet();
    api.triggerResidentEvent('rosa', change);
    api.openStreetResident('rosa');
  }, update);
  await page.waitForSelector('#streetInfo .resident-just-happened');
  const profile = await page.locator('#streetInfo').innerText();
  for (const value of [update.job, update.situation, update.text, 'Thriving']) {
    assert.ok(profile.includes(value), profile);
  }
  assert.equal(await page.locator('#streetInfo button:not(.street-dismiss)').count(), 0);
  await page.close();
  const panel = await browser.newPage({
    viewport: { width: 766, height: 811 }, deviceScaleFactor: 1.375, reducedMotion: 'reduce',
  });
  panel.on('pageerror', e => errors.push(e.message));
  await panel.goto(url);
  await panel.click('#btnStart');
  await panel.evaluate(() => {
    const api = window.__AS;
    api.startNew();
    api.setDaylight(true);
    api.engine.setSpeed(0);
    api.openStreetBuilding(7, 7);
  });
  await panel.waitForFunction(() => window.__AS.cameraState().mode === 'street');
  const buffer = await panel.evaluate(() => ['townCanvas', 'backdropCanvas'].map(id => {
    const el = document.getElementById(id);
    return [el.width, el.height];
  }));
  await panel.screenshot({ path: dir + '/panel.png' });
  console.log('Panel resolution', buffer);
  assert.deepEqual(buffer, [[1053, 1115], [1053, 1115]]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
