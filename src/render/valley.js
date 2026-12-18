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

export const VALLEY_HORIZON_RATIO = 0.475;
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

  // Seamless sky wash extending upward through topPad so street-level upward pitch never reveals a gap
  if (topPad > 0) {
    ctx.fillStyle = wash(ctx, -topPad, 2, ['#58b8ce', '#73c7d8']);
    ctx.fillRect(0, -topPad, w, topPad + 2);
  }
  ctx.fillStyle = wash(ctx, 0, horizon, ['#73c7d8', '#c7ede5', '#ffe5b6', '#ffb576']);
  ctx.fillRect(0, 0, w, h);

  // Wrapped sun glow & disc so sun drifts smoothly across the sky when orbiting/turning 360°
  const sx = w * 0.215;
  const sy = h * 0.265;
  drawWrapped(w, (offX) => {
    const cx = sx + offX;
    if (cx + s * 0.45 < 0 || cx - s * 0.45 > w) return;
    const light = ctx.createRadialGradient(cx, sy, 0, cx, sy, s * 0.42);
    light.addColorStop(0, '#fffeda');
    light.addColorStop(0.29, '#ffe3a0ab');
    light.addColorStop(1, '#ffdeb300');
    ctx.fillStyle = light;
    ctx.fillRect(0, -topPad, w, horizon + topPad);
    oval(ctx, cx, sy, s * 0.058, s * 0.058, '#fffde1');
  });

  // Wrapped painterly clouds & high wisps
  const cloudSpecs = [
    [w * 0.02, h * 0.18, s * 0.35],
    [w * 0.72, h * 0.185, s * 0.4],
    [w * 0.45, h * 0.24, s * 0.26],
  ];
  for (const [cx, cy, cw] of cloudSpecs) {
    // Capture deterministic per-cloud puff layout so wrapped copies match identically
    const puffs = Array.from({ length: 24 }, (_, i) => {
      const t = i / 24;
      return [cw * t, -cw * 0.06 * Math.sin(t * Math.PI), cw * (0.025 + rand() * 0.105 * Math.sin(t * Math.PI))];
    });
    const wisps = Array.from({ length: 18 }, () => [
      cw * rand(),
      cw * (0.03 + rand() * 0.12),
      cw * rand() * 0.29,
      cw * 0.012,
    ]);
    drawWrapped(w, (offX) => {
      const bx = cx + offX;
      if (bx + cw * 1.3 < 0 || bx - cw * 0.3 > w) return;
      for (const [off, col] of [
        [0, '#fffce5'],
        [0.025, '#fff0ce'],
        [0.066, '#fdd6b4'],
      ]) {
        for (const [px, py, r] of puffs) oval(ctx, bx + px, cy + py + cw * off, r * 1.35, r, col);
      }
      for (const [wx, wy, wrx, wry] of wisps) oval(ctx, bx + wx, cy + wy, wrx, wry, '#ffe1c0');
    });
  }

  for (let i = 0; i < 32; i++) {
    const x = w * rand();
    const y = h * (0.11 + 0.2 * rand());
    const rx = s * rand() * 0.11;
    const ry = s * 0.002;
    drawWrapped(w, (offX) => {
      const px = x + offX;
      if (px + rx < 0 || px - rx > w) return;
      oval(ctx, px, y, rx, ry, '#fff9daaa');
    });
  }

  // Strictly periodic ridgelines and progressively darker cedar forests (y(0) === y(w), zero seam)
  const ridges = [
    ['#988fa3', '#ffc9a0', 0.2, 0.16],
    ['#6c8898', '#f4bb9b', 0.255, 0.13],
    ['#447783', '#adbfb1', 0.3, 0.106],
    ['#26646b', '#81aea1', 0.37, 0.074],
    ['#155158', '#327974', 0.42, 0.07],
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
        Math.cos(ang * 29 + i * 3.2) * 0.002;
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
    if (i > 1) {
      for (let p = 0; p < points.length - 1; p++) {
        const [x, py] = points[p];
        if (x >= w) continue;
        const fh = s * (0.004 + rand() * (i - 1) * 0.013);
        const seedOffset = rand();
        const drawTree = (tx) => {
          const treeRand = createRng(Math.floor((p + 1) * 97 + i * 1331 + seedOffset * 9999));
          fir(ctx, tx, py + 3, fh, color, treeRand);
        };
        drawTree(x);
        if (x < 24) drawTree(x + w);
        else if (x > w - 24) drawTree(x - w);
      }
    }
  });

  // Shimmering lake water below the ridgeline horizon
  ctx.fillStyle = wash(ctx, horizon, h, ['#9cd6c8', '#4baeb2', '#237f91', '#11435c']);
  ctx.fillRect(0, horizon, w, h - horizon);
  const glintCount = Math.round(1150 * Math.max(1, w / Math.max(1, h * 1.4)));
  for (let i = 0; i < glintCount; i++) {
    const t = rand() ** 2;
    const x = rand() * w;
    const dxSun = Math.min(Math.abs(x - sx), w - Math.abs(x - sx));
    const glint = dxSun < (0.035 + t * 0.22) * rand() * w;
    const rx = s * (0.002 + rand() * 0.048);
    const ry = 0.4 + t * rand() * 1.6;
    const py = horizon + t * (h - horizon);
    const col = glint ? '#fff4be88' : i % 2 ? '#f0ffe929' : '#0a5a701c';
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
      const color = ['#206c70', '#114f58', '#0c3946'][i];
      for (let x = 0; x < w * 0.43; x += 2 + i * 2) {
        const y = h * (0.79 + i * 0.06 + (x / w) * 0.73 + Math.sin((x / w) * 31 + i + side) * 0.02);
        const height = s * (0.025 + rand() * 0.102) * (1 - x / w);
        ctx.fillStyle = color;
        ctx.fillRect(w * side + sign * x - 5, y, 10, h);
        fir(ctx, w * side + sign * x, y + 6, height, color, rand);
      }
    }
    for (const [x, y, height] of [
      [0.035, 0.93, 0.33],
      [0.084, 1, 0.29],
      [0.14, 1.04, 0.22],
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
