import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshLambertMaterial,
} from 'three';
import { streetElevation } from './streets3d.js';

export const Z_SCALE = 0.36;

/**
 * Exact walkable surface height (world Y) at grid point (u, v), accounting for
 * tile elevation, bridge deck/sidewalks, raised road curbs, and lot plazas/plinths.
 */
export function sampleWalkSurfaceY(u, v, town) {
  const tu = Math.floor(u);
  const tv = Math.floor(v);
  const tile = town?.get(tu, tv);
  if (!tile) return 0;

  const z = tile.elev || 0;
  const fu = u - tu;
  const fv = v - tv;

  if (tile.kind === 'road' || tile.kind === 'bridge') {
    return streetElevation(tile, fu, fv, town) * Z_SCALE;
  }

  if (tile.kind === 'lot' && tile.lot) {
    const lot = tile.lot;
    if (lot.role === 'civic_square') {
      if (lot.slotIndex === 0 && fu >= 0.08 && fu <= 0.92 && fv >= 0.1 && fv <= 0.9) {
        return (z + 0.14) * Z_SCALE;
      }
      if (lot.slotIndex === 3 && fu >= 0.28 && fu <= 0.72 && fv >= 0.28 && fv <= 0.72) {
        return (z + 0.24) * Z_SCALE;
      }
      if (lot.slotIndex !== 0 && fu >= 0.16 && fu <= 0.84 && fv >= 0.16 && fv <= 0.84) {
        return (z + 0.02) * Z_SCALE;
      }
      return (z + 0.012) * Z_SCALE;
    }
    if (
      lot.role === 'wetland_bank' &&
      lot.archetype === 'science_lab' &&
      (lot.slotIndex === 25 || (typeof lot.label === 'string' && lot.label.includes('Hydro')))
    ) {
      if (fu >= 0.16 && fu <= 0.9 && fv >= 0.14 && fv <= 0.86) {
        return (z + 0.16) * Z_SCALE;
      }
      return (z + 0.02) * Z_SCALE;
    }
    if (lot.level > 0 && lot.condition !== 'empty') {
      return (z + 0.018) * Z_SCALE;
    }
  }

  return z * Z_SCALE;
}

export const CORP_PAL = {
  body: '#2f3647',
  dark: '#1d222e',
  top: '#3e475c',
  stripe: '#9652f0',
  stripeDark: '#7338c4',
  stripeTop: '#b87cff',
  glow: '#d4a6ff',
  accent: '#59637a',
};

export const COOP_PAL = {
  body: '#f4f0e4',
  dark: '#d6ceba',
  top: '#fffdf7',
  stripe: '#25a87e',
  stripeDark: '#1b8261',
  stripeTop: '#32c797',
  glow: '#52e8b5',
  accent: '#eb8634',
};

export const IDLE_MUTED_COLORS = ['#47525e', '#5e5347', '#3f4f5c', '#695b4e', '#485950'];
export const GATHER_WARM_COLORS = ['#e05a42', '#e8a832', '#25a87e', '#3c84bd', '#d9763e', '#9b6bc7'];

export const SEASON_GRASS = {
  spring: { lush: '#9dc95d', dry: '#bf9e63' },
  summer: { lush: '#80ba54', dry: '#b09758' },
  autumn: { lush: '#d1b354', dry: '#aa834e' },
  winter: { lush: '#e1eff3', dry: '#babbad' },
};

const _tmpColor = new Color();
const _tmpColorA = new Color();
const _tmpColorB = new Color();

function parseRgb(hex) {
  if (!hex || typeof hex !== 'string') return [180, 180, 180];
  if (hex.startsWith('rgb')) {
    const parts = hex.replace(/[^\d.,]/g, '').split(',').map(Number);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  }
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const n = parseInt(clean.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixColorHex(hexA, hexB, t) {
  const a = parseRgb(hexA);
  const b = parseRgb(hexB);
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export function shadeHex(hex, factor) {
  const [r, g, b] = parseRgb(hex);
  let nr;
  let ng;
  let nb;
  if (factor >= 1) {
    const k = Math.min(1, factor - 1);
    nr = Math.round(r + (255 - r) * k);
    ng = Math.round(g + (255 - g) * k);
    nb = Math.round(b + (255 - b) * k);
  } else {
    nr = Math.round(r * factor);
    ng = Math.round(g * factor);
    nb = Math.round(b * factor);
  }
  return `#${((1 << 24) | (nr << 16) | (ng << 8) | nb).toString(16).slice(1)}`;
}

export const SHARED_LAMBERT_VC = new MeshLambertMaterial({
  vertexColors: true,
});

export const SHARED_LAMBERT_VC_DOUBLE = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
});

export const SHARED_EMISSIVE_VC = new MeshBasicMaterial({
  vertexColors: true,
});

export const SHARED_GLASS_VC = new MeshLambertMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.78,
});

