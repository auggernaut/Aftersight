import { Z_SCALE } from './shared3d.js';
import { placeShopModel } from './models.js';
import { SHOP_ART, CANVAS_COLORS, stripeArea, PENDANTS } from './shopArt.js';

const STONE = '#f1d3a7';
const BRONZE = '#473632';
const IRON = '#2a3837';
const DIRECTIONS = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };

// A storefront uses a left-to-right horizontal axis as seen from its street.
// Positive depth always projects out from the wall toward the viewer.
function frontage(b, face, u0, v0, u1, v1, z) {
  const [du, dv] = DIRECTIONS[face];
  const width = du ? v1 - v0 : u1 - u0;
  const u = du > 0 || dv < 0 ? u1 : u0;
  const v = dv > 0 || du > 0 ? v1 : v0;
  const plane = du ? u : v;
  const sign = du + dv;
  const point = (x, d, h) => [u + dv * x + du * d, v - du * x + dv * d, z + h];
  const raw = (x, d, h) => {
    const [a, c, height] = point(x, d, h);
    return [a, height * Z_SCALE, c];
  };
  const along = (x) => point(x, 0, 0)[du ? 1 : 0];
  function range(x0, x1, d) {
    const a = along(x0);
    const c = along(x1);
    return [face, plane + sign * d, Math.min(a, c), Math.max(a, c)];
  }
  function box(x0, x1, d0, d1, low, high, color, target = b) {
    const [a, c] = point(x0, d0, 0);
    const [e, f] = point(x1, d1, 0);
    target.addBox(Math.min(a, e), Math.min(c, f), Math.max(a, e), Math.max(c, f),
      z + low, z + high, color, { withBottom: low > 0.04 });
  }
  return { width, face, box, point, raw, z, range };
}

function canopy(b, f, variant, reach) {
  const { width, raw } = f;
  const color = CANVAS_COLORS[variant];
  const x0 = 0.019;
  const x1 = width - x0;
  const rows = [];
  const divisions = 7;
  const rootL = raw(x0, 0.005, 0.85);
  const rootR = raw(x1, 0.005, 0.85);
  for (let i = 0; i <= divisions; i++) {
    const angle = i / divisions * Math.PI / 2;
    const d = 0.005 + (reach - 0.005) * Math.sin(angle);
    const h = 0.85 + 0.21 * Math.cos(angle);
    const left = raw(x0, d, h);
    const right = raw(x1, d, h);
    if (i) {
      const [prevL, prevR] = rows[i - 1];
      b.addTriRaw(rootL, left, prevL, color);
      b.addTriRaw(rootR, prevR, right, color);
      b.addQuadRaw(prevL, prevR, right, left, color, 0.68);
      if (!b.facades) b.addQuadRaw(left, right, prevR, prevL, color);
    }
    rows.push([left, right, i / divisions * 0.75]);
  }
  rows.push([raw(x0, reach, 0.788), raw(x1, reach, 0.788), 1]);
  b.facades?.walls.canopy(rows, '#ffffff', stripeArea(variant));
}

// The same cutouts are used in the window boxes and under the porches.
export function addBlooms(art, u, v, z, width, height) {
  if (!art) return;
  const y0 = z * Z_SCALE;
  const y1 = y0 + height * Z_SCALE;
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const x = width * 0.5 * Math.cos(a);
    const d = width * 0.5 * Math.sin(a);
    const cx = u - d * 0.22;
    const cv = v + x * 0.22;
    art.walls.panel([[cx - x, y0, cv - d], [cx + x, y0, cv + d], [cx + x, y1, cv + d], [cx - x, y1, cv - d]], '#fff', SHOP_ART.flowers);
  }
}

function planter(b, flatB, f, x, d, inset = false) {
  if (!inset && placeShopModel(b, f, 'planter', x, d, 0.019, x > 0 ? 2.7 : 0)) return;
  const [u, v, z] = f.point(x, d, 0.015);
  const color = inset ? '#99624a' : '#567167';
  const r = inset ? 0.034 : 0.057;
  const h = inset ? 0.143 : 0.204;
  // Belly and lip catch separate highlights in the stoneware glaze.
  flatB.addCylinder(u, v, r * 0.71, r, z, z + h * 0.53, color, 12);
  flatB.addCylinder(u, v, r, r * 0.91, z + h * 0.53, z + h - 0.017, color, 12);
  flatB.addCylinder(u, v, r * 0.98, r * 0.98, z + h - 0.026, z + h, '#d4a265', 12);
  addBlooms(b.facades, u, v, z + h - 0.05, r * 2.85, inset ? 0.251 : 0.297);
  if (!inset) {
    // Break up the silhouette with individual stems of flowers in front
    // of the dense leaves, at different heights and depths.
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const cx = u + r * Math.cos(a);
      const cy = v + r * Math.sin(a);
      const top = z + h + 0.114 + Math.sin(i * 4.9) * 0.052;
      flatB.addBeam([u, v, z + h], [cx, cy, top], 0.002, '#658744');
      flatB.addCylinder(cx, cy, 0.014, 0.008, top, top + 0.024, i % 2 ? '#ffda8f' : '#ff8067', 6);
    }
  }
}

