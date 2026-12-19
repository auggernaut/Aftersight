import { art } from './art.js';
import { createRng } from '../sim/rng.js';

// Screen-space painted Cedar Valley landscape, cached once per viewport resize.
// Painted with vertical sky headroom above y=0 so the continuous 3D camera swoop
// down to street level can smoothly glide the distant cedar ridges to eye-level
// horizon with zero seam, gap, cut, or cross-fade.
function wash(ctx, y, end, colors) {
  const gradient = ctx.createLinearGradient(0, y, 0, end);
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  return gradient;
}

function oval(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  ctx.fill();
}

function fir(ctx, x, y, h, color, rand) {
  ctx.fillStyle = color;
  ctx.fillRect(x - h * 0.012, y - h * 0.86, h * 0.024, h * 0.87);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(x, y - h);
    for (let j = 1; j <= 14; j++) {
      const r = side * h * (0.017 + j * 0.011) * (0.7 + 0.48 * rand());
      const by = y - h + j * h * 0.062;
      ctx.lineTo(x + r * 0.45, by - h * 0.087);
      ctx.lineTo(x + r, by);
      ctx.lineTo(x + r * 0.48, by - h * 0.024);
    }
    ctx.lineTo(x, y - h * 0.14);
    ctx.closePath();
  }
  ctx.fill();
}

export const VALLEY_HORIZON_RATIO = 0.355;

// Align both shorelines to a common horizon. Mirrored tiles keep the edges
// continuous through a full turn. The directions agree at the yaw wrap.
export function drawPanorama(ctx, w, h, horizon, yaw, street, dusk) {
  if (!art.valley) return false;
  const pitch = Math.min(1, street);
  const span = Math.ceil(Math.max(w, h * 1.62) * (1.02 + 0.71*pitch));
  const offset = Math.round(((yaw * 2 * span) % (2 * span)) - 0.032 * w);
  const horizonY = Math.round(horizon);
  const skyHeight = Math.max(horizonY, Math.ceil(h*(0.355+0.26*pitch)));
  function draw(image, shore, opacity) {
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha = opacity;
    const line = Math.round(image.height * shore);
    for (let i=-2; i<=1; i++) {
      const left = offset + i*span;
      if (left >= w || left+span <= 0) continue;
      ctx.save();
      ctx.translate(i%2 ? left+span : left, 0);
      if (i%2) ctx.scale(-1,1);
      ctx.drawImage(image, 0,0, image.width,line, 0,horizonY-skyHeight,span,skyHeight);
      ctx.drawImage(image, 0,line, image.width,image.height-line, 0,horizonY,span,h-horizonY+1);
      ctx.restore();
    }
    ctx.restore();
  }
  const blue = art.bluehour ? Math.min(1,dusk*1.57) : 0;
  if (blue < 1) draw(art.valley,0.432,1);
  if (blue) draw(art.bluehour,0.871,blue);
  return true;
}
const TAU = Math.PI * 2;

function drawWrapped(panoW, drawFn) {
  drawFn(0);
  drawFn(-panoW);
  drawFn(panoW);
}

/**
 * Paint a seamless horizontally periodic Cedar Valley panorama (sky, sun, clouds,
 * ridgelines, cedar forests, lake water & glints) so rotating 360° in overview or
 * Street View wraps with zero hard seam or jump.
 */
