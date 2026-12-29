// Build the offline game in shots/blender/, then run node e2e/shift.mjs.
// Each run has private Chromium storage. Only the uneventful driving time
// is accelerated. Inputs, career decisions and persistence go through the UI.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const game = new URL('../shots/blender/The-Last-Human-Shift.html', import.meta.url);
const output = new URL('../shots/shift-test/', import.meta.url);
mkdirSync(output, { recursive: true });
const mayor = 'aftersight_v2_save';
const original = JSON.stringify({ version: 7, seed: 40802, month: 120, sentinel: 'mayor' });
const years = [2026, 2027, 2028, 2030, 2032, 2034, 2036];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function check(phone) {
  const label = phone ? 'phone' : 'desktop';
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: phone, isMobile: phone, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  const action = name => page.locator(`[data-do="${name}"]:visible`);
  const hit = button => phone ? button.tap() : button.click();
  const click = name => hit(action(name));
  const choose = id => hit(page.locator(`[data-choice="${id}"]:visible`));
  const advance = seconds => page.evaluate(async s => { await window.__shift.advance(s); }, seconds);
  const career = () => page.evaluate(() => window.__shift.career());
  const progress = () => page.evaluate(() => {
    const r = window.__shift.run();
    return {
      timer: r.timer, target: r.target.id, pos: [r.van.cx, r.van.cz], started: r.started,
      stats: r.stats, boost: r.boost, fleet: r.fleet.length,
    };
  });
  const shot = async name => {
    const path = fileURLToPath(new URL(`${label}-${name}.png`, output));
    await page.screenshot({ path, animations: 'disabled' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `${label} ${name} overflows by ${overflow}px`);
  };
  const phase = async expected => {
    await page.waitForFunction(p => window.__shift?.phase() === p, expected);
    assert.deepEqual(errors, []);
  };
  const assertMayor = async () => assert.equal(await page.evaluate(k => localStorage.getItem(k), mayor), original);

  async function driveFirstRoute() {
    // A tap steers. Keep the accelerator held during the first stretch.
    if (phone) await page.tap('[data-dir="0"]');
    else await page.keyboard.press('ArrowUp');
    const touch = phone && await context.newCDPSession(page);
    if (phone) {
      const box = await page.locator('[data-hold="boost"]:visible').boundingBox();
      assert.ok(box, 'touch boost control');
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    } else await page.keyboard.down('Space');
    await advance(0.45);
    const moving = await progress();
    assert.ok(moving.started && moving.pos[1] < 120, 'north input moves the van');
    assert.ok(moving.boost < 100, 'held boost consumes charge');
    if (phone) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    } else await page.keyboard.up('Space');
    await advance(6);
    const run = await progress();
    assert.ok(run.stats.manual > 0 && run.stats.pay > 0, 'paid diner delivery');
    await shot('street');
  }

  async function finishShift(index) {
    await advance(150);
    await phase('settle');
    const current = await career();
    assert.equal(current.results.length, index + 1);
    assert.equal(current.results[index].year, years[index]);
    if (!index) await shot('receipt');
    await click('next');
    await phase(index === 6 ? 'end' : 'choose');
    console.log(label, years[index], 'complete');
  }

  try {
    await page.goto(game.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__shift);
    await action('new').waitFor();
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [mayor, original]);
    await shot('title');
    await click('new');
    await phase('brief');
    const opening = await career();
    assert.equal(opening.index, 0);
    await shot('brief');
    await click('drive');
    await phase('drive');
    const idle = await progress();
    await shot('depot');
    assert.equal(idle.started, false);
    assert.equal((await progress()).timer, idle.timer);
    await driveFirstRoute();
    await click('pause');
    await phase('pause');
    const saved = await progress();
    await shot('pause');
    assert.deepEqual(await progress(), saved);
    await assertMayor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await click('continue');
    await phase('pause');
    assert.deepEqual(await progress(), saved, 'Continue preserves the paused route');
    await click('resume');
    await phase('drive');
    await finishShift(0);
    const first = (await career()).results[0];
    assert.equal(await page.locator('[data-choice]:visible').count(), 4);
    await shot('offer');
    await choose('equity');
    await phase('brief');
    assert.equal((await career()).path, 'equity');
    await click('drive');
    await phase('drive');
    assert.equal((await progress()).fleet, 2);
    await click('send');
    await advance(1.5);
    await shot('fleet');
    await advance(29);
    assert.equal((await progress()).stats.auto, 1);

    if (!phone) {
      // These choices all remain available if the fleet market crashes.
      const decisions = ['equity', 'motor', 'lease', 'pool', 'studio', 'tickets'];
      for (let i = 1; i <= 6; i++) {
        if (i > 1) {
          await choose(decisions[i - 1]);
          await phase('brief');
          assert.equal((await career()).index, i);
          await click('drive');
          await phase('drive');
          await page.keyboard.press('ArrowUp');
          await advance(1);
          if (i === 3 || i === 6) await shot(i === 3 ? 'blackout' : 'festival');
        }
        await finishShift(i);
      }
      const final = await career();
      assert.deepEqual(final.decisions, decisions);
      assert.deepEqual(final.results.map(r => r.year), years);
      await shot('ending');
      await click('rewind');
      await phase('choose');
      const past = await career();
      assert.equal(past.seed, opening.seed);
      assert.deepEqual(past.world, opening.world);
      assert.deepEqual(past.results, [first]);
      assert.equal(past.path, null);
      await choose('community');
      await phase('brief');
      assert.equal((await career()).path, 'community');
      await shot('alternate');
    }
    await assertMayor();
    assert.deepEqual(errors, []);
    console.log(label, 'passed');
  } catch (error) {
    console.error(label, await page.evaluate(() => window.__shift?.phase()).catch(() => ''), errors);
    await shot('failure').catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

try {
  if (process.env.SHIFT_DEVICE !== 'phone') await check(false);
  if (process.env.SHIFT_DEVICE !== 'desktop') await check(true);
} finally {
  await browser.close();
}
