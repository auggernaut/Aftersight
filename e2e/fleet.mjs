// The standalone showcase stages both ownership paths without touching a campaign.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const root = new URL('../shots/blender/', import.meta.url);
const out = process.env.OUT || 'shots/blender/fleet';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const phone of [false, true]) {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 740 } : { width: 1280, height: 800 },
      isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' || m.text().includes('Could not load')) errors.push(m.text());
    });
    await page.goto(new URL('AfterSight-Fleet.html', root).href);
    const snap = name => page.screenshot({path: out + '/' + name + (phone ? '-phone' : '') + '.png'});
    const press = id => phone ? page.tap(id) : page.click(id);
    const settle = async () => {
      await page.waitForFunction(() => {
        const api = window.__AS;
        return api?.streetState().kind === 'vehicle' && !api.streetState().transitioning &&
          api.renderer.streetRig?.vehicle?.id === document.getElementById('fleetSelect').value;
      });
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    };
    await settle();
    await snap('robotaxi');
    const stats = await page.evaluate(() => {
      const { engine, renderer } = window.__AS;
      const t = renderer.traffic3d;
      return {
        fit: document.getElementById('fleet').getBoundingClientRect().width <= innerWidth,
        id: renderer.streetRig.vehicle.id, speed: engine.speed,
        benches: renderer.buildings3d.group.children.filter(m => m.name === 'Civic Square bench').length,
        meshes: [t.robotaxis, t.shuttles, t.corpAutoTrucks, t.coopAutoTrucks, t.corpVans, t.coopVans,
          t.corpDeliveryBots, t.coopDeliveryBots, t.corpCrewBots, t.coopCrewBots, t.corpDrones, t.coopDrones,
          t.sedans].map(pool => pool.geometry.index?.count / 3),
      };
    });
    console.log(phone ? 'Phone' : 'Desktop', stats, errors);
    assert.ok(stats.fit && stats.id.startsWith('robotaxi') && !stats.speed);
    assert.ok(stats.meshes.every(n => n > 1000) && stats.benches > 0);
    await press('#nextTrip');
    await settle();
    await snap('shuttle');
    await press('#nextTrip');
    await settle();
    await snap('stride');
    const courier = () => page.evaluate(() => {
      const { renderer: r } = window.__AS;
      const bot = r.streetRig.vehicle;
      const rig = r.traffic3d.strideRigs.get(bot.id);
      const point = r._projectRaw(bot.u, bot.height * .6 + rig.root.position.y, bot.v);
      return { id: bot.id, picked: r.pickStreetTarget(point.x, point.y)?.vehicle?.id,
        rendered: rig.root.visible && rig.body.isSkinnedMesh, distance: bot.bobPhase,
        joints: rig.body.skeleton.bones.length, knee: rig.root.getObjectByName('KneeL').quaternion.x };
    });
    const resting = await courier();
    assert.ok(resting.rendered && resting.joints === 13);
    assert.equal(resting.picked, resting.id);
    assert.ok((await page.locator('#streetInfo').innerText()).includes('Stride courier'));
    await press('#drive');
    await page.waitForFunction(() => window.__AS.renderer.streetRig.vehicle?.bobPhase > 0.5);
    const inMotion = await courier();
    assert.notEqual(inMotion.knee, resting.knee);
    await press('#drive');
    await snap('stride-walk');
    await press('#prevTrip');
    await settle();
    await press('#sky');
    await page.waitForTimeout(500);
    await snap('dusk');
    await page.selectOption('#fleetSelect', 'autoTruck_corp_2');
    await settle();
    await snap('freight');
    const position = () => page.evaluate(() => window.__AS.renderer.streetRig.vehicle.distance);
    const start = await position();
    await press('#drive');
    await page.waitForFunction(d => window.__AS.renderer.streetRig.vehicle?.distance > d, start);
    await press('#drive');
    const end = await position();
    await page.waitForTimeout(250);
    assert.equal(await position(), end);
    await press('#streetBack');
    await page.waitForFunction(() => window.__AS.cameraState().mode === 'town');
    assert.equal(await page.evaluate(() => localStorage.getItem('aftersight_v2_save')), null);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
