// Verify navigation and save isolation in the bundled people tour.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const dir = process.env.OUT || 'shots/blender/people';
mkdirSync(dir, {recursive: true});
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const phone of [false, true]) {
    const page = await browser.newPage({
      viewport: phone ? {width: 390, height: 780} : {width: 1360, height: 850},
      isMobile: phone, hasTouch: phone, reducedMotion: phone ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' || m.text().includes('Could not load')) errors.push(m.text()); });
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
    await page.addInitScript(() => localStorage.setItem('aftersight_v2_save', 'unrelated campaign'));
    await page.goto(new URL('../shots/blender/AfterSight-People.html', import.meta.url).href);
    const press = s => phone ? page.tap(s) : page.click(s);

    const settle = id => page.waitForFunction(id => {
      const api = window.__AS;
      const rig = api?.renderer.characters3d.residentRigs.get(id);
      return api?.streetView.speaker?.id === id && !api.streetState().transitioning &&
        !api.renderer.streetRig.glide && rig?.root.visible && rig.person && rig.attention > .98 &&
        rig.person.body.skeleton.getBoneByName('Eyes').scale.y > .95;
    }, id);
    const ids = ['dale','rosa','tessa','jaylen','mei','priya'];
    await settle('dale');
    assert.equal(await page.locator('#fleetSelect option').count(), ids.length);
    assert.ok(await page.evaluate(() => document.getElementById('fleet').getBoundingClientRect().width <= innerWidth));
    const capture = id => page.screenshot({path: dir + '/' + id + (phone ? '-phone' : '') + '.png'});
    for (const id of ids) {
      if (id !== 'dale') await press('#nextTrip');
      await settle(id);
      await capture(id);
      const ok = await page.evaluate(id => {
        const { renderer, streetView, engine } = window.__AS;
        const w = streetView.speaker;
        const actor = renderer.characters3d.residentRigs.get(id);
        const p = renderer.camera.position;
        return w.talking && Math.cos(actor.yaw - Math.atan2(p.x - w.u, p.z - w.v)) > .99 &&
          actor.person.body.skeleton.bones.length === 19 && actor.person.body.isSkinnedMesh &&
          document.getElementById('streetInfo').innerText.includes(engine.state.residents.find(r=>r.id===id).situation);
      }, id);
      assert.ok(ok, id + ' faces the player with the correct story');
    }
    await press('#prevTrip');
    await settle('mei');
    await press('#sky');
    await page.waitForFunction(() => window.__AS.renderer.buildings3d.facades.evening.value > .8);
    await capture('dusk');
    await page.selectOption('#fleetSelect', 'dale');
    await settle('dale');
    const start = await page.evaluate(() => {
      const w = window.__AS.streetView.speaker;
      return [w.u, w.v];
    });
    await press('#drive');
    await page.waitForFunction(([x,z]) => {
      const api = window.__AS;
      const w = api.engine.agents.residentWalkers.find(w => w.id === 'dale');
      return !w.talking && Math.hypot(w.u-x,w.v-z) > .045;
    }, start);
    await capture('walking');
    await press('#drive');
    await settle('dale');
    assert.equal(await page.evaluate(() => localStorage.getItem('aftersight_v2_save')), 'unrelated campaign');
    assert.deepEqual(errors, []);
    await page.close();
    console.log((phone ? 'Phone' : 'Desktop') + ' resident tour passed');
  }
} finally {
  await browser.close();
}
