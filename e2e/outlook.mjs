// npm run build && node tools/blender/preview.mjs && node tools/blender/outlook.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const folder = new URL('../shots/blender/', import.meta.url);
mkdirSync(new URL('outlook/', folder), { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
async function check(mobile) {
  const size = mobile ? 'phone' : 'desktop';
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(45000);
  page.on('pageerror', err => { errors.push(String(err)); console.error(err); });
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const click = sel => mobile ? page.tap(sel) : page.click(sel);
  const shot = name => page.screenshot({ path: fileURLToPath(new URL(`outlook/${size}-${name}.png`, folder)) });
  const state = () => page.evaluate(() => {
    const { engine } = window.__AS;
    const { month, seed, outlook, treasury } = engine.state;
    return { month, seed, outlook, treasury, paused: engine.isClockPaused() };
  });

  await page.goto(new URL('AfterSight-Blender.html', folder).href);
  await page.waitForFunction(() => !!window.__AS);
  assert(!await page.isVisible('#outlookButton'));
  await click('#btnStart');
  await click('#outlookButton');
  assert(await page.isVisible('#outlookPanel[open]'));
  await page.keyboard.press('Escape');
  await page.evaluate(seed => {
    window.__AS.startNew(seed);
    window.__AS.fastForward(3);
    window.__AS.renderer.resetCamera({ instant: true });
  }, mobile ? 202619 : 202638);
  await click('#outlookButton');
  const before = await state();
  assert.equal(before.month, 3);
  assert(before.paused);
  await page.evaluate(() => { window.__AS.engine.tickVisual(10); window.__AS.fastForward(4); });
  assert.equal((await state()).month, 3);
  await shot('report');
  const paid = '.outlook-options button:first-child';
  await click(paid);
  assert.equal((await state()).treasury, before.treasury);
  assert(await page.isVisible('.outlook-numbers small'));
  await shot('preview');
  await click('[data-apply]');
  const after = await state();
  assert(after.outlook.event.response);
  assert.equal(after.treasury, +(before.treasury - after.outlook.event.cost).toFixed(2));
  assert(await page.isVisible('.outlook-commit'));
  await click('header [data-close]');
  assert(!(await state()).paused);
  await page.evaluate(() => window.__AS.engine.setSpeed(0));
  await shot('map');
  const bounds = await page.locator('#outlookButton').boundingBox();
  const camera = await page.locator('#camera').boundingBox();
  assert(bounds.x + bounds.width < camera.x || bounds.y + bounds.height < camera.y);
  await page.reload();
  await page.waitForFunction(() => !!window.__AS);
  await click('#btnContinue');
  await page.evaluate(() => window.__AS.engine.setSpeed(0));
  assert.deepEqual((await state()).outlook, after.outlook);
  await page.evaluate(() => window.__AS.fastForward(3));
  await shot('in-town');
  await click('#outlookButton');
  assert(await page.isVisible('.outlook-commit'));
  assert(!await page.isVisible('[data-apply]'));
  await shot('active');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const api = window.__AS;
    api.fastForward(api.engine.state.outlook.event.end - api.engine.state.month);
  });
  await click('#outlookButton');
  assert(await page.isVisible('.outlook-result'));
  assert(await page.isVisible('.outlook-result small'));
  assert((await page.textContent('.outlook-result')).includes('Compared with no response'));
  await shot('past');
  await page.mouse.click(4, 4);
  assert(!await page.isVisible('#outlookPanel'));
  await click('#btnMenu');
  page.once('dialog', dialog => dialog.accept());
  await click('#menuReplay');
  await page.evaluate(() => window.__AS.fastForward(3));
  assert.deepEqual((await state()).outlook, before.outlook);
  if (mobile) {
    await page.goto(new URL('AfterSight-Outlook.html', folder).href);
    await page.waitForSelector('#outlookPanel[open]');
    await page.setViewportSize({ width: 360, height: 640 });
    const kinds = new Set();
    for (let i = 0; i < 6; i++) {
      await page.selectOption('#outlookPanel select', { index: i });
      kinds.add((await state()).outlook.event.kind);
      assert.equal(await page.locator('.outlook-scroll').evaluate(el => el.scrollWidth - el.clientWidth), 0);
    }
    assert.equal(kinds.size, 6);
    await shot('sample');
    await click('.outlook-options button:last-child');
    await click('[data-apply]');
    assert.equal((await state()).outlook.event.cost, 0);
    assert((await state()).outlook.event.response);
  }
  await page.close();
  console.log(size, 'passed');
}
try {
  await check(false);
  await check(true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
