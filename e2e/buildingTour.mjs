// Verify navigation and save isolation in the bundled architecture tour.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const dir = process.env.OUT || 'shots/blender/architecture';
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
    await page.goto(new URL('../shots/blender/AfterSight-Architecture.html', import.meta.url).href);
    const press = s => phone ? page.tap(s) : page.click(s);
    const settle = title => page.waitForFunction(title => {
      const a = window.__AS;
      return a?.streetState().kind === 'building' && !a.streetState().transitioning &&
        document.querySelector('#streetInfo')?.innerText.includes(title);
    }, title);
    await settle('Main St. Books');
    assert.equal(await page.locator('#fleetSelect option').count(), 16);
    assert.ok(await page.evaluate(() => document.getElementById('fleet').getBoundingClientRect().width <= innerWidth));
    await press('#nextTrip');
    await settle('Sunnyside Grocer');
    await press('#prevTrip');
    await settle('Main St. Books');
    await press('#sky');
    await page.waitForFunction(() => window.__AS.renderer.buildings3d.facades.evening.value > .8);
    await page.screenshot({path: dir + (phone ? '/tour-phone.png' : '/tour.png')});
    await page.selectOption('#fleetSelect', {label:'Town Hall'});
    await settle('Cedar Valley Town Hall');
    await press('#drive');
    await page.waitForFunction(() => window.__AS.engine.speed === 1);
    await press('#drive');
    assert.equal(await page.evaluate(() => localStorage.getItem('aftersight_v2_save')), 'unrelated campaign');
    assert.deepEqual(errors, []);
    await page.close();
    console.log((phone ? 'Phone' : 'Desktop') + ' architecture tour passed');
  }
} finally {
  await browser.close();
}
