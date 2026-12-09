export const TILE_W = 64;
export const TILE_H = 32;
export const FLOOR_PX = 10;

export function makeProjector(ox, oy, zoom) {
  const hw = (TILE_W / 2) * zoom;
  const hh = (TILE_H / 2) * zoom;
  const fl = FLOOR_PX * zoom;
  return function project(u, v, z = 0) {
    return [ox + (u - v) * hw, oy + (u + v) * hh - z * fl];
  };
}

export function screenToTile(sx, sy, ox, oy, zoom) {
  const hw = (TILE_W / 2) * zoom;
  const hh = (TILE_H / 2) * zoom;
  const dx = (sx - ox) / hw;
  const dy = (sy - oy) / hh;
  const u = (dx + dy) / 2;
  const v = (dy - dx) / 2;
  return { u, v };
}

const shadeCache = new Map();

function parseColor(hex) {
  if (hex.startsWith('rgb')) {
    const parts = hex.replace(/[^\d.,]/g, '').split(',').map(Number);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  }
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shade(hex, factor) {
  const key = `${hex}_${factor.toFixed(2)}`;
  const cached = shadeCache.get(key);
  if (cached) return cached;
  const [r, g, b] = parseColor(hex);
  const out =
    factor >= 1
      ? [
          Math.round(r + (255 - r) * Math.min(1, factor - 1)),
          Math.round(g + (255 - g) * Math.min(1, factor - 1)),
          Math.round(b + (255 - b) * Math.min(1, factor - 1)),
        ]
      : [Math.round(r * factor), Math.round(g * factor), Math.round(b * factor)];
  const str = `rgb(${out[0]},${out[1]},${out[2]})`;
  shadeCache.set(key, str);
  return str;
}

export function mixColor(hexA, hexB, t) {
  const a = parseColor(hexA);
  const b = parseColor(hexB);
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
}

export function poly(ctx, P, pts, fill, stroke, lw = 0.8) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = P(pts[i][0], pts[i][1], pts[i][2] || 0);
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function line3(ctx, P, a, b, col, lw = 1) {
  const p = P(a[0], a[1], a[2] || 0);
  const q = P(b[0], b[1], b[2] || 0);
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  ctx.lineTo(q[0], q[1]);
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function quad(ctx, P, u0, v0, u1, v1, fill, z = 0, stroke = null) {
  poly(ctx, P, [[u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z]], fill, stroke, 0.7);
}

export function box(ctx, P, u0, v0, u1, v1, z0, z1, col, opts = {}) {
  const edge = opts.edge === undefined ? 'rgba(28,24,20,0.28)' : opts.edge;
  const lw = opts.lw || 0.75;
  // South-west face (lit)
  poly(
    ctx,
    P,
    [[u0, v1, z0], [u1, v1, z0], [u1, v1, z1], [u0, v1, z1]],
    opts.south || shade(col, 0.96),
    edge,
    lw
  );
  // South-east face (shaded)
  poly(
    ctx,
    P,
    [[u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1]],
    opts.east || shade(col, 0.73),
    edge,
    lw
  );
  // Top face
  if (!opts.noTop) {
    poly(
      ctx,
      P,
      [[u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]],
      opts.top || shade(col, 1.12),
      edge,
      lw
    );
  }
}

export function gable(ctx, P, u0, v0, u1, v1, z, rise, roofCol, wallCol, axis = 'u') {
  const edge = 'rgba(28,22,18,0.32)';
  if (axis === 'v') {
    const um = (u0 + u1) / 2;
    // Left/back slope
    poly(ctx, P, [[u0, v0, z], [um, v0, z + rise], [um, v1, z + rise], [u0, v1, z]], shade(roofCol, 1.08), edge);
    // Front/right slope
    poly(ctx, P, [[um, v0, z + rise], [u1, v0, z], [u1, v1, z], [um, v1, z + rise]], shade(roofCol, 0.78), edge);
    // Front triangle wall
    poly(ctx, P, [[u0, v1, z], [u1, v1, z], [um, v1, z + rise]], shade(wallCol, 0.94), edge);
  } else {
    const vm = (v0 + v1) / 2;
    // Back slope
    poly(ctx, P, [[u0, v0, z], [u1, v0, z], [u1, vm, z + rise], [u0, vm, z + rise]], shade(roofCol, 0.85), edge);
    // Front lit slope
    poly(ctx, P, [[u0, vm, z + rise], [u1, vm, z + rise], [u1, v1, z], [u0, v1, z]], shade(roofCol, 1.08), edge);
    // East gable triangle
    poly(ctx, P, [[u1, v0, z], [u1, v1, z], [u1, vm, z + rise]], shade(wallCol, 0.72), edge);
  }
}

export function drawSolarPanel(ctx, P, u0, v0, u1, v1, z) {
  quad(ctx, P, u0, v0, u1, v1, '#1e3a6d', z + 0.04, '#8db9ea');
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  line3(ctx, P, [um, v0, z + 0.05], [um, v1, z + 0.05], 'rgba(175,215,255,0.55)', 0.7);
  line3(ctx, P, [u0, vm, z + 0.05], [u1, vm, z + 0.05], 'rgba(175,215,255,0.55)', 0.7);
}

export function drawSlopedSolarPanel(ctx, P, u0, v0, u1, v1, z, rise, axis = 'u') {
  if (axis === 'v') {
    const um = (u0 + u1) / 2;
    const ua = um + (u1 - um) * 0.16;
    const ub = u1 - (u1 - um) * 0.14;
    const va = v0 + (v1 - v0) * 0.16;
    const vb = v1 - (v1 - v0) * 0.16;
    const za = z + rise * 0.84;
    const zb = z + rise * 0.14;
    poly(ctx, P, [[ua, va, za], [ub, va, zb], [ub, vb, zb], [ua, vb, za]], '#1e3c72', '#8db9ea', 0.65);
    const vm = (va + vb) / 2;
    line3(ctx, P, [ua, vm, za + 0.02], [ub, vm, zb + 0.02], 'rgba(175,215,255,0.55)', 0.6);
  } else {
    const vm = (v0 + v1) / 2;
    const va = vm + (v1 - vm) * 0.16;
    const vb = v1 - (v1 - vm) * 0.14;
    const ua = u0 + (u1 - u0) * 0.16;
    const ub = u1 - (u1 - u0) * 0.16;
    const za = z + rise * 0.84;
    const zb = z + rise * 0.14;
    poly(ctx, P, [[ua, va, za], [ub, va, za], [ub, vb, zb], [ua, vb, zb]], '#1e3c72', '#8db9ea', 0.65);
    const um = (ua + ub) / 2;
    line3(ctx, P, [um, va, za + 0.02], [um, vb, zb + 0.02], 'rgba(175,215,255,0.55)', 0.6);
  }
}

export function groundShadow(ctx, P, u0, v0, u1, v1, z, height) {
  const s = Math.min(0.45, height * 0.11);
  poly(
    ctx,
    P,
    [[u1, v0, z + 0.015], [u1 + s, v0 + s * 0.6, z + 0.015], [u1 + s, v1 + s * 0.6, z + 0.015], [u0 + s * 0.6, v1 + s * 0.5, z + 0.015], [u0, v1, z + 0.015], [u1, v1, z + 0.015]],
    'rgba(22, 30, 26, 0.17)'
  );
}

export function drawTree(ctx, P, u, v, z, scale = 1, season = 'spring', pine = false, seed = 0.5) {
  const trunkH = 0.45 * scale;
  const base = P(u, v, z);
  const top = P(u, v, z + trunkH);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(20,28,20,0.18)';
  ctx.beginPath();
  ctx.ellipse(base[0] + 3 * scale, base[1] + 1 * scale, 5.5 * scale, 2.7 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.strokeStyle = '#634733';
  ctx.lineWidth = Math.max(1.2, 2.2 * scale);
  ctx.beginPath();
  ctx.moveTo(base[0], base[1]);
  ctx.lineTo(top[0], top[1]);
  ctx.stroke();

  let leafCol = '#4d8f46';
  if (pine) {
    leafCol = season === 'winter' ? '#3d6356' : '#356a45';
  } else if (season === 'autumn') {
    leafCol = seed > 0.65 ? '#c96b2c' : seed > 0.35 ? '#d99a32' : '#9c522b';
  } else if (season === 'winter') {
    leafCol = '#899ca6';
  } else if (season === 'summer') {
    leafCol = seed > 0.5 ? '#3d8440' : '#539947';
  } else {
    leafCol = seed > 0.75 ? '#84b85e' : '#539c4c';
  }

  if (pine) {
    const r = 6.5 * scale;
    const h = 15 * scale;
    ctx.fillStyle = leafCol;
    ctx.beginPath();
    ctx.moveTo(top[0], top[1] - h);
    ctx.lineTo(top[0] - r, top[1] + 1);
    ctx.lineTo(top[0] + r, top[1] + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade(leafCol, 0.78);
    ctx.beginPath();
    ctx.moveTo(top[0], top[1] - h);
    ctx.lineTo(top[0] + r, top[1] + 1);
    ctx.lineTo(top[0], top[1] + 2);
    ctx.closePath();
    ctx.fill();
    if (season === 'winter') {
      ctx.fillStyle = 'rgba(242,248,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(top[0], top[1] - h);
      ctx.lineTo(top[0] - r * 0.45, top[1] - h * 0.55);
      ctx.lineTo(top[0] + r * 0.45, top[1] - h * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const r = 6.2 * scale;
    ctx.fillStyle = shade(leafCol, 0.8);
    ctx.beginPath();
    ctx.arc(top[0] + 1.5 * scale, top[1] - r * 0.65, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = leafCol;
    ctx.beginPath();
    ctx.arc(top[0] - 1 * scale, top[1] - r * 0.9, r * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(leafCol, 1.15);
    ctx.beginPath();
    ctx.arc(top[0] - 2.2 * scale, top[1] - r * 1.15, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawWindowGrid(ctx, P, u0, v0, u1, v1, z0, z1, opts = {}) {
  const floors = opts.floors || Math.max(1, Math.round((z1 - z0) * 1.1));
  const fh = (z1 - z0) / floors;
  const colsU = opts.colsU || 2;
  const colsV = opts.colsV || 2;
  const litChance = opts.litChance ?? 0.35;
  const boarded = Boolean(opts.boarded);
  const dusk = opts.dusk || 0;
  const seed = opts.seed || 0.3;

  const glassDark = dusk > 0.35 ? '#263547' : '#58748a';
  const glassLit = dusk > 0.25 ? '#ffd470' : '#dcecf5';

  for (let f = 0; f < floors; f++) {
    if (opts.skipGround && f === 0) continue;
    const za = z0 + f * fh + fh * 0.24;
    const zb = za + fh * 0.48;

    // South-west face
    const wu = (u1 - u0) / colsU;
    for (let i = 0; i < colsU; i++) {
      const ua = u0 + i * wu + wu * 0.2;
      const ub = ua + wu * 0.6;
      const r = ((Math.sin((i + 1) * 19.3 + (f + 1) * 7.1 + seed * 91) + 1) / 2);
      const col = boarded ? '#6e5842' : r < litChance ? glassLit : glassDark;
      poly(ctx, P, [[ua, v1 + 0.006, za], [ub, v1 + 0.006, za], [ub, v1 + 0.006, zb], [ua, v1 + 0.006, zb]], col);
      if (boarded) {
        line3(ctx, P, [ua, v1 + 0.01, za], [ub, v1 + 0.01, zb], '#3b2b1d', 1.1);
        line3(ctx, P, [ub, v1 + 0.01, za], [ua, v1 + 0.01, zb], '#3b2b1d', 1.1);
      }
    }

    // South-east face
    const wv = (v1 - v0) / colsV;
    for (let i = 0; i < colsV; i++) {
      const va = v0 + i * wv + wv * 0.2;
      const vb = va + wv * 0.6;
      const r = ((Math.sin((i + 11) * 13.7 + (f + 3) * 11.3 + seed * 73) + 1) / 2);
      const col = boarded ? '#594635' : r < litChance ? shade(glassLit, 0.85) : shade(glassDark, 0.78);
      poly(ctx, P, [[u1 + 0.006, va, za], [u1 + 0.006, vb, za], [u1 + 0.006, vb, zb], [u1 + 0.006, va, zb]], col);
    }
  }
}