export function paintValley(ctx, w, h, { topPad = 0, includeCorners = true } = {}) {
  const rand = createRng(428);
  const horizon = h * VALLEY_HORIZON_RATIO;
  const s = Math.min(w, h);

  ctx.save();
  ctx.translate(0, topPad);

  // The horizon is continuous around the island. The bank of lit clouds
  // on the sunset side softens into smaller distant wisps to the east.
  const azure = ctx.createLinearGradient(0, -topPad, 0, horizon);
  const split = topPad / (topPad + horizon);
  azure.addColorStop(0, '#38639d');
  azure.addColorStop(split, '#7ab3d5');
  azure.addColorStop(split + (1 - split) * 0.31, '#e9d8c8');
  azure.addColorStop(split + (1 - split) * 0.59, '#ffc692');
  azure.addColorStop(1, '#ff987a');
  ctx.fillStyle = azure;
  ctx.fillRect(0, -topPad, w, h + topPad);
  const sx = w * 0.143;
  const sy = h * 0.19;
  drawWrapped(w, (offX) => {
    const cx = sx + offX;
    if (cx + s * 0.67 < 0 || cx - s * 0.67 > w) return;
    const light = ctx.createRadialGradient(cx, sy, 0, cx, sy, s * 0.67);
    light.addColorStop(0, '#fffed9');
    light.addColorStop(0.15, '#fff2bded');
    light.addColorStop(0.45, '#ffd496a1');
    light.addColorStop(1, '#ffb17500');
    ctx.fillStyle = light;
    ctx.fillRect(0, -topPad, w, horizon + topPad);
    oval(ctx, cx, sy, s * 0.042, s * 0.042, '#fffde1');
  });

  for (const [x,y,size] of [
    [0.045,0.137,0.39],[0.28,0.174,0.18],[0.595,0.177,0.4],
    [0.724,0.238,0.29],[0.852,0.133,0.48],[0.34,-0.04,0.31],
  ]) {
    const width = size*s;
    // Overlap lobes with a light upper rim and a common shadow base.
    const lobes = [];
    for (let i=0; i<19; i++) {
      const t = i/18;
      const height = (0.65+0.35*Math.cos(11*t))*Math.sin(Math.PI*t);
      const r = 0.034 + (0.09+rand()*0.045)*height;
      lobes.push({x:t-0.5,y:-height*0.13 + rand()*0.027,r});
      for (let j=0; j<4; j++) {
        const a = rand()*Math.PI;
        lobes.push({ x:t-0.5+Math.cos(a)*r, y:-height*0.13-r*0.72*Math.sin(a),
          r:r*(0.16+rand()*0.28) });
      }
    }
    drawWrapped(w, offX => {
      const cx = x*w + offX;
      if (cx + width < 0 || cx-width > w) return;
      ctx.save();
      ctx.translate(cx, y*h);
      ctx.scale(width, width*0.83);
      const sunSide = x < 0.143 ? 1 : -1;
      const base = wash(ctx, -0.23,0.05,['#fff9d6','#ffd49f','#f5ad8b','#df998b']);
      for (const {x:lx,y:ly,r} of lobes) {
        oval(ctx,lx,ly,r*1.2,r,base);
      }
      for (const {x:lx,y:ly,r} of lobes) {
        const glow = ctx.createRadialGradient(lx+sunSide*r*0.64, ly-r*0.92, 0, lx, ly, 1.38*r);
        glow.addColorStop(0,'#fffbe1ee');
        glow.addColorStop(0.31,'#ffe3b494');
        glow.addColorStop(0.68,'#ffbb860a');
        glow.addColorStop(1,'#e99d8b00');
        oval(ctx,lx,ly,r*1.2,r,glow);
      }
      oval(ctx,0,0.024,0.53,0.038,'#ffb08890');
      ctx.restore();
    });
    for (let i=0; i<44; i++) {
      const ox = width*(rand()-0.5)*1.36, cy = y*h+(rand()*0.11-0.03)*width;
      const rx = (rand()*0.14+0.01)*width, ry = (rand()*0.005+0.0015)*width;
      drawWrapped(w, offX => oval(ctx,x*w+ox+offX,cy,rx,ry,i%3 ? '#ffcb9d8a':'#fff1c775'));
    }
  }

  // Strictly periodic ridgelines and progressively darker cedar forests (y(0) === y(w), zero seam)
  const ridges = [
    ['#bc8292', '#ffcea1', 0.215, 0.105],
    ['#8d7e99', '#ffb480', 0.26, 0.094],
    ['#69758a', '#f1bc95', 0.305, 0.081],
    ['#3f6477', '#adc2b4', 0.354, 0.063],
    ['#193e4e', '#477967', 0.428, 0.044],
  ];
  ridges.forEach(([top, base, y, depth], i) => {
    const points = [];
    const step = 2;
    for (let x = 0; x <= w + step; x += step) {
      const t = (x % w) / w;
      const ang = t * TAU;
      const slope = (0.5 - 0.5 * Math.cos(ang)) * depth;
      const rock =
        Math.sin(ang * 3 + 4 * i) * 0.019 +
        Math.cos(ang * 9 + i * 1.3) * 0.008 +
        Math.sin(ang * 17 + i * 2.1) * 0.004 +
        Math.cos(ang * 29 + i * 3.2) * 0.004 +
        Math.sin(ang * 57 + i * 1.83) * 0.002 +
        Math.cos(ang * 143 + i) * 0.001;
      points.push([x, h * (y + slope + rock)]);
    }
    const color = wash(ctx, h * y, horizon, [top, base]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (const [x, py] of points) ctx.lineTo(x, py);
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    if (i > 0) {
      for (let p = 0; p < points.length - 1; p++) {
        const [x, py] = points[p];
        if (x >= w) continue;
        const fh = s * (0.003 + rand() * i * 0.008) * (0.8 + 0.2*Math.sin(63*x/w+i));
        const seedOffset = rand();
        const drawTree = (tx) => {
          const treeRand = createRng(Math.floor((p + 1) * 97 + i * 1331 + seedOffset * 9999));
          fir(ctx, tx, py + 3, fh, color, treeRand);
        };
        drawTree(x);
        if (i >= 3 && rand() > 0.54) {
          const tall = fh*(1.05 + rand()*0.75);
          fir(ctx, x, py+tall*0.54, tall, i === 3 ? '#274b5a46':'#0a303563',rand);
        }
        if (x < 24) drawTree(x + w);
        else if (x > w - 24) drawTree(x - w);
      }
    }
  });

  // Shimmering lake water below the ridgeline horizon
  ctx.fillStyle = wash(ctx, horizon, h, ['#516e75', '#5b9d99', '#348d91', '#10566a']);
  ctx.fillRect(0, horizon, w, h - horizon);
  // Reflect short strips of the far shore into the water below them.
  ctx.save();
  ctx.globalAlpha = 0.33;
  const dp = ctx.getTransform().a;
  const source = document.createElement('canvas');
  const rows = Math.ceil(h*0.20);
  source.width = Math.ceil(w*dp);
  source.height = Math.ceil(rows*dp);
  source.getContext('2d',{willReadFrequently:true}).drawImage(ctx.canvas,
    0,(topPad+horizon-rows)*dp,w*dp,rows*dp,0,0,w*dp,rows*dp);
  for (let line=0; line<h*0.19; line+=2) {
    const sy = Math.min(horizon-2, horizon-line*0.83-rand()*4);
    ctx.drawImage(source,0,(rows+sy-horizon)*dp,w*dp,2*dp,
      -5 + rand()*4, horizon+line,w+10,2);
    ctx.globalAlpha *= 0.968;
  }
  ctx.restore();
  const sunbeam = ctx.createRadialGradient(sx,horizon,0,sx,horizon,h*0.69);
  sunbeam.addColorStop(0,'#ffc37a9c');
  sunbeam.addColorStop(1,'#ffc37a00');
  ctx.fillStyle = sunbeam;
  ctx.fillRect(0,horizon,w,h-horizon);
  const glintCount = Math.round(3500 * Math.max(1, w / Math.max(1, h * 1.4)));
  for (let i = 0; i < glintCount; i++) {
    const t = rand() ** 2;
    const x = rand() * w;
    const dxSun = Math.min(Math.abs(x - sx), w - Math.abs(x - sx));
    const glint = dxSun < (0.035 + t * 0.22) * rand() * w;
    const rx = s * (0.002 + rand() * 0.022) * (t+0.6);
    const ry = 0.28 + t * rand() * 1.3;
    const py = horizon + t * (h - horizon);
    const col = glint ? '#ffdb85b3' : i % 2 ? '#f0ffe93a' : '#0a485d32';
    oval(ctx, x, py, rx, ry, col);
    if (x - rx < 0) oval(ctx, x + w, py, rx, ry, col);
    else if (x + rx > w) oval(ctx, x - w, py, rx, ry, col);
  }

  if (includeCorners) {
    paintValleyCorners(ctx, w, h);
  }

  ctx.restore();
}

/**
 * Foreground lakeshore fir framing in the bottom viewport corners, painted onto a
 * separate transparent layer so it stays anchored around the floating town island
 * while the distant valley panorama scrolls smoothly underneath.
 */
export function paintValleyCorners(ctx, w, h) {
  const rand = createRng(912);
  const s = Math.min(w, h);
  ctx.save();
  for (const side of [0, 1]) {
    const sign = side ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const color = ['#387672', '#22524c', '#113844'][i];
      for (let x = 0; x < w * 0.43; x += 2 + i * 2) {
        const y = h * (0.91 + i * 0.048 + (x / w) * 0.69 + Math.sin((x / w) * 31 + i + side) * 0.02);
        const height = s * (0.025 + rand() * 0.102) * (1 - x / w);
        ctx.fillStyle = color;
        ctx.fillRect(w * side + sign * x - 5, y, 10, h);
        fir(ctx, w * side + sign * x, y + 6, height, color, rand);
      }
    }
    for (const [x, y, height] of [
      [0.035, 0.985, 0.204],
      [0.084, 1, 0.148],
      [0.14, 1.04, 0.116],
    ]) {
      fir(ctx, w * side + sign * x * s, h * y, s * (height + rand() * 0.05), '#0b3441', rand);
    }
  }
  ctx.restore();
}