function chalkboard(art, flatB, f) {
  const x = 0.152;
  for (const edge of [x - 0.054, x + 0.054]) {
    for (const d of [0.067, 0.172]) {
      flatB.addBeam(f.point(edge, d, 0.015), f.point(edge, 0.119, 0.394), 0.007, '#c47c43');
    }
    flatB.addBeam(f.point(edge, 0.093, 0.19), f.point(edge, 0.141, 0.19), 0.002, '#d1a257');
  }
  flatB.addBeam(f.point(x - 0.06, 0.119, 0.391), f.point(x + 0.06, 0.119, 0.391), 0.006, '#df9149');
  art?.paint.panel([
    f.raw(x - 0.055, 0.170, 0.057), f.raw(x + 0.055, 0.170, 0.057),
    f.raw(x + 0.055, 0.123, 0.398), f.raw(x - 0.055, 0.123, 0.398),
  ], '#ffebc8', SHOP_ART.menu);
}

// A bicycle leaned against the rack. Keep its components in the ground
// batch so a player's tap can still reach the shop behind the spokes.
function bicycle(flatB, f, detailed) {
  const point = (x, d, h) => f.point(x * 1.10 - 0.011, d + 0.012, h * 1.10);
  const rack = [[0.269, 0.014], [0.269, 0.286], [0.282, 0.321], [0.477, 0.321], [0.49, 0.286], [0.49, 0.014]];
  for (let j = 1; j < rack.length; j++) {
    flatB.addBeam(point(rack[j - 1][0], 0.084, rack[j - 1][1]), point(rack[j][0], 0.084, rack[j][1]), 0.0054, IRON);
  }
  if (detailed) return;
  const raw = (x, d, h) => f.raw(x * 1.10 - 0.011, d + 0.012, h * 1.10);
  const frame = '#4a9784';
  const metal = '#eee6cd';
  const tube = (a, b, r = 0.0034, color = frame) => flatB.addBeam(point(...a), point(...b), r, color);
  const left = 0.297;
  const right = 0.461;
  const depth = 0.123;
  const centerY = 0.145;

  for (const axle of [left, right]) {
    // Front wheel turned out slightly. Model the tread, rim and spokes as
    // thin strips to avoid a full torus and dozens of cylinders.
    const yaw = axle === left ? 0.39 : 0.04;
    const at = (a, r, offset = 0) => raw(
      axle + Math.cos(yaw) * Math.cos(a) * r + Math.sin(yaw) * offset,
      depth - Math.sin(yaw) * Math.cos(a) * r + Math.cos(yaw) * offset,
      centerY + Math.sin(a) * r / Z_SCALE);
    for (let j = 0; j < 20; j++) {
      const a = j * Math.PI / 10;
      const b = (j + 1) * Math.PI / 10;
      for (const side of [1, -1]) {
        const d = side * 0.003;
        const p = side > 0 ? a : b;
        const q = side > 0 ? b : a;
        flatB.addQuadRaw(at(p, 0.047, d), at(q, 0.047, d), at(q, 0.041, d), at(p, 0.041, d), '#282e38');
        flatB.addQuadRaw(at(p, 0.041, d), at(q, 0.041, d), at(q, 0.039, d), at(p, 0.039, d), metal);
        if (j < 10) {
          flatB.addQuadRaw(at(p, 0.04), at(p + side * 0.035, 0.04), at(p, -0.04), at(p + side * 0.035, -0.04), metal);
        }
      }
      flatB.addQuadRaw(at(a, 0.047, -0.003), at(b, 0.047, -0.003), at(b, 0.047, 0.003), at(a, 0.047, 0.003), '#333439');
    }
  }
  const hub = [0.39, depth, 0.137];
  const fork = [left + 0.02, depth, 0.311];
  const seat = [0.414, depth, 0.31];
  const rear = [right, depth, centerY];
  tube([left, depth, centerY], fork);
  tube(fork, hub);
  tube(fork, seat);
  tube(seat, hub);
  tube(seat, rear);
  tube(hub, rear);
  tube(hub, [0.375, depth + 0.012, 0.11], 0.002, metal);
  tube(seat, [0.422, depth, 0.374], 0.003, metal);
  tube([0.4, depth, 0.374], [0.437, depth, 0.374], 0.006, '#854829');
  tube(fork, [0.316, depth, 0.401], 0.003, metal);
  tube([0.302, depth - 0.032, 0.401], [0.33, depth + 0.032, 0.401], 0.0035, IRON);
}

