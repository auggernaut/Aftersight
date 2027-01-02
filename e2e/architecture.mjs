// Rebuild and run tools/blender/preview.mjs before this offline street test.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const folder = process.env.OUT || 'shots/blender/architecture';
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const stops = {
  bookshop: [11,7], bungalow: [10,4], townhall: [9,6], grocer: [6,9], victorian: [9,4],
  bikeshop: [7,9], hardware: [6,7], craftsman: [7,4], schoolhouse: [9,9], schoolwing: [10,9],
  machineshop: [7,13], railshed: [6,6], barn: [16,4], clinic: [9,10], clinicwing: [10,10], diner: [7,7],
};
try {
  const phone = !!process.env.PHONE;
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 780 } : { width: 1360, height: 850 },
    isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || m.text().includes('Could not load')) errors.push(m.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await page.goto(new URL('../shots/blender/AfterSight-Blender.html', import.meta.url).href);
  await page.click('#btnStart');
  await page.evaluate(() => {
    const a = window.__AS;
    a.startNew();
    a.engine.setSpeed(0);
    a.setDaylight(true);
    a.renderer.resetCamera({ instant: true });
  });
  await frame();
  const counts = await page.evaluate(() => window.__AS.renderer.buildings3d.group.children
    .filter(c => c.isLOD).map(c => c.levels.map(l => l.object.geometry.drawRange.count / 3)));
  assert.equal(counts.length, 32);
  assert.ok(counts.every(([near, far]) => near > far && far > 0));
  console.log('Street and overview triangle counts', counts.reduce(([a,b],[n,f]) => [a+n,b+f], [0,0]));
  assert.deepEqual(errors, []);
  const requested = process.argv.slice(2);
  for (const id of requested.length ? requested : Object.keys(stops)) {
    const [name, time] = id.split('-');
    const coords = stops[name];
    await page.evaluate(({coords, time}) => {
      const a = window.__AS;
      a.setDaylight(!time);
      if (time) a.renderer.clock = 13.2;
      a.openStreetBuilding(...coords);
    }, {coords, time});
    await page.waitForFunction(() => window.__AS.cameraState().mode === 'street' && !window.__AS.cameraState().moving);
    await frame();
    const result = await page.evaluate(([u,v]) => {
      const {renderer:r} = window.__AS;
      const meta = r.buildings3d.getLotMeta(u, v);
      const p = r.camera.position;
      const dx = p.x - u - .5, dz = p.z - v - .5;
      const [x,z] = meta.front;
      return { name: meta.name, distance: +Math.hypot(dx,dz).toFixed(2),
        alignment: +((dx*x+dz*z)/Math.hypot(dx,dz)).toFixed(2),
        close: meta.mesh.parent.getCurrentLevel() === 0, walkable: r._isWalkablePoint(p.x,p.z) };
    },coords);
    console.log(id, result);
    await page.screenshot({ path: folder + '/' + id + (phone ? '-phone' : '') + '.png' });
    assert.equal(result.name, name);
    assert.ok(result.close);
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
