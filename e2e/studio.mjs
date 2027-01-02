// Open the packed model viewer directly. The studio must work offline.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const dir = process.env.OUT || 'shots/blender/studio';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const phone of [false,true]) {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 740 } : { width: 1280, height: 825 },
      isMobile:phone, hasTouch:phone, deviceScaleFactor:2,
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (r.url().startsWith('http')) errors.push(r.url()); });
    const press = id => phone ? page.tap(id) : page.click(id);
    const capture = name => page.screenshot({ path: dir+'/'+name+(phone?'-phone':'')+'.png' });
    await page.goto(new URL('../shots/blender/AfterSight-Model-Studio.html', import.meta.url).href);
    await page.waitForFunction(() => document.getElementById('status').hidden);
    assert.equal(await page.locator('h1').textContent(),'Stride');
    assert.equal(await page.locator('#assets button').count(),55);
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await capture('stride');
    await press('#walk');
    const canvas = page.locator('#viewport');
    const a = await canvas.screenshot();
    await page.waitForTimeout(220);
    const b = await canvas.screenshot();
    assert.ok(!a.equals(b), 'the walk cycle should move');
    await press('#walk');
    await capture('walking');
    for (const [id, title] of [['glider','Glider cab'],['arcvan','Arc van'],['lineup','Fleet lineup']]) {
      await press('#next');
      assert.equal(await page.locator('h1').textContent(),title);
      assert.ok(await page.locator('#walk').isHidden());
      await capture(id);
      if (id==='lineup' && !phone) await canvas.screenshot({path:dir+'/collection.png'});
    }
    await press('#next');
    assert.equal(await page.locator('h1').textContent(), 'Dale');
    await press('#walk');
    const pose = await canvas.screenshot();
    await page.waitForTimeout(180);
    assert.ok(!pose.equals(await canvas.screenshot()));
    await press('#walk');
    await capture('dale');
    await press('#assets button:first-child');
    await press('#home');
    assert.equal(await page.locator('#walk').textContent(),'Walk');
    await page.close();
    assert.deepEqual(errors,[]);
    console.log((phone ? 'Phone' : 'Desktop')+' studio passed');
  }
} finally {
  await browser.close();
}
