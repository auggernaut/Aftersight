/* Capture floating 3D diorama + painted backdrop + resident story pin screenshots
 * on desktop (1280x800) and phone (390x664) to /workspace/aftersight-shots-diorama/.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright-core');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const OUT_DIR = '/workspace/aftersight-shots-diorama';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function startStaticServer(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const filePath = path.join(root, rel);
      if (!filePath.startsWith(root) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, url } = await startStaticServer(DIST_DIR);
  const errors = [];

  const browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
    ],
  });

  try {
    // --- DESKTOP (1280x800) ---
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktopCtx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`desktop console.error: ${m.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`desktop pageerror: ${err.message}`));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.click('#btnStart');
    await page.waitForSelector('#hud', { state: 'visible' });
    await page.evaluate(() => {
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.spawnPin('keystone_arrival');
      window.__AS.triggerResidentEvent('dale', {
        text: 'Dale picked up a steady morning run across Cedar River bridge.',
        status: 'thriving',
      });
      window.__AS.triggerResidentEvent('mei', {
        text: 'Mei opened Friday evening hours as Main Street foot traffic picked up.',
      });
    });
    await page.waitForSelector('#residentPinLayer .resident-pin[data-resident-id="dale"]', { state: 'visible', timeout: 3000 });
    await page.waitForTimeout(400);

    const townStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
      residentPins: window.__AS.residentPins(),
      decisionPins: window.__AS.pins().length,
      headlines: document.querySelectorAll('.map-headline').length,
    }));
    console.log('Desktop town diorama:', JSON.stringify(townStats));
    await page.screenshot({ path: path.join(OUT_DIR, 'diorama-town-desktop.png') });

    // Tap Dale's resident story pin -> swoop to street level with "Just happened" badge & painted sky backdrop
    const dalePinPt = await page.evaluate(() => window.__AS.residentPins().find((p) => p.id === 'dale'));
    await page.mouse.click(dalePinPt.x, dalePinPt.y);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning && s.kind === 'resident' && s.id === 'dale';
    }, null, { timeout: 3000 });
    await page.waitForTimeout(320);

    const resStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
      badge: document.querySelector('#streetInfo .resident-just-happened')?.textContent?.trim() || '',
      daleNews: window.__AS.hasResidentNews('dale'),
    }));
    console.log('Desktop resident street view:', JSON.stringify(resStats));
    await page.screenshot({ path: path.join(OUT_DIR, 'diorama-resident-desktop.png') });

    // Zoom back out to town & fly to Town Hall building street view (9, 6)
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__AS.streetState().open, null, { timeout: 3000 });
    await page.waitForTimeout(180);

    const bldgPt = await page.evaluate(() => window.__AS.projectTile(9, 6));
    await page.mouse.click(bldgPt.gx, bldgPt.gy);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning && s.kind === 'building';
    }, null, { timeout: 3000 });
    await page.waitForTimeout(320);

    const bldgStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
    }));
    console.log('Desktop building street view (Town Hall):', JSON.stringify(bldgStats));
    await page.screenshot({ path: path.join(OUT_DIR, 'diorama-building-desktop.png') });

    await desktopCtx.close();

    // --- PHONE (390x664, dpr=2, hasTouch) ---
    const phoneCtx = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const mPage = await phoneCtx.newPage();
    mPage.on('console', (m) => {
      if (m.type() === 'error') errors.push(`phone console.error: ${m.text()}`);
    });
    mPage.on('pageerror', (err) => errors.push(`phone pageerror: ${err.message}`));

    await mPage.goto(url, { waitUntil: 'networkidle' });
    await mPage.evaluate(() => document.fonts.ready);
    await mPage.click('#btnStart');
    await mPage.waitForSelector('#hud', { state: 'visible' });
    await mPage.evaluate(() => {
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.spawnPin('keystone_arrival');
      window.__AS.triggerResidentEvent('dale', {
        text: 'Dale picked up a steady morning run across Cedar River bridge.',
        status: 'thriving',
      });
    });
    await mPage.waitForSelector('#residentPinLayer .resident-pin[data-resident-id="dale"]', { state: 'visible', timeout: 3000 });
    await mPage.waitForTimeout(400);

    const phoneTownStats = await mPage.evaluate(() => ({
      stats: window.__AS.renderStats(),
      residentPins: window.__AS.residentPins(),
    }));
    console.log('Phone town diorama:', JSON.stringify(phoneTownStats));
    await mPage.screenshot({ path: path.join(OUT_DIR, 'diorama-town-phone.png') });

    // Tap Dale's resident story pin on phone -> street-level resident view with "Just happened"
    const mDalePinPt = await mPage.evaluate(() => window.__AS.residentPins().find((p) => p.id === 'dale'));
    await mPage.touchscreen.tap(mDalePinPt.x, mDalePinPt.y);
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning && s.kind === 'resident' && s.id === 'dale';
    }, null, { timeout: 3000 });
    await mPage.waitForTimeout(320);

    const phoneResStats = await mPage.evaluate(() => ({
      stats: window.__AS.renderStats(),
      badge: document.querySelector('#streetInfo .resident-just-happened')?.textContent?.trim() || '',
    }));
    console.log('Phone resident street view:', JSON.stringify(phoneResStats));
    await mPage.screenshot({ path: path.join(OUT_DIR, 'diorama-resident-phone.png') });

    await phoneCtx.close();

    if (errors.length > 0) {
      console.error('Errors during diorama screenshot run:\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('All 5 diorama screenshots saved cleanly to', OUT_DIR);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
