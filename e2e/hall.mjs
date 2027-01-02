// npm run build && node tools/blender/preview.mjs && node tools/blender/hall.mjs && node e2e/hall.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const folder = new URL('../shots/blender/', import.meta.url);
mkdirSync(new URL('hall/',folder),{recursive:true});
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
const errors = [];
async function check(mobile) {
  const label = mobile ? 'phone' : 'desktop';
  const page = await browser.newPage({
    viewport:mobile ? {width:390,height:844} : {width:1280,height:800},
    isMobile:mobile, hasTouch:mobile, reducedMotion:'reduce',
  });
  page.setDefaultTimeout(35000);
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  const click = sel => mobile ? page.tap(sel) : page.click(sel);
  const shot = name => page.screenshot({path:fileURLToPath(new URL(`hall/${label}-${name}.png`,folder))});
  const state = ()=>page.evaluate(()=>{
    const {engine}=window.__AS;
    const s=engine.state;
    return {month:s.month,treasury:s.treasury,compute:s.civic.compute,promise:s.perception.promises[0]?.status,
      report:engine.timelineReport(),paused:engine.isClockPaused(),outlook:s.outlook.event?.kind};
  });
  const tab = id=>click(`#hallPanel nav [data-tab="${id}"]`);
  const section = id=>click(`.hall-rail [data-section="${id}"]`);
  const review = id=>click(`[data-review="${id}"]`);
  const checkWidth = async () => {
    const spill=await page.locator('#hallPanel, .hall-scroll, #hallPanel nav, #hallPanel footer')
      .evaluateAll(nodes=>nodes.map(node=>node.scrollWidth-node.clientWidth));
    assert(spill.every(v=>v<=1),'overflow '+spill);
  };
  await page.goto(new URL('AfterSight-Blender.html',folder).href);
  await page.waitForFunction(()=>!!window.__AS);
  assert(!await page.isVisible('#hallButton'));
  await page.evaluate(()=>{
    const game = window.__AS;
    game.startNew(202618);
    game.engine.setSpeed(0);
    game.renderer.resetCamera({instant:true});
  });
  await shot('map');
  const bounds=await page.locator('#hallButton').boundingBox();
  for(const sel of ['#outlookButton','#camera']) {
    const other=await page.locator(sel).boundingBox();
    assert(bounds.x+bounds.width<=other.x || bounds.y+bounds.height<=other.y);
  }
  await click('#hallButton');
  await checkWidth();
  await shot('hall');
  await review('buyCoop');
  await checkWidth();
  await shot('buy');
  assert.equal((await state()).treasury,12);
  await click('[data-enact="buyCoop"]');
  assert.equal((await state()).compute,'coop');
  assert.equal((await state()).treasury,4);
  await click('.hall-feedback [data-tab="residents"]');
  await checkWidth();
  assert.equal(await page.locator('.hall-voices button').count(),6);
  await shot('voices');
  await click('.hall-link[data-section="pledges"]');
  await review('jobs');
  await click('[data-pledge="jobs"]');
  assert.equal((await state()).promise,'open');
  await section('rosa');
  await checkWidth();
  await shot('resident');
  assert((await page.innerText('.hall-person')).includes('Rosa'));
  await click('#hallPanel [data-close]');
  await page.evaluate(()=>window.__AS.fastForward(9));
  const original=await state();
  assert(['kept','missed'].includes(original.promise));
  await click('#hallButton');
  await tab('timelines');
  await shot('paths');
  const coop=original.report.decisions.find(d=>d.target==='buyCoop');
  await review(coop.id);
  await click('[data-fork]');
  assert.equal((await state()).month,0);
  assert.equal((await state()).compute,null);
  await review('leaseCompute');
  await click('[data-enact="leaseCompute"]');
  await click('#hallPanel [data-close]');
  await page.evaluate(()=>window.__AS.fastForward(9));
  const alternate=await state();
  assert.equal(alternate.compute,'lease');
  assert.equal(alternate.outlook,original.outlook);
  assert.notEqual(alternate.treasury,original.treasury);
  await click('#hallButton');
  await tab('timelines');
  await section(original.report.activeId);
  await checkWidth();
  await shot('compare');
  await click('[data-measure="support"]');
  await click('[data-rename]');
  await page.fill('.hall-rename input','Local & public');
  await click('.hall-rename [type=submit]');
  await click('[data-switch]');
  assert.equal((await state()).treasury,original.treasury);
  await page.reload();
  page.once('dialog', dialog => dialog.dismiss());
  await click('#btnStart');
  assert(await page.isVisible('#btnContinue'));
  await click('#btnContinue');
  await page.evaluate(()=>window.__AS.engine.setSpeed(0));
  const saved=await state();
  assert.equal(saved.report.branches.length,2);
  assert.equal(saved.report.branches[0].name,'Local & public');
  assert.equal(saved.compute,'coop');
  await click('#hallButton');
  await tab('timelines');
  await section(alternate.report.activeId);
  page.once('dialog',dialog=>dialog.accept());
  await click('[data-remove]');
  assert.equal((await state()).report.branches.length,1);
  await page.keyboard.press('Escape');
  assert(!await page.isVisible('#hallPanel'));
  if (!mobile) {
    await page.evaluate(()=>{
      window.__AS.openStreetBuilding(9,6);
    });
    await click('[data-town-office]');
    await tab('residents');
    await section('rosa');
    await click('[data-visit="rosa"]');
    await page.waitForSelector('.street-opinion');
    await shot('street');
    await page.goto(new URL('AfterSight-Town-Hall.html',folder).href);
    await page.waitForSelector('.hall-note a');
    const compare = async () => {
      const data = await state();
      const other = data.report.branches.find(b=>!b.active);
      assert.equal(other.name,'Resident co-op');
      assert.equal(data.month,9);
      assert(data.paused);
      assert.equal(await page.evaluate(()=>localStorage.getItem('aftersight_hall_demo')),null);
      return other.comparison.other.treasury - data.treasury;
    };
    assert(await compare()>0);
    await shot('demo');
    await click('.hall-note a');
    assert(await compare()<0);
    await shot('crash');
    await click('#hallPanel [data-close]');
    await click('#outlookButton');
    assert((await page.innerText('#outlookPanel')).includes('Guaranteed rent'));
  } else {
    await page.setViewportSize({width:360,height:640});
    await click('#hallButton');
    await tab('actions');
    await section('Policy');
    await review('localHiring');
    await checkWidth();
    await shot('small');
  }
  console.log(label,'passed',original.treasury,alternate.treasury);
  await page.close();
}
try {
  await check(false);
  await check(true);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
