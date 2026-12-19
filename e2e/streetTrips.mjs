// Run against the production build with node e2e/streetTrips.mjs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';

const dir = process.env.OUT || 'shots/blender/trips';
mkdirSync(dir, { recursive: true });
const offline = process.env.PREVIEW_FILE;
const server = offline ? null : await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = offline ? pathToFileURL(offline).href : server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];

async function check(phone) {
  const device = phone ? 'phone' : 'desktop';
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 740 } : { width: 1280, height: 800 },
    isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, reducedMotion: 'reduce',
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || m.text().includes('Could not load')) errors.push(m.text());
  });
  const press = ({ x, y }) => phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const snap = name => page.screenshot({ path: dir + '/' + name + '-' + device + '.png' });
  await page.goto(url);
  await page.click('#btnStart');
  await page.evaluate(() => {
    const api = window.__AS;
    api.startNew();
    api.setDaylight(true);
    api.engine.setSpeed(0);
    api.renderer.resetCamera({ instant: true });
  });
  await frame();

  for (const kind of ['car', 'road', 'bridge']) {
    // Use the live projection to find a real clickable point. For a bare road
    // or bridge, exclude all direct hits on cars, pedestrians and name tags.
    const point = await page.evaluate(({ kind, phone }) => {
      const { renderer: r, engine } = window.__AS;
      const project = (u, y, v) => {
        const p = r._projectRaw(u, y, v);
        const x = Math.round(p.x), sy = Math.round(p.y);
        if (!p.behind && document.elementFromPoint(x, sy) === r.canvas) return { x, y: sy };
      };
      const trip = (p, car) => ({ ...p, id: car.id, from: car.origin.label, to: car.destination.label, purpose: car.purpose });
      if (kind === 'car') {
        for (const car of engine.agents.vehicles.filter(a => a.kind === 'car' && a.visible && !a.pauseTimer)
          .sort((a, b) => Math.abs(a.u - 8) - Math.abs(b.u - 8))) {
          const p = project(car.u, 0.09, car.v);
          if (p && r.hitTestTownAgent(p.x, p.y)?.vehicle === car) return trip(p, car);
        }
      } else {
        const radius = Math.min(phone ? 26 : 18, Math.max(10, Math.round(64 * 0.44 * r.zoom)));
        for (const tile of engine.town.tiles.filter(t => t.kind === kind)) {
          for (const offset of [0.5, 0.25, 0.75]) {
            const p = project(tile.u + offset, 0.01, tile.v + 0.5);
            if (!p || r.hitTestTownAgent(p.x, p.y, radius)) continue;
            const hit = r._pickTileAtScreen(p.x, p.y);
            if (hit?.road && hit.u === tile.u && hit.v === tile.v && hit.vehicle) return trip(p, hit.vehicle);
          }
        }
      }
    }, { kind, phone });
    assert.ok(point, device + ' has a clickable ' + kind);
    console.log(device, kind, point.id, point.from, point.to);
    await press(point);
    await page.waitForFunction(() => {
      const { open, transitioning } = window.__AS.streetState();
      return open && !transitioning;
    }, null, { timeout: 12000 });
    await frame();
    const read = () => page.evaluate(() => {
      const { renderer: r, streetState } = window.__AS;
      const car = r.streetRig.vehicle;
      return {
        ...streetState(), selected: r.selectedTile, tracking: car?.id, visible: car?.visible,
        car: [car?.u, car?.v], camera: [r.camera.position.x, r.camera.position.z],
        focus: [r.streetRig.baseTarget.x, r.streetRig.baseTarget.z],
      };
    });
    const before = await read();
    assert.equal(before.selected, null);
    assert.equal(before.kind, 'vehicle');
    assert.equal(before.id, point.id);
    assert.equal(before.tracking, point.id);
    assert.ok(before.visible);
    const card = await page.locator('#streetInfo').innerText();
    for (const text of [point.from, point.to, point.purpose]) assert.ok(card.includes(text), card);
    if (kind === 'car') {
      await snap('car');
      await page.evaluate(() => {
        const { engine } = window.__AS;
        engine.setSpeed(1);
        for (let i = 0; i < 8; i++) engine.tickVisual(0.1);
        engine.setSpeed(0);
      });
      await frame();
      const after = await read();
      assert.equal(after.tracking, point.id);
      assert.notDeepEqual(after.car, before.car);
      assert.notDeepEqual(after.camera, before.camera);
      assert.deepEqual(after.focus, after.car);
      if (phone) {
        const cdp = await page.context().newCDPSession(page);
        for (const [type, x] of [['touchStart', 120], ['touchMove', 200], ['touchEnd', null]]) {
          await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 220 }] : [] });
        }
        await cdp.detach();
      } else {
        await page.mouse.move(280, 220);
        await page.mouse.down();
        await page.mouse.move(390, 225, { steps: 2 });
        await page.mouse.up();
      }
    } else if (kind === 'road') {
      await snap('street');
      const ground = await page.evaluate(phone => {
        const r = window.__AS.renderer;
        const bottom = document.querySelector('#streetInfo').getBoundingClientRect().top;
        for (let y = Math.floor(bottom) - 14; y > 80; y -= 32) {
          for (let x = 24; x < innerWidth - 16; x += 42) {
            if (r.pickStreetTarget(x, y, { pointerType: phone ? 'touch' : 'mouse' })?.kind === 'ground') return { x, y };
          }
        }
      }, phone);
      assert.ok(ground, 'street has open pavement to walk on');
      await press(ground);
    }
    if (kind !== 'bridge') {
      const free = await read();
      assert.equal(free.tracking, undefined);
      assert.equal(free.id, null);
      assert.equal(await page.locator('#streetInfo').innerText(), '');
    }
    if (phone) await page.tap('#streetBack');
    else await page.click('#streetBack');
    await page.waitForFunction(() => !window.__AS.streetState().open && window.__AS.cameraState().mode === 'town');
    await frame();
    assert.deepEqual(errors, []);
  }
  await page.close();
}

try {
  if (!process.argv.includes('--phone')) await check(false);
  await check(true);
} finally {
  await browser.close();
  await server?.close();
}