const materialCache = new Map();

export function getSolidMaterial(hex, { basic = false, doubleSide = false, transparent = false, opacity = 1 } = {}) {
  const key = `${hex}_${basic ? 'b' : 'l'}_${doubleSide ? 'd' : 's'}_${transparent ? opacity.toFixed(2) : 'o'}`;
  let mat = materialCache.get(key);
  if (!mat) {
    const opts = {
      color: new Color(hex),
      side: doubleSide ? DoubleSide : undefined,
      transparent: transparent || undefined,
      opacity: transparent ? opacity : undefined,
    };
    mat = basic ? new MeshBasicMaterial(opts) : new MeshLambertMaterial(opts);
    materialCache.set(key, mat);
  }
  return mat;
}

export function toLinearRGB(hex, shadeFactor = 1) {
  _tmpColor.set(shadeFactor === 1 ? hex : shadeHex(hex, shadeFactor));
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

export function lerpLinearColor(hexA, hexB, t, out) {
  _tmpColorA.set(hexA);
  _tmpColorB.set(hexB);
  out.copy(_tmpColorA).lerp(_tmpColorB, Math.max(0, Math.min(1, t)));
  return out;
}

/**
 * Lightweight flat-shaded vertex-colored BufferGeometry builder.
 * Produces clean, crisp low-poly architectural meshes in a single draw call.
 */
export class MeshBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.col = [];
  }

  get isEmpty() {
    return this.pos.length === 0;
  }

  _pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 1;
      nz = 0;
    }
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(r, g, b, r, g, b, r, g, b);
  }

  addTriRaw(p0, p1, p2, hex, shadeFactor = 1) {
    const [r, g, b] = toLinearRGB(hex, shadeFactor);
    this._pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], r, g, b);
  }

  addQuadRaw(p0, p1, p2, p3, hex, shadeFactor = 1) {
    const [r, g, b] = toLinearRGB(hex, shadeFactor);
    this._pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], r, g, b);
    this._pushTri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], r, g, b);
  }

  /** Horizontal ground quad in grid coords (u0..u1, v0..v1, z) */
  addGroundQuad(u0, v0, u1, v1, z, hex, shadeFactor = 1) {
    const y = z * Z_SCALE;
    this.addQuadRaw([u0, y, v0], [u0, y, v1], [u1, y, v1], [u1, y, v0], hex, shadeFactor);
  }

  /**
   * Axis-aligned 3D architectural box in grid coords:
   * X = u0..u1, Z = v0..v1, Y = z0*Z_SCALE .. z1*Z_SCALE
   */
  addBox(u0, v0, u1, v1, z0, z1, hex, opts = {}) {
    const y0 = opts.rawY ? z0 : z0 * Z_SCALE;
    const y1 = opts.rawY ? z1 : z1 * Z_SCALE;
    const southCol = opts.south || shadeHex(hex, 1.0);
    const northCol = opts.north || shadeHex(hex, 0.92);
    const eastCol = opts.east || shadeHex(hex, 0.94);
    const westCol = opts.west || shadeHex(hex, 0.98);
    const topCol = opts.top || shadeHex(hex, 1.05);

    // +Z face (south, facing camera front-left)
    this.addQuadRaw([u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1], southCol);
    // -Z face (north)
    this.addQuadRaw([u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0], northCol);
    // +X face (east, facing camera front-right)
    this.addQuadRaw([u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1], eastCol);
    // -X face (west)
    this.addQuadRaw([u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0], westCol);
    // +Y face (top)
    if (!opts.noTop) {
      this.addQuadRaw([u0, y1, v0], [u0, y1, v1], [u1, y1, v1], [u1, y1, v0], topCol);
    }
    // -Y face (bottom, optional)
    if (opts.withBottom) {
      this.addQuadRaw([u0, y0, v1], [u0, y0, v0], [u1, y0, v0], [u1, y0, v1], shadeHex(hex, 0.7));
    }
  }

  /** True 3D gabled roof with both slopes and both end triangles */
  addGable(u0, v0, u1, v1, z, rise, roofHex, wallHex, axis = 'u') {
    const y0 = z * Z_SCALE;
    const y1 = (z + rise) * Z_SCALE;
    const slopeLit = shadeHex(roofHex, 1.05);
    const slopeShade = shadeHex(roofHex, 0.92);

    if (axis === 'v') {
      const um = (u0 + u1) * 0.5;
      // West slope (-X)
      this.addQuadRaw([u0, y0, v0], [u0, y0, v1], [um, y1, v1], [um, y1, v0], slopeLit);
      // East slope (+X)
      this.addQuadRaw([u1, y0, v1], [u1, y0, v0], [um, y1, v0], [um, y1, v1], slopeShade);
      // South gable triangle (+Z)
      this.addTriRaw([u0, y0, v1], [u1, y0, v1], [um, y1, v1], wallHex);
      // North gable triangle (-Z)
      this.addTriRaw([u1, y0, v0], [u0, y0, v0], [um, y1, v0], shadeHex(wallHex, 0.92));
      // Underside eaves closure
      this.addQuadRaw([u0, y0, v1], [u0, y0, v0], [u1, y0, v0], [u1, y0, v1], shadeHex(roofHex, 0.72));
    } else {
      const vm = (v0 + v1) * 0.5;
      // South slope (+Z)
      this.addQuadRaw([u0, y0, v1], [u1, y0, v1], [u1, y1, vm], [u0, y1, vm], slopeLit);
      // North slope (-Z)
      this.addQuadRaw([u1, y0, v0], [u0, y0, v0], [u0, y1, vm], [u1, y1, vm], slopeShade);
      // East gable triangle (+X)
      this.addTriRaw([u1, y0, v1], [u1, y0, v0], [u1, y1, vm], shadeHex(wallHex, 0.94));
      // West gable triangle (-X)
      this.addTriRaw([u0, y0, v0], [u0, y0, v1], [u0, y1, vm], shadeHex(wallHex, 0.98));
      // Underside eaves closure
      this.addQuadRaw([u0, y0, v1], [u0, y0, v0], [u1, y0, v0], [u1, y0, v1], shadeHex(roofHex, 0.72));
    }
  }

  /** 4-sided pyramid spire */
  addPyramid(u0, v0, u1, v1, z0, z1, hex, litHex = null) {
    const y0 = z0 * Z_SCALE;
    const y1 = z1 * Z_SCALE;
    const um = (u0 + u1) * 0.5;
    const vm = (v0 + v1) * 0.5;
    const tip = [um, y1, vm];
    const c1 = litHex || shadeHex(hex, 1.08);
    const c2 = hex;
    const c3 = shadeHex(hex, 0.9);
    this.addTriRaw([u0, y0, v1], [u1, y0, v1], tip, c1);
    this.addTriRaw([u1, y0, v1], [u1, y0, v0], tip, c2);
    this.addTriRaw([u1, y0, v0], [u0, y0, v0], tip, c3);
    this.addTriRaw([u0, y0, v0], [u0, y0, v1], tip, c2);
  }

  /** Low-poly vertical cylinder / frustum / cone */
  addCylinder(cx, cz, rBottom, rTop, z0, z1, hex, segments = 8, rawY = false) {
    const y0 = rawY ? z0 : z0 * Z_SCALE;
    const y1 = rawY ? z1 : z1 * Z_SCALE;
    const step = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i++) {
      const a0 = i * step;
      const a1 = (i + 1) * step;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p00 = [cx + c0 * rBottom, y0, cz + s0 * rBottom];
      const p10 = [cx + c1 * rBottom, y0, cz + s1 * rBottom];
      const p11 = [cx + c1 * rTop, y1, cz + s1 * rTop];
      const p01 = [cx + c0 * rTop, y1, cz + s0 * rTop];
      if (rTop > 1e-4) {
        this.addQuadRaw(p00, p01, p11, p10, hex);
        this.addTriRaw([cx, y1, cz], p11, p01, shadeHex(hex, 1.06));
      } else {
        this.addTriRaw(p00, [cx, y1, cz], p10, hex);
      }
    }
  }

  /** Thin 3D rectangular beam from grid point a=[u,v,z] to b=[u2,v2,z2] */
  addBeam(a, b, radius, hex, rawY = false) {
    const ax = a[0];
    const ay = rawY ? a[2] : a[2] * Z_SCALE;
    const az = a[1];
    const bx = b[0];
    const by = rawY ? b[2] : b[2] * Z_SCALE;
    const bz = b[1];

    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;

    const fx = dx / len;
    const fy = dy / len;
    const fz = dz / len;

    // Pick a perpendicular vector
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (Math.abs(fy) > 0.92) {
      ux = 1;
      uy = 0;
      uz = 0;
    }
    // right = f x u
    let rx = fy * uz - fz * uy;
    let ry = fz * ux - fx * uz;
    let rz = fx * uy - fy * ux;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx = (rx / rLen) * radius;
    ry = (ry / rLen) * radius;
    rz = (rz / rLen) * radius;
    // Use f × r so the faces of this beam wind outwards. The reverse
    // leaves only the back faces visible when a beam meets another mesh.
    let tx = fy * rz - fz * ry;
    let ty = fz * rx - fx * rz;
    let tz = fx * ry - fy * rx;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx = (tx / tLen) * radius;
    ty = (ty / tLen) * radius;
    tz = (tz / tLen) * radius;

    const a0 = [ax - rx - tx, ay - ry - ty, az - rz - tz];
    const a1 = [ax + rx - tx, ay + ry - ty, az + rz - tz];
    const a2 = [ax + rx + tx, ay + ry + ty, az + rz + tz];
    const a3 = [ax - rx + tx, ay - ry + ty, az - rz + tz];
    const b0 = [bx - rx - tx, by - ry - ty, bz - rz - tz];
    const b1 = [bx + rx - tx, by + ry - ty, bz + rz - tz];
    const b2 = [bx + rx + tx, by + ry + ty, bz + rz + tz];
    const b3 = [bx - rx + tx, by - ry + ty, bz - rz + tz];

    this.addQuadRaw(a0, a1, b1, b0, hex);
    this.addQuadRaw(a1, a2, b2, b1, shadeHex(hex, 0.94));
    this.addQuadRaw(a2, a3, b3, b2, shadeHex(hex, 1.05));
    this.addQuadRaw(a3, a0, b0, b3, shadeHex(hex, 0.96));
    this.addQuadRaw(b0, b1, b2, b3, shadeHex(hex, 1.04));
    this.addQuadRaw(a3, a2, a1, a0, shadeHex(hex, 0.85));
  }

  /** Flat rooftop solar array sitting directly ON the roof */
  addSolarPanel(u0, v0, u1, v1, z) {
    // Silver frame base
    this.addBox(u0, v0, u1, v1, z + 0.01, z + 0.07, '#a8c6e0');
    // Deep photovoltaic cell surface with 2x2 cell grid
    const pad = 0.025;
    const um = (u0 + u1) * 0.5;
    const vm = (v0 + v1) * 0.5;
    const gap = 0.012;
    this.addGroundQuad(u0 + pad, v0 + pad, um - gap, vm - gap, z + 0.078, '#1e3c72');
    this.addGroundQuad(um + gap, v0 + pad, u1 - pad, vm - gap, z + 0.078, '#234682');
    this.addGroundQuad(u0 + pad, vm + gap, um - gap, v1 - pad, z + 0.078, '#234682');
    this.addGroundQuad(um + gap, vm + gap, u1 - pad, v1 - pad, z + 0.078, '#1e3c72');
  }

  /** Sloped rooftop solar panel sitting right ON a gabled roof slope */
  addSlopedSolarPanel(u0, v0, u1, v1, z, rise, axis = 'u') {
    const off = 0.065;
    if (axis === 'v') {
      const um = (u0 + u1) * 0.5;
      const ua = um + (u1 - um) * 0.14;
      const ub = u1 - (u1 - um) * 0.14;
      const va = v0 + (v1 - v0) * 0.14;
      const vb = v1 - (v1 - v0) * 0.14;
      const za = (z + rise * 0.86 + off) * Z_SCALE;
      const zb = (z + rise * 0.14 + off) * Z_SCALE;
      const foff = 0.018 * Z_SCALE;
      this.addQuadRaw(
        [ua - 0.01, za - foff, va - 0.01],
        [ub + 0.01, zb - foff, va - 0.01],
        [ub + 0.01, zb - foff, vb + 0.01],
        [ua - 0.01, za - foff, vb + 0.01],
        '#9ec2ea',
      );
      this.addQuadRaw([ua, za, va], [ub, zb, va], [ub, zb, vb], [ua, za, vb], '#1f3f7a');
    } else {
      const vm = (v0 + v1) * 0.5;
      const va = vm + (v1 - vm) * 0.14;
      const vb = v1 - (v1 - vm) * 0.14;
      const ua = u0 + (u1 - u0) * 0.14;
      const ub = u1 - (u1 - u0) * 0.14;
      const za = (z + rise * 0.86 + off) * Z_SCALE;
      const zb = (z + rise * 0.14 + off) * Z_SCALE;
      const foff = 0.018 * Z_SCALE;
      this.addQuadRaw(
        [ua - 0.01, za - foff, va - 0.01],
        [ua - 0.01, zb - foff, vb + 0.01],
        [ub + 0.01, zb - foff, vb + 0.01],
        [ub + 0.01, za - foff, va - 0.01],
        '#9ec2ea',
      );
      this.addQuadRaw([ua, za, va], [ua, zb, vb], [ub, zb, vb], [ub, za, va], '#1f3f7a');
    }
  }

  /**
   * Architectural windows on ALL 4 facades (+Z south, -Z north, +X east, -X west)
   * so street-level views from any road angle show real windows and sills.
   */
  addWindowGrid(u0, v0, u1, v1, z0, z1, opts = {}, litBuilder = null) {
    const floors = opts.floors || Math.max(1, Math.round((z1 - z0) * 1.1));
    const fh = (z1 - z0) / floors;
    const colsU = opts.colsU || 2;
    const colsV = opts.colsV || 2;
    const litChance = opts.litChance ?? 0.35;
    const boarded = Boolean(opts.boarded);
    const dusk = opts.dusk || 0;
    const seed = opts.seed || 0.3;

    const glassDark = dusk > 0.3 ? '#2c4054' : '#587890';
    const glassLit = dusk > 0.2 ? '#ffd470' : '#d6eaf5';
    const frameCol = boarded ? '#4a3827' : '#e6dfd0';
    const eps = 0.008;
    const fEps = 0.004;

    const placeWin = (target, face, a0, a1, zb0, zb1, isLit) => {
      if (opts.skipFaces?.includes(face)) return;
      if (!boarded && target.facades) {
        const plane = face === 'south' ? v1 + eps : face === 'north' ? v0 - eps : face === 'east' ? u1 + eps : u0 - eps;
        target.facades.pane(face, plane, a0, a1, zb0, zb1, isLit, dusk);
        return;
      }
      const y0 = zb0 * Z_SCALE;
      const y1 = zb1 * Z_SCALE;
      const col = boarded ? '#6e5842' : isLit ? glassLit : glassDark;
      const useEmissive = !boarded && isLit && dusk > 0.2 && litBuilder;
      const dst = useEmissive ? litBuilder : target;

      if (face === 'south') {
        target.addQuadRaw([a0 - 0.012, y0 - 0.006, v1 + fEps], [a1 + 0.012, y0 - 0.006, v1 + fEps], [a1 + 0.012, y1 + 0.006, v1 + fEps], [a0 - 0.012, y1 + 0.006, v1 + fEps], frameCol);
        dst.addQuadRaw([a0, y0, v1 + eps], [a1, y0, v1 + eps], [a1, y1, v1 + eps], [a0, y1, v1 + eps], col);
        if (boarded) {
          target.addBeam([a0, v1 + eps + 0.005, zb0], [a1, v1 + eps + 0.005, zb1], 0.009, '#3b2b1d');
          target.addBeam([a1, v1 + eps + 0.005, zb0], [a0, v1 + eps + 0.005, zb1], 0.009, '#3b2b1d');
        }
      } else if (face === 'north') {
        target.addQuadRaw([a1 + 0.012, y0 - 0.006, v0 - fEps], [a0 - 0.012, y0 - 0.006, v0 - fEps], [a0 - 0.012, y1 + 0.006, v0 - fEps], [a1 + 0.012, y1 + 0.006, v0 - fEps], frameCol);
        dst.addQuadRaw([a1, y0, v0 - eps], [a0, y0, v0 - eps], [a0, y1, v0 - eps], [a1, y1, v0 - eps], col);
      } else if (face === 'east') {
        target.addQuadRaw([u1 + fEps, y0 - 0.006, a1 + 0.012], [u1 + fEps, y0 - 0.006, a0 - 0.012], [u1 + fEps, y1 + 0.006, a0 - 0.012], [u1 + fEps, y1 + 0.006, a1 + 0.012], frameCol);
        dst.addQuadRaw([u1 + eps, y0, a1], [u1 + eps, y0, a0], [u1 + eps, y1, a0], [u1 + eps, y1, a1], col);
        if (boarded) {
          target.addBeam([u1 + eps + 0.005, a0, zb0], [u1 + eps + 0.005, a1, zb1], 0.009, '#3b2b1d');
          target.addBeam([u1 + eps + 0.005, a1, zb0], [u1 + eps + 0.005, a0, zb1], 0.009, '#3b2b1d');
        }
      } else {
        target.addQuadRaw([u0 - fEps, y0 - 0.006, a0 - 0.012], [u0 - fEps, y0 - 0.006, a1 + 0.012], [u0 - fEps, y1 + 0.006, a1 + 0.012], [u0 - fEps, y1 + 0.006, a0 - 0.012], frameCol);
        dst.addQuadRaw([u0 - eps, y0, a0], [u0 - eps, y0, a1], [u0 - eps, y1, a1], [u0 - eps, y1, a0], col);
      }
    };

    const wu = (u1 - u0) / colsU;
    const wv = (v1 - v0) / colsV;

    for (let f = 0; f < floors; f++) {
      if (opts.skipGround && f === 0) continue;
      const za = z0 + f * fh + fh * 0.22;
      const zb = za + fh * 0.5;

      for (let i = 0; i < colsU; i++) {
        const ua = u0 + i * wu + wu * 0.2;
        const ub = ua + wu * 0.6;
        const r = (Math.sin((i + 1) * 19.3 + (f + 1) * 7.1 + seed * 91) + 1) * 0.5;
        const middle = f === 0 && i === (colsU - 1) / 2;
        if (!(middle && opts.southDoor)) placeWin(this, 'south', ua, ub, za, zb, r < litChance);
        const rN = (Math.sin((i + 5) * 17.1 + (f + 2) * 9.3 + seed * 67) + 1) * 0.5;
        if (!(middle && opts.northDoor)) placeWin(this, 'north', ua, ub, za, zb, rN < litChance);
      }
      for (let i = 0; i < colsV; i++) {
        const va = v0 + i * wv + wv * 0.2;
        const vb = va + wv * 0.6;
        const rE = (Math.sin((i + 11) * 13.7 + (f + 3) * 11.3 + seed * 73) + 1) * 0.5;
        placeWin(this, 'east', va, vb, za, zb, rE < litChance);
        const rW = (Math.sin((i + 7) * 15.9 + (f + 4) * 6.7 + seed * 83) + 1) * 0.5;
        placeWin(this, 'west', va, vb, za, zb, rW < litChance);
      }
    }
  }

  build() {
    if (this.pos.length === 0) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.norm), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    // Material IDs for the merged street mesh. Leave every other mesh lean.
    if (this.streetRanges) {
      const layers = new Uint8Array(this.pos.length / 3);
      for (const [start, end, layer] of this.streetRanges) layers.fill(layer, start / 3, end / 3);
      geo.setAttribute('streetLayer', new BufferAttribute(layers, 1));
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}