function rooms(b, f, h, lot, dusk, diner) {
  const { width, box, z, range } = f;
  const floors = Math.max(1, Math.round((h - 1.1) / 0.95));
  const floorHeight = (h - 1.33) / floors;
  const span = width * 0.15;
  for (let j = 0; j < floors; j++) {
    const y0 = 1.33 + (j + 0.11) * floorHeight;
    const y1 = y0 + 0.635 * floorHeight;
    for (let i = 0; i < 2; i++) {
      const x = (i ? 0.723 : 0.295) * width;
      const left = x - span;
      const right = x + span;
      const lit = diner && !j ? !i : Math.sin(x * 73 + lot.seed * 37 + j * 3) > (lot.condition === 'vibrant' ? -0.62 : 0.22);
      b.facades?.pane(...range(left, right, 0.008), z + y0, z + y1, lit, dusk, true);
      box(left - 0.028, right + 0.028, 0, 0.032, y0 - 0.061, y0 - 0.012, STONE);
      box(left - 0.021, right + 0.021, 0, 0.019, y1 + 0.006, y1 + 0.053, STONE);
      for (const edge of [left - 0.013, right + 0.013]) {
        box(edge - 0.008, edge + 0.008, 0, 0.017, y0 - 0.012, y1 + 0.006, '#dbb88d');
      }
      if (diner) {
        // Sash rails sit in front of the glass and behind the stone surround.
        box(x - 0.004, x + 0.004, 0.009, 0.015, y0 - 0.01, y1 + 0.01, IRON);
        box(left, right, 0.009, 0.016, y0 + (y1 - y0) * 0.53, y0 + (y1 - y0) * 0.57, IRON);
        box(left - 0.023, right + 0.023, 0.003, 0.025, y0 - 0.083, y0 - 0.061, '#bc8d65');
      }
      if (!j && !i && (diner || lot.condition === 'vibrant')) {
        box(x - 0.055, x + 0.055, 0.012, 0.058, y0 - 0.022, y0 + 0.06, '#955537');
        const [u, v] = f.point(x, 0.048, 0);
        addBlooms(b.facades, u, v, z + y0 + 0.01, 0.125, 0.198);
      }
    }
  }
}

// Spill falls on the masonry around a sign, then across the pavement in
// separate pools. Recessed surfaces occlude the light behind them.
function shopLights(art, f, dusk, diner) {
  const { width, raw, range, z } = f;
  const mid = width * 0.5;
  const pools = art.pools;
  const warm = dusk > 0.2;
  const strong = warm && diner;
  pools.quad(...range(-0.062, width + 0.062, 0.003), z + 0.77, z + 1.66, strong ? '#b7502a' : '#79351a');
  for (const center of [width * 0.22, mid, width * 0.78]) {
    pools.quad(...range(center - 0.25, center + 0.25, 0.005), z - 0.07, z + 0.86, strong ? '#b77940' : '#724421');
    if (warm) {
      const depth = diner ? 0.188 : 0.138;
      pools.panel([
        raw(center - 0.186, depth, 0.02), raw(center + 0.186, depth, 0.02),
        raw(center + 0.186, -0.102, 0.02), raw(center - 0.186, -0.102, 0.02),
      ], diner ? '#bb7731' : '#845328');
    }
  }
  if (!diner) return;
  const corner = f.face === 'east' ? 0 : width;
  pools.quad(...range(corner - 0.168, corner + 0.168, 0.004), z + 0.82, z + 2.05, '#dd653c');
}

