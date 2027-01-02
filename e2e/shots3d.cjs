/* Capture 3D town, mid-flight swoop, resident & building street-view screenshots
 * on desktop (1280x800) and phone (390x664) to /workspace/aftersight-shots-3d/.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright-core');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const OUT_DIR = '/workspace/aftersight-shots-3d';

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
      window.__AS.headlineLayer.clear();
    });
    await page.waitForTimeout(350);

    const townStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
    }));
    console.log('Desktop town view:', JSON.stringify(townStats));
    await page.screenshot({ path: path.join(OUT_DIR, '3d-town-desktop.png') });

    // Capture mid-flight swoop toward Town Hall (9, 6)
    const bldgPt = await page.evaluate(() => window.__AS.projectTile(9, 6));
    await page.mouse.click(bldgPt.gx, bldgPt.gy);
    await page.waitForFunction(() => {
      const c = window.__AS.cameraState();
      return c.mode === 'flying' && c.position.y < 13 && c.position.y > 2.5;
    }, null, { timeout: 2000 }).catch(() => {});
    const midFlight = await page.evaluate(() => ({
      cam: window.__AS.cameraState(),
      street: window.__AS.streetState(),
    }));
    console.log('Desktop mid-flight:', JSON.stringify(midFlight));
    await page.screenshot({ path: path.join(OUT_DIR, '3d-flight-mid-desktop.png') });

    // Wait for landing at Town Hall
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await page.waitForTimeout(260);
    const bldgStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
    }));
    console.log('Desktop building street view (Town Hall):', JSON.stringify(bldgStats));
    await page.screenshot({ path: path.join(OUT_DIR, '3d-building-desktop.png') });

    // Return to town & open Dale (resident street view)
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__AS.streetState().open, null, { timeout: 3000 });
    await page.waitForTimeout(150);

    const dalePt = await page.evaluate(() => {
      const ws = window.__AS.residentWalkers();
      return ws.find((w) => w.id === 'dale') || ws[0];
    });
    await page.mouse.click(dalePt.x, dalePt.y);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await page.waitForTimeout(260);
    const resStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
    }));
    console.log('Desktop resident street view:', JSON.stringify(resStats));
    await page.screenshot({ path: path.join(OUT_DIR, '3d-resident-desktop.png') });

    // Mill Weir Hydro-Compute Shed (lot slotIndex 25 at tile 15,5): enable flag, rebuild, fly to riverside street view!
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__AS.streetState().open, null, { timeout: 3000 });
    await page.evaluate(() => {
      window.__AS.setFlag('microHydroCompute', true);
    });
    await page.waitForTimeout(220);
    await page.evaluate(() => window.__AS.openStreetBuilding(15, 5));
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await page.waitForTimeout(260);
    const millWeirStats = await page.evaluate(() => ({
      stats: window.__AS.renderStats(),
      cam: window.__AS.cameraState(),
      label: window.__AS.engine.town.get(15, 5)?.lot?.label,
    }));
    console.log('Desktop Mill Weir street view:', JSON.stringify(millWeirStats));
    await page.screenshot({ path: path.join(OUT_DIR, '3d-millweir-desktop.png') });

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
      window.__AS.headlineLayer.clear();
    });
    await mPage.waitForTimeout(350);
    await mPage.screenshot({ path: path.join(OUT_DIR, '3d-town-phone.png') });

    // Phone Town Hall street view
    await mPage.evaluate(() => window.__AS.openStreetBuilding(9, 6));
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await mPage.waitForTimeout(260);
    await mPage.screenshot({ path: path.join(OUT_DIR, '3d-building-phone.png') });

    // Return & open resident street view (Rosa or Dale)
    await mPage.locator('#streetBack').tap();
    await mPage.waitForFunction(() => !window.__AS.streetState().open, null, { timeout: 3000 });
    await mPage.waitForTimeout(150);

    await mPage.evaluate(() => window.__AS.openStreetResident('dale'));
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await mPage.waitForTimeout(260);
    await mPage.screenshot({ path: path.join(OUT_DIR, '3d-resident-phone.png') });

    // Return to town, advance a few months so 1-3 decision pins + headlines + resident tags project on 3D view
    await mPage.locator('#streetBack').tap();
    await mPage.waitForFunction(() => !window.__AS.streetState().open, null, { timeout: 3000 });
    await mPage.evaluate(() => {
      window.__AS.fastForward(4);
      window.__AS.renderer.resetCamera();
      // Zoom in slightly past 1.1x so resident name tags also appear alongside the active decision pins
      window.__AS.renderer.zoomBy(2.35);
    });
    await mPage.waitForTimeout(450);
    const pinsPhoneInfo = await mPage.evaluate(() => ({
      pins: window.__AS.pins().length,
      pinEls: document.querySelectorAll('.map-pin').length,
      tagsVisible: [...document.querySelectorAll('.walker-name-tag')].filter((el) => el.style.display !== 'none').length,
      stats: window.__AS.renderStats(),
    }));
    console.log('Phone town view with pins:', JSON.stringify(pinsPhoneInfo));
    await mPage.screenshot({ path: path.join(OUT_DIR, '3d-town-pins-phone.png') });

    await phoneCtx.close();

    if (errors.length > 0) {
      console.error('Errors during screenshot run:\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('All 9 screenshots saved cleanly to', OUT_DIR);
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
