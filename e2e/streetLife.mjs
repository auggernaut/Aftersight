// Run against the production build with node e2e/streetLife.mjs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';

const dir = process.env.OUT || 'shots/street-life';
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
  const suffix = phone ? 'phone' : 'desktop';
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 740 } : { width: 1280, height: 800 },
    isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1,
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const snap = name => page.screenshot({ path: dir + '/' + name + '-' + suffix + '.png' });
  const settle = () => page.waitForFunction(() => {
    const api = window.__AS;
    return api.streetState().open && !api.streetState().transitioning && !api.renderer.streetRig?.glide;
  });

  await page.goto(url);
  await page.click('#btnStart');
  await page.evaluate(() => {
    const api = window.__AS;
    api.setDaylight(true);
    api.renderer.resetCamera({ instant: true });
    api.renderer.setYaw(-1.4);
    api.openStreetResident('dale');
  });
  await settle();
  const read = () => page.evaluate(() => {
    const { engine, renderer, streetView } = window.__AS;
    const w = streetView.speaker;
    const rig = renderer.characters3d.residentRigs.get(w?.id);
    const p = renderer.camera.position;
    return {
      id: w?.id, month: engine.state.month, held: w?.talking, position: [w?.u, w?.v],
      alignment: rig && Math.cos(rig.yaw - Math.atan2(p.x - w.u, p.z - w.v)),
      visible: rig?.root.visible,
      profile: document.getElementById('streetInfo').innerText,
      situation: engine.state.residents.find(r => r.id === w?.id)?.situation,
      buttons: [...document.querySelectorAll('#streetInfo button')].map(b => b.className),
      purpose: w?.purpose,
      traffic: engine.agents.vehicles.map(v => [v.u, v.v]),
      walking: engine.agents.walkers.map(a => [a.u, a.v]),
    };
  });
  const first = await read();
  await snap('conversation');
  await page.waitForTimeout(400);
  const second = await read();
  assert.equal(second.id, 'dale');
  assert.ok(second.held && second.visible && second.alignment > 0.99);
  assert.ok(second.profile.includes(second.situation) && second.profile.includes(second.purpose));
  assert.deepEqual(second.buttons, ['street-dismiss']);
  assert.deepEqual(first.position, second.position);
  assert.equal(first.month, second.month);
  assert.notDeepEqual(first.traffic, second.traffic);
  assert.notDeepEqual(first.walking, second.walking);
  if (phone) await page.tap('.street-dismiss');
  else await page.keyboard.press('ArrowRight');
  await page.waitForFunction(([x, z]) => {
    const { renderer, engine, streetView } = window.__AS;
    const dale = engine.agents.residentWalkers.find(a => a.id === 'dale');
    return !renderer.speaker && !streetView.speaker && !dale.talking && Math.hypot(dale.u - x, dale.v - z) > 0.12;
  }, second.position);
  assert.equal(await page.locator('#streetInfo').textContent(), '');

  // Test the real pointer listeners against moving objects. Project and press
  // in the same animation frame to avoid test runner latency on software GL.
  async function tapMoving(vehicle) {
    return page.evaluate(({ vehicle, phone }) => {
      const { renderer: r, engine, streetView } = window.__AS;
      const targets = vehicle ? engine.agents.vehicles : engine.agents.walkers;
      const pointerType = phone ? 'touch' : 'mouse';
      for (let i = 0; i < 14; i++) {
        r.streetLook(Math.PI / 7, -r.streetRig.pitch - 0.04, { immediate: true });
        for (const a of targets) {
          const pt = r._projectRaw(a.u, vehicle ? 0.11 : a.surfaceY + 0.092, a.v);
          if (pt.behind || pt.x < 20 || pt.x > innerWidth - 20 || pt.y < 70 || pt.y > innerHeight - 90) continue;
          const hit = r.pickStreetTarget(pt.x, pt.y, { pointerType });
          if (!hit || (vehicle ? hit.vehicle !== a : hit.id !== a.id)) continue;
          for (const type of ['pointerdown', 'pointerup']) {
            streetView.host.dispatchEvent(new PointerEvent(type, {
              pointerId: 22, pointerType, clientX: pt.x, clientY: pt.y, bubbles: true,
            }));
          }
          return { id: a.id, from: a.origin?.label, to: a.destination?.label, purpose: a.purpose };
        }
      }
      return null;
    }, { vehicle, phone });
  }

  // A truck may block every passerby at the instant Dale walks off. Check
  // the next few live frames, then look down both sides of Main Street.
  let person;
  for (let attempt = 0; attempt < 6 && !person; attempt++) {
    if (attempt === 3) {
      await page.evaluate(() => window.__AS.openStreetBuilding(7, 7));
      await settle();
    }
    person = await tapMoving(false);
    if (!person) await page.waitForTimeout(300);
  }
  assert.ok(person, 'A passerby was visible and could be selected');
  await settle();
  await page.waitForTimeout(250);
  const focused = await read();
  assert.equal(focused.id, person.id);
  assert.ok(focused.held && focused.visible && focused.alignment > 0.99);
  assert.ok(focused.profile.includes(person.purpose));
  assert.deepEqual(focused.buttons, ['street-dismiss']);
  await snap('neighbor');
  if (phone) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 160, y: 210 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 260, y: 212 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(250, 240);
    await page.mouse.down();
    await page.mouse.move(330, 246, { steps: 3 });
    await page.mouse.up();
  }
  assert.equal((await read()).id, undefined);
  assert.equal(await page.evaluate(() => window.__AS.engine.agents.walkers.some(a => a.talking)), false);

  await page.evaluate(() => window.__AS.openStreetBuilding(9, 6));
  await settle();
  await snap('town-hall');
  const trip = await tapMoving(true);
  assert.ok(trip && trip.from !== trip.to, 'A vehicle with different endpoints is selectable');
  const info = await page.locator('#streetInfo').innerText();
  for (const s of [trip.from, trip.to, trip.purpose]) assert.ok(info.includes(s), s);
  await snap('trip');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__AS.streetState().open);
  await page.evaluate(() => {
    const { renderer } = window.__AS;
    renderer.resetCamera({ instant: true });
  });
  await snap('overview');

  // Zoomed town view also accepts a tap on a neighbor without a story pin.
  await page.evaluate(() => {
    const { engine, renderer } = window.__AS;
    engine.setSpeed(0);
    renderer.zoomBy(1.45 / renderer.zoom);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const neighbor = await page.evaluate(() => {
    const { engine, renderer: r } = window.__AS;
    for (const w of engine.agents.walkers) {
      const p = r._projectRaw(w.u, w.surfaceY + 0.088, w.v);
      if (p.x < 15 || p.y < 105 || p.x > innerWidth - 15 || p.y > innerHeight - 100) continue;
      if (document.elementFromPoint(p.x, p.y) !== r.canvas) continue;
      if (r.hitTestResidentWalker(p.x, p.y, 27)?.id === w.id) return { id: w.id, x: p.x, y: p.y };
    }
    return null;
  });
  assert.ok(neighbor, 'a neighbor can be reached from town');
  if (phone) await page.touchscreen.tap(neighbor.x, neighbor.y);
  else await page.mouse.click(neighbor.x, neighbor.y);
  await settle();
  assert.equal((await read()).id, neighbor.id);
  const frozen = await read();
  await page.waitForTimeout(300);
  const still = await read();
  assert.deepEqual(still.traffic, frozen.traffic, 'manual pause keeps traffic paused');
  assert.deepEqual(still.walking, frozen.walking);

  // Tap a clear patch of ground to let the speaker go.
  const ground = await page.evaluate(() => {
    const r = window.__AS.renderer;
    const bottom = document.getElementById('streetInfo').getBoundingClientRect().top;
    for (let y = bottom - 15; y > 80; y -= 48) {
      for (let i = 0; i <= 12; i++) {
        const x = Math.round(20 + (innerWidth - 40) * i / 12);
        if (r.pickStreetTarget(x, y, { pointerType: 'touch' })?.kind === 'ground') return { x, y };
      }
    }
    return null;
  });
  assert.ok(ground);
  if (phone) await page.touchscreen.tap(ground.x, ground.y);
  else await page.mouse.click(ground.x, ground.y);
  assert.equal((await read()).id, undefined);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__AS.streetState().open);
  await page.evaluate(() => {
    const { engine, renderer } = window.__AS;
    engine.setSpeed(1);
    renderer.resetCamera({ instant: true });
    renderer.autoDayCycle = true;
    renderer.clock = 13.2;
    window.__AS.openStreetBuilding(7, 7);
  });
  await settle();
  await snap('dusk');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__AS?.renderStats().drawCalls > 0, null, { timeout: 10000 });
  await page.waitForSelector('#btnContinue:not(.hidden)', { timeout: 2500 });
  await page.click('#btnContinue');
  await page.waitForSelector('#hud', { state: 'visible' });
  await page.close();
  console.log(suffix, 'street life passed');
}

try {
  await check(false);
  await check(true);
} finally {
  await browser.close();
  await server?.close();
  assert.deepEqual(errors, []);
}