function dinerWindow(b, emB, f, dusk) {
  const { width, box, range, z } = f;
  const low = 0.205;
  const a = 0.055;
  const c = width - a;
  const tint = dusk > 0.2 ? '#fff9ef' : '#f1dcc8';
  const paint = b.facades?.paint;
  const top = b.facades?.interior ? 0.868 : 0.944;
  paint?.quad(...range(a, c, 0.008), z + low, z + top, tint, SHOP_ART.kitchen);
  if (!b.facades?.interior) {
    // Pendant lamps have real depth; their brushed-metal shades and
    // bright lower lenses move in front of the shelves as the camera turns.
    for (const x of PENDANTS) {
      const along = a + (c - a) * x / SHOP_ART.kitchen[2];
      const [u, v] = f.point(along, 0.033, 0);
      b.addCylinder(u, v, 0.0018, 0.0018, z + 0.766, z + 0.918, '#58321d', 5);
      b.addCylinder(u, v, 0.031, 0.008, z + 0.698, z + 0.766, '#c7843b', 10);
      emB.addCylinder(u, v, 0.025, 0.031, z + 0.681, z + 0.703, '#ffdc80', 10);
      emB.addCylinder(u, v, 0.005, 0.018, z + 0.663, z + 0.686, '#fff9cd', 8);
      b.facades?.pools.quad(...range(along - 0.085, along + 0.085, 0.067), z + 0.462, z + 0.918, '#e49146');
    }
    // Booth up against the glass, cook and counter set back from it.
    paint?.quad(...range(a + 0.004, a + 0.238, 0.033), z + low, z + 0.606, tint, SHOP_ART.booth);
    paint?.quad(...range(c - 0.165, c - 0.003, 0.031), z + low, z + 0.603, tint, [115, 1856, 253, 192]);
  }
  box(a - 0.024, c + 0.024, 0, 0.061, low - 0.041, low + 0.01, STONE);
  box(a, c, 0.035, 0.05, low, low + 0.025, BRONZE);
  for (const x of [a, a + 0.241, c - 0.17, c]) box(x - 0.006, x + 0.006, 0.022, 0.043, low, 0.939, BRONZE);
  box(a, c, 0.038, 0.05, 0.852, 0.948, BRONZE);
  box(a - 0.013, c + 0.013, 0, 0.055, 0.937, 0.996, BRONZE);
  const mid = width * 0.5;
  if (!placeShopModel(b, f, 'marquee', mid, 0, 1.22)) {
    box(mid - 0.239, mid + 0.239, 0, 0.03, 1.09, 1.351, '#722d26');
    paint?.quad(...range(mid - 0.248, mid + 0.248, 0.033), z + 1.074, z + 1.364, '#fff', SHOP_ART.marquee);
  }
  b.facades?.pools.quad(...range(mid - 0.326, mid + 0.326, 0.034), z + 0.968, z + 1.476, '#6e3714');
}

// Round-ended, two-sided porcelain sign. Its long edge bisects the corner.
function bladeSign(b, u, v, z) {
  const radius = 0.044;
  const y0 = z + 0.991;
  const y1 = z + 1.946;
  const point = (x, d, y) => [u + (x + d) * Math.SQRT1_2, y, v + (d - x) * Math.SQRT1_2];
  const bottom = y0 * Z_SCALE;
  const top = y1 * Z_SCALE;
  for (const side of [1, -1]) {
    const r = radius * side;
    const d = side > 0 ? 0.097 : 0.061;
    b.facades?.paint.panel([point(-r, d, bottom), point(r, d, bottom), point(r, d, top), point(-r, d, top)], '#fff', SHOP_ART.blade);
  }
  const outline = [];
  for (const side of [1, -1]) {
    const y = side === 1 ? top - radius : bottom + radius;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * i / 10;
      outline.push([side * radius * Math.cos(a), y + side * radius * Math.sin(a)]);
    }
  }
  for (let i = 0; i < outline.length; i++) {
    const [x, y] = outline[i];
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    b.addQuadRaw(point(x, 0.062, y), point(nextX, 0.062, nextY), point(nextX, 0.096, nextY), point(x, 0.096, y), '#932e28');
  }
  for (const height of [1.23, 1.75]) {
    b.addBeam([u - 0.016, v - 0.016, z + height], [u + 0.05, v + 0.05, z + height], 0.009, IRON);
  }
}

