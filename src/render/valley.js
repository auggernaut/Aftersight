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

function cloud(ctx, x, y, w, rand) {
  const clouds = Array.from({ length: 24 }, (_, i) => {
    const t = i / 24;
    return [x + w * t, y - w * 0.06 * Math.sin(t * Math.PI), w * (0.025 + rand() * 0.105 * Math.sin(t * Math.PI))];
  });
  for (const [off, col] of [
    [0, '#fffce5'],
    [0.025, '#fff0ce'],
    [0.066, '#fdd6b4'],
  ]) {
    for (const [cx, cy, r] of clouds) oval(ctx, cx, cy + w * off, r * 1.35, r, col);
  }
  for (let i = 0; i < 18; i++) {
    oval(ctx, x + w * rand(), y + w * (0.03 + rand() * 0.12), w * rand() * 0.29, w * 0.012, '#ffe1c0');
  }
}

export const VALLEY_HORIZON_RATIO = 0.475;

export function paintValley(ctx, w, h, { topPad = 0 } = {}) {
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

  const sx = w * 0.215;
  const sy = h * 0.265;
  const light = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 0.42);
  light.addColorStop(0, '#fffeda');
  light.addColorStop(0.29, '#ffe3a0ab');
  light.addColorStop(1, '#ffdeb300');
  ctx.fillStyle = light;
  ctx.fillRect(0, -topPad, w, horizon + topPad);
  oval(ctx, sx, sy, s * 0.058, s * 0.058, '#fffde1');

  cloud(ctx, -w * 0.07, h * 0.18, s * 0.35, rand);
  cloud(ctx, w - s * 0.27, h * 0.185, s * 0.4, rand);
  cloud(ctx, w * 0.64, h * 0.27, s * 0.25, rand);
  for (let i = 0; i < 26; i++) {
    const x = w * rand();
    if (Math.abs(x / w - 0.5) > 0.21) {
      oval(ctx, x, h * (0.11 + 0.2 * rand()), s * rand() * 0.11, s * 0.002, '#fff9daaa');
    }
  }

  // Broken ridgelines and progressively darker cedar forests.
  const ridges = [
    ['#988fa3', '#ffc9a0', 0.2, 0.16],
    ['#6c8898', '#f4bb9b', 0.255, 0.13],
    ['#447783', '#adbfb1', 0.3, 0.106],
    ['#26646b', '#81aea1', 0.37, 0.074],
    ['#155158', '#327974', 0.42, 0.07],
  ];
  ridges.forEach(([top, base, y, depth], i) => {
    const points = [];
    let jitter = 0;
    for (let x = -5; x < w + 6; x += 2) {
      const t = x / w;
      jitter = jitter * 0.91 + (rand() - 0.5) * 0.004;
      const slope = Math.sin(t * Math.PI) * depth;
      const rock = Math.sin(22 * t + 4 * i) * 0.019 + Math.cos(57 * t + i) * 0.007 + Math.sin(113 * t + i) * 0.003;
      points.push([x, h * (y + slope + jitter + rock)]);
    }
    const color = wash(ctx, h * y, horizon, [top, base]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (const [x, py] of points) ctx.lineTo(x, py);
    ctx.lineTo(w, horizon);
    ctx.fill();
    if (i > 1) {
      for (const [x, py] of points) fir(ctx, x, py + 3, s * (0.004 + rand() * (i - 1) * 0.013), color, rand);
    }
  });

  // Shimmering lake water below the ridgeline horizon
  ctx.fillStyle = wash(ctx, horizon, h, ['#9cd6c8', '#4baeb2', '#237f91', '#11435c']);
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 1150; i++) {
    const t = rand() ** 2;
    const x = rand() * w;
    const glint = Math.abs(x - sx) < (0.035 + t * 0.22) * rand() * w;
    oval(
      ctx,
      x,
      horizon + t * (h - horizon),
      s * (0.002 + rand() * 0.048),
      0.4 + t * rand() * 1.6,
      glint ? '#fff4be88' : i % 2 ? '#f0ffe929' : '#0a5a701c',
    );
  }

  // Foreground framing at the lakeshore, kept clear of the floating town island.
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

export function drawBirds(ctx, w, h, time, { yOffset = 0, alpha = 1 } = {}) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#244d58';
  ctx.lineWidth = Math.min(2, w / 500);
  ctx.lineCap = 'round';
  for (const [dx, dy, size] of [
    [0, 0, 1],
    [-32, -12, 0.68],
    [30, 15, 0.8],
    [-54, 9, 0.5],
    [58, 7, 0.45],
  ]) {
    const s = Math.min(w, h) / 850;
    const x = w * 0.788 + s * (dx + 27 * Math.sin(time * 0.13));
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