export function drawBirds(ctx, w, h, time, { yOffset = 0, xShift = 0, wrapW = 0, alpha = 1 } = {}) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#244d58';
  ctx.lineWidth = Math.min(2, w / 500);
  ctx.lineCap = 'round';
  const span = wrapW > 0 ? wrapW : w;
  for (const [dx, dy, size] of [
    [0, 0, 1],
    [-32, -12, 0.68],
    [30, 15, 0.8],
    [-54, 9, 0.5],
    [58, 7, 0.45],
  ]) {
    const s = Math.min(w, h) / 850;
    const rawX = w * 0.788 + xShift + s * (dx + 27 * Math.sin(time * 0.13));
    const x = wrapW > 0 ? (((rawX + 60) % span) + span) % span - 60 : rawX;
    if (x < -40 || x > w + 40) continue;
    const y = h * (w < h ? 0.047 : 0.117) + yOffset + s * (dy + 6 * Math.cos(time * 0.35));
    const r = size * 11 * s;
    const wing = r * (0.38 + 0.3 * Math.cos(time * 2.3 + dx));
    ctx.beginPath();
    ctx.moveTo(x - r, y - wing);
    ctx.quadraticCurveTo(x - r * 0.4, y - wing, x, y);
    ctx.quadraticCurveTo(x + r * 0.4, y - wing, x + r, y - wing * 0.9);
    ctx.stroke();
  }
  ctx.restore();
}