function entrance(b, f, dusk, label) {
  const { width, box, range, z } = f;
  box(0.048, width - 0.048, 0, 0.014, 0, 0.922, IRON);
  b.facades?.shop(...range(0.059, width - 0.059, 0.016), z, dusk, label);
  const mid = width * 0.5;
  const door = (width - 0.118) * 0.125;
  box(0.05, mid - door - 0.022, 0.016, 0.038, 0.149, 0.186, STONE);
  box(mid + door + 0.022, width - 0.05, 0.016, 0.038, 0.149, 0.186, STONE);
  for (const edge of [0.055, mid - door, mid + door, width - 0.055]) {
    box(edge - 0.007, edge + 0.007, 0.013, 0.03, 0.012, 0.87, BRONZE);
  }
  box(mid - door - 0.016, mid + door + 0.016, 0.012, 0.074, 0.012, 0.049, STONE);
  box(mid + door - 0.025, mid + door - 0.019, 0.017, 0.032, 0.295, 0.424, '#ffc671');
  box(0.047, width - 0.047, 0, 0.032, 1.063, 1.37, BRONZE);
  b.facades?.sign(...range(0.055, width - 0.055, 0.035), z + 1.075, label);
}

export function addStorefronts(b, flatB, emB, town, u, v, lot, bounds, z, h, dusk) {
  const [, , u1, v1] = bounds;
  const fronts = Object.keys(DIRECTIONS).filter(face => {
    const [du, dv] = DIRECTIONS[face];
    return town?.get(u + du, v + dv)?.kind === 'road';
  });
  if (!fronts.length) fronts.push(v < 8 ? 'south' : 'north');
  const label = lot.newsroom ? 'Valley Gazette' : lot.label;
  const diner = /Diner/.test(label);
  const boarded = lot.condition === 'boarded';
  const worn = lot.condition === 'worn';
  const vibrant = lot.condition === 'vibrant';
  const variant = worn ? 4 : diner || lot.owner === 'coop' ? 1 : (lot.awning ?? 0) % 4;
  const grid = { boarded, dusk, seed: lot.seed, colsU: 3, colsV: 2 };
  b.addWindowGrid(...bounds, z + 0.04, z + 0.95, { ...grid, floors: 1, skipFaces: fronts }, emB);
  if (h > 1.8) {
    b.addWindowGrid(...bounds, z + 1.29, z + h - 0.085, {
      ...grid, floors: Math.max(1, Math.round((h - 1.1) / 0.95)),
      litChance: boarded ? 0 : vibrant ? (dusk > 0.2 ? 0.82 : 0.45) : 0.3,
      skipFaces: boarded || !b.facades ? [] : fronts,
    }, emB);
  }
  for (const face of fronts) {
    const f = frontage(b, face, ...bounds, z);
    const { box, width, point } = f;
    if (boarded) {
      box(0.055, width - 0.055, 0, 0.017, 0, 0.88, '#65594a');
      for (const end of [0.08, width - 0.08]) {
        b.addBeam(point(end, 0.023, 0.1), point(width - end, 0.023, 0.8), 0.018, '#3b2c1e');
      }
      continue;
    }
    if (h > 1.8 && b.facades) rooms(b, f, h, lot, dusk, diner);
    if (!diner || !placeShopModel(b, f, 'cornice', width / 2, 0.002, h)) {
      for (const x of [0.066, width / 2, width - 0.066]) {
        box(x - 0.022, x + 0.022, 0, 0.024, h - 0.108, h + 0.006, STONE);
        box(x - 0.026, x + 0.026, 0.012, 0.029, h - 0.041, h, '#d8b184');
      }
    }
    if (!diner || worn || !placeShopModel(b, f, 'awning', width / 2, 0, 0.85)) {
      canopy(b, f, variant, diner ? 0.157 : 0.117);
    }
    if (b.facades) shopLights(b.facades, f, dusk, diner);
    if (diner && face === 'east') {
      dinerWindow(b, emB, f, dusk);
      planter(b, flatB, f, -0.009, 0.092);
      planter(b, flatB, f, width - 0.069, 0.09);
      chalkboard(b.facades, flatB, f);
      bicycle(flatB, f, placeShopModel(b, f, 'bicycle', 0.407, 0.145, 0.019, 0.025));
    } else {
      entrance(b, f, dusk, label);
      if (!worn) planter(b, flatB, f, 0.074, 0.074, true);
      if (vibrant && face === fronts[0] && lot.seed > 0.35) {
        const [x, y] = point(width - 0.123, 0.073, 0);
        flatB.addCylinder(x, y, 0.01, 0.01, z + 0.02, z + 0.53, '#5e4b3c', 5);
        flatB.addCylinder(x, y, 0.048, 0.048, z + 0.19, z + 0.22, '#b67241', 8);
        flatB.addCylinder(x, y, 0.054, 0.01, z + 0.53, z + 0.61, '#e5684b', 8);
      }
    }
  }
  if (diner && !boarded && fronts.includes('east')) bladeSign(b, u1, v1, z);
}
