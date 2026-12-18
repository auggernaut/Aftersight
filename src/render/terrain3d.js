import {
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
} from 'three';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { hash2 } from '../sim/rng.js';
import {
  MeshBuilder,
  SEASON_GRASS,
  SHARED_EMISSIVE_VC,
  SHARED_LAMBERT_VC,
  Z_SCALE,
  mixColorHex,
  shadeHex,
} from './shared3d.js';

export const SLAB_BOTTOM_Z = -4.35;
export const SLAB_BOTTOM_INSET = 0.38;

const _mat4 = new Matrix4();
const _col = new Color();

function createPineCrownGeo() {
  const b = new MeshBuilder();
  // 3 stacked stylized 5-sided pine cones (15 tris total per tree — super crisp & lean!)
  b.addCylinder(0, 0, 0.22, 0.0, 0.18, 0.54, '#d4e2d8', 5, true);
  b.addCylinder(0, 0, 0.18, 0.0, 0.36, 0.70, '#e8f2ec', 5, true);
  b.addCylinder(0, 0, 0.13, 0.0, 0.54, 0.85, '#ffffff', 5, true);
  return b.build();
}

function createLeafCrownGeo() {
  const b = new MeshBuilder();
  // Painterly clustered canopy built from 2 crisp low-poly puffs
  const baseOct = new IcosahedronGeometry(1, 0);
  const posAttr = baseOct.attributes.position;
  const puffs = [
    [0.0, 0.43, 0.0, 0.23, '#ffffff'],
    [-0.1, 0.35, 0.07, 0.15, '#e2ece0'],
  ];
  for (const [ox, oy, oz, rad, col] of puffs) {
    for (let i = 0; i < posAttr.count; i += 3) {
      const p0 = [posAttr.getX(i) * rad + ox, posAttr.getY(i) * rad + oy, posAttr.getZ(i) * rad + oz];
      const p1 = [posAttr.getX(i + 1) * rad + ox, posAttr.getY(i + 1) * rad + oy, posAttr.getZ(i + 1) * rad + oz];
      const p2 = [posAttr.getX(i + 2) * rad + ox, posAttr.getY(i + 2) * rad + oy, posAttr.getZ(i + 2) * rad + oz];
      b.addTriRaw(p0, p1, p2, col);
    }
  }
  baseOct.dispose();
  return b.build();
}

function createTrunkGeo() {
  const geo = new CylinderGeometry(0.028, 0.042, 0.26, 4, 1, true);
  geo.translate(0, 0.13, 0);
  return geo;
}

/**
 * Append the tactile floating diorama cutaway slab around all 4 sides of the 18x18 island,
 * including per-tile grass/road lips, layered geological strata tapering slightly inward
 * underneath, river cross-section notches, and a south-edge waterfall.
 * Merged straight into `terrainB` = 0 extra draw calls!
 */
function buildDioramaSlab(terrainB, town, baseGrass, riverCol, season, waterfallTiles) {
  const n = GRID_SIZE;
  const lipBotZ = -0.42;
  const lipBotY = lipBotZ * Z_SCALE;

  const turfSun = season === 'winter'
    ? mixColorHex(baseGrass, '#b5cad2', 0.32)
    : mixColorHex(baseGrass, '#5c8332', 0.48);
  const turfShade = season === 'winter'
    ? mixColorHex(baseGrass, '#9db7c2', 0.4)
    : mixColorHex(baseGrass, '#4c7946', 0.5);

  // 1. Top lip around all 4 edges (per tile so roads & river notches cut cleanly)
  const pushEdgeLip = (side, k, tile) => {
    const kind = tile?.kind || 'grass';
    const topZ = tile ? Math.max(0, tile.elev) : 0;
    const topY = topZ * Z_SCALE;

    if (kind === 'water') {
      const waterY = -0.35 * Z_SCALE;
      const bedY = -0.58 * Z_SCALE;
      if (side === 'south') {
        // River cross-section cutaway + cascading waterfall ribbons off the south edge
        const riverCross = shadeHex(riverCol, 1.06);
        terrainB.addQuadRaw([k, bedY, n], [k + 1, bedY, n], [k + 1, waterY, n], [k, waterY, n], riverCross);

        const wfTopY = waterY;
        const wfBotY = -4.52 * Z_SCALE;
        const wfTopZ = n + 0.03;
        const wfBotZ = n + 0.12;
        const strips = 6;
        for (let i = 0; i < strips; i++) {
          const u0 = k + (i / strips) + 0.01;
          const u1 = k + ((i + 1) / strips) - 0.01;
          const tint = i % 2 === 0 ? mixColorHex(riverCol, '#d8ffff', 0.34) : mixColorHex(riverCol, '#ffffff', 0.52);
          terrainB.addQuadRaw(
            [u0, wfBotY, wfBotZ],
            [u1, wfBotY, wfBotZ],
            [u1, wfTopY, wfTopZ],
            [u0, wfTopY, wfTopZ],
            tint,
          );
          // Back face of waterfall ribbon so it stays crisp from oblique angles
          terrainB.addQuadRaw(
            [u1, wfBotY, wfBotZ - 0.02],
            [u0, wfBotY, wfBotZ - 0.02],
            [u0, wfTopY, wfTopZ - 0.02],
            [u1, wfTopY, wfTopZ - 0.02],
            shadeHex(riverCol, 0.92),
          );
        }
        // Crest foam lip at top of waterfall & mist ledge at bottom
        terrainB.addBox(k + 0.02, n - 0.02, k + 0.98, n + 0.06, -0.37, -0.30, '#ecffff');
        terrainB.addBox(k + 0.04, n + 0.02, k + 0.96, n + 0.22, -4.60, -4.36, '#dffeff');
        waterfallTiles.push({ u: k, v: n - 1 });
      } else if (side === 'north') {
        // Clean river water cross-section notch on north face
        const riverCross = shadeHex(riverCol, 0.92);
        terrainB.addQuadRaw([k + 1, bedY, 0], [k, bedY, 0], [k, waterY, 0], [k + 1, waterY, 0], riverCross);
        // Stone riverbed lip directly below water cross-section
        terrainB.addQuadRaw([k + 1, lipBotY - 0.08, 0], [k, lipBotY - 0.08, 0], [k, bedY, 0], [k + 1, bedY, 0], '#5a4a3f');
      }
      return;
    }

    const isSunFace = side === 'south' || side === 'west';
    const turfCol = isSunFace ? turfSun : turfShade;
    const soilSubCol = isSunFace ? '#7b542f' : '#694e43';

    if (kind === 'road') {
      const roadBotY = -0.2 * Z_SCALE;
      const curbCol = isSunFace ? '#d9c69f' : '#bfb08d';
      const asphCol = isSunFace ? '#4b5362' : '#3d4552';
      const addRoadBand = (a0, a1, col) => {
        if (side === 'south') {
          terrainB.addQuadRaw([a0, roadBotY, n], [a1, roadBotY, n], [a1, topY + 0.015 * Z_SCALE, n], [a0, topY + 0.015 * Z_SCALE, n], col);
        } else if (side === 'north') {
          terrainB.addQuadRaw([a1, roadBotY, 0], [a0, roadBotY, 0], [a0, topY + 0.015 * Z_SCALE, 0], [a1, topY + 0.015 * Z_SCALE, 0], col);
        } else if (side === 'east') {
          terrainB.addQuadRaw([n, roadBotY, a1], [n, roadBotY, a0], [n, topY + 0.015 * Z_SCALE, a0], [n, topY + 0.015 * Z_SCALE, a1], col);
        } else {
          terrainB.addQuadRaw([0, roadBotY, a0], [0, roadBotY, a1], [0, topY + 0.015 * Z_SCALE, a1], [0, topY + 0.015 * Z_SCALE, a0], col);
        }
      };
      addRoadBand(k, k + 0.12, curbCol);
      addRoadBand(k + 0.12, k + 0.88, asphCol);
      addRoadBand(k + 0.88, k + 1, curbCol);
      // Sub-base soil below road cutaway
      if (side === 'south') {
        terrainB.addQuadRaw([k, lipBotY, n], [k + 1, lipBotY, n], [k + 1, roadBotY, n], [k, roadBotY, n], soilSubCol);
      } else if (side === 'north') {
        terrainB.addQuadRaw([k + 1, lipBotY, 0], [k, lipBotY, 0], [k, roadBotY, 0], [k + 1, roadBotY, 0], soilSubCol);
      } else if (side === 'east') {
        terrainB.addQuadRaw([n, lipBotY, k + 1], [n, lipBotY, k], [n, roadBotY, k], [n, roadBotY, k + 1], soilSubCol);
      } else {
        terrainB.addQuadRaw([0, lipBotY, k], [0, lipBotY, k + 1], [0, roadBotY, k + 1], [0, roadBotY, k], soilSubCol);
      }
      return;
    }

    // Standard grass/turf lip
    if (side === 'south') {
      terrainB.addQuadRaw([k, lipBotY, n], [k + 1, lipBotY, n], [k + 1, topY, n], [k, topY, n], turfCol);
    } else if (side === 'north') {
      terrainB.addQuadRaw([k + 1, lipBotY, 0], [k, lipBotY, 0], [k, topY, 0], [k + 1, topY, 0], turfCol);
    } else if (side === 'east') {
      terrainB.addQuadRaw([n, lipBotY, k + 1], [n, lipBotY, k], [n, topY, k], [n, topY, k + 1], turfCol);
    } else {
      terrainB.addQuadRaw([0, lipBotY, k], [0, lipBotY, k + 1], [0, topY, k + 1], [0, topY, k], turfCol);
    }
  };

  for (let k = 0; k < n; k++) {
    pushEdgeLip('south', k, town.get(k, n - 1));
    pushEdgeLip('north', k, town.get(k, 0));
    pushEdgeLip('east', k, town.get(n - 1, k));
    pushEdgeLip('west', k, town.get(0, k));
  }

  // 2. Layered geological strata tapering gently inward toward bedrock (balanced on all 4 sides for 360° orbit)
  const strata = [
    { z0: -0.42, z1: -1.12, in0: 0.0, in1: 0.03, sun: '#855a33', shade: '#725547' },
    { z0: -1.12, z1: -2.22, in0: 0.03, in1: 0.10, sun: '#c98b59', shade: '#aa745f' },
    { z0: -2.22, z1: -3.32, in0: 0.10, in1: 0.21, sun: '#a36549', shade: '#885d5c' },
    { z0: -3.32, z1: SLAB_BOTTOM_Z, in0: 0.21, in1: SLAB_BOTTOM_INSET, sun: '#664d4c', shade: '#544d59' },
  ];

  for (const band of strata) {
    const yTop = band.z0 * Z_SCALE;
    const yBot = band.z1 * Z_SCALE;
    const a0 = band.in0;
    const b0 = n - band.in0;
    const a1 = band.in1;
    const b1 = n - band.in1;

    // South (+Z)
    terrainB.addQuadRaw([a1, yBot, b1], [b1, yBot, b1], [b0, yTop, b0], [a0, yTop, b0], band.sun);
    // East (+X)
    terrainB.addQuadRaw([b1, yBot, b1], [b1, yBot, a1], [b0, yTop, a0], [b0, yTop, b0], band.shade);
    // North (-Z)
    terrainB.addQuadRaw([b1, yBot, a1], [a1, yBot, a1], [a0, yTop, a0], [b0, yTop, a0], band.shade);
    // West (-X)
    terrainB.addQuadRaw([a1, yBot, a1], [a1, yBot, b1], [a0, yTop, b0], [a0, yTop, a0], band.sun);
  }

  // Watertight dark bedrock underside cap
  const botY = SLAB_BOTTOM_Z * Z_SCALE;
  const bi = SLAB_BOTTOM_INSET;
  terrainB.addQuadRaw([bi, botY, bi], [n - bi, botY, bi], [n - bi, botY, n - bi], [bi, botY, n - bi], '#2c2934');

  // 3. Subtle geological stone flecks along all 4 cutaway faces (tactile strata texture, 0 extra draw calls)
  const insetAtZ = (zVal) => {
    for (const band of strata) {
      if (zVal <= band.z0 && zVal >= band.z1) {
        const f = (band.z0 - zVal) / Math.max(0.01, band.z0 - band.z1);
        return band.in0 + (band.in1 - band.in0) * f;
      }
    }
    return SLAB_BOTTOM_INSET;
  };

  for (let i = 0; i < 160; i++) {
    const zMid = -0.72 - hash2(i, 9, 3) * 3.25;
    const hHalf = 0.045 + hash2(i, 8, 5) * 0.05;
    const zTop = zMid + hHalf;
    const zBot = zMid - hHalf;
    const inTop = insetAtZ(zTop);
    const inBot = insetAtZ(zBot);
    const len = 0.22 + hash2(i, 6, 2) * 0.42;
    const pos = 0.65 + hash2(i, 7, 1) * (n - 1.3 - len);
    const face = i % 4;
    const col = i % 3 === 0 ? '#dfb579' : '#4a3135';
    const yTop = zTop * Z_SCALE;
    const yBot = zBot * Z_SCALE;

    if (face === 0) {
      // South (+Z) — skip directly behind the waterfall column (u=15..16)
      if (pos + len > 14.85 && pos < 16.15) continue;
      const zFaceTop = n - inTop + 0.014;
      const zFaceBot = n - inBot + 0.014;
      terrainB.addQuadRaw([pos, yBot, zFaceBot], [pos + len, yBot, zFaceBot], [pos + len, yTop, zFaceTop], [pos, yTop, zFaceTop], col);
    } else if (face === 1) {
      // East (+X)
      const xFaceTop = n - inTop + 0.014;
      const xFaceBot = n - inBot + 0.014;
      terrainB.addQuadRaw([xFaceBot, yBot, pos + len], [xFaceBot, yBot, pos], [xFaceTop, yTop, pos], [xFaceTop, yTop, pos + len], shadeHex(col, 0.92));
    } else if (face === 2) {
      // North (-Z)
      const zFaceTop = inTop - 0.014;
      const zFaceBot = inBot - 0.014;
      terrainB.addQuadRaw([pos + len, yBot, zFaceBot], [pos, yBot, zFaceBot], [pos, yTop, zFaceTop], [pos + len, yTop, zFaceTop], shadeHex(col, 0.92));
    } else {
      // West (-X)
      const xFaceTop = inTop - 0.014;
      const xFaceBot = inBot - 0.014;
      terrainB.addQuadRaw([xFaceBot, yBot, pos], [xFaceBot, yBot, pos + len], [xFaceTop, yTop, pos + len], [xFaceTop, yTop, pos], col);
    }
  }
}

export class Terrain3D {
  constructor() {
    this.group = new Group();
    this.group.name = 'TerrainRoot';

    // Dynamic 18x18 floating town island container (rebuilt on town/season/flag changes)
    this.townGroup = new Group();
    this.townGroup.name = 'TownTerrain';
    this.group.add(this.townGroup);

    // Shared reusable geometries for trees, lamps & animated water/waterfall glints
    this.pineGeo = createPineCrownGeo();
    this.leafGeo = createLeafCrownGeo();
    this.trunkGeo = createTrunkGeo();
    this.trunkMat = new MeshLambertMaterial({ color: '#6b4935' });
    this.foliageMat = new MeshLambertMaterial({ vertexColors: true });

    this.glintGeo = new PlaneGeometry(0.055, 0.26);
    this.glintGeo.rotateX(-Math.PI / 2);
    this.glintMat = new MeshBasicMaterial({
      color: '#e8ffff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: DoubleSide,
    });
    this.glintMesh = null;
    this.waterTiles = [];

    this.wfGlintGeo = new PlaneGeometry(0.075, 0.28);
    this.wfGlintMat = new MeshBasicMaterial({
      color: '#f2ffff',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: DoubleSide,
    });
    this.wfGlintMesh = null;
    this.waterfallTiles = [];

    this.groundMesh = null;
    this.trees = []; // { x, y, z, radius, height, scale, pine } for street-view vantage occlusion checks
    this.disposables = [];
  }

  clearTownMeshes() {
    while (this.townGroup.children.length > 0) {
      this.townGroup.remove(this.townGroup.children[0]);
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.glintMesh = null;
    this.wfGlintMesh = null;
    this.groundMesh = null;
    this.trees = [];
    this.waterTiles = [];
    this.waterfallTiles = [];
  }

  rebuild(town, env) {
    this.clearTownMeshes();
    const { season, dusk, vitality, waterHealth, canopy, corpStreets, muniFiber, darkSky } = env;
    const pal = SEASON_GRASS[season] || SEASON_GRASS.spring;
    const baseGrass = mixColorHex(pal.lush, pal.dry, (65 - vitality) / 50);
    const riverCol = mixColorHex('#27b8ce', '#767d58', (70 - waterHealth) / 55);

    const terrainB = new MeshBuilder();
    const emissiveB = new MeshBuilder();
    const n = GRID_SIZE;

    const pineInstances = [];
    const leafInstances = [];
    const trunkInstances = [];

    // 1. Build tactile floating diorama cutaway slab & south-edge waterfall
    buildDioramaSlab(terrainB, town, baseGrass, riverCol, season, this.waterfallTiles);

    // 2. Build all 18x18 ground tiles, roads, river, bridges, lamps & collect tree instances
    for (let i = 0; i < town.tiles.length; i++) {
      const tile = town.tiles[i];
      const { u, v, elev: z, kind, seed } = tile;

      // Elevated ridge cliff walls where neighbor elevation is lower
      if (z > 0.05) {
        const nbrs = [
          [0, 1, 'south'],
          [0, -1, 'north'],
          [1, 0, 'east'],
          [-1, 0, 'west'],
        ];
        for (const [du, dv, side] of nbrs) {
          const nt = town.get(u + du, v + dv);
          const nz = nt ? Math.max(0, nt.elev) : 0;
          if (z > nz + 0.02) {
            const y0 = nz * Z_SCALE;
            const y1 = z * Z_SCALE;
            if (side === 'south') {
              terrainB.addQuadRaw([u, y0, v + 1], [u + 1, y0, v + 1], [u + 1, y1, v + 1], [u, y1, v + 1], '#7c7260');
            } else if (side === 'north') {
              terrainB.addQuadRaw([u + 1, y0, v], [u, y0, v], [u, y1, v], [u + 1, y1, v], '#686051');
            } else if (side === 'east') {
              terrainB.addQuadRaw([u + 1, y0, v + 1], [u + 1, y0, v], [u + 1, y1, v], [u + 1, y1, v + 1], '#6b6252');
            } else {
              terrainB.addQuadRaw([u, y0, v], [u, y0, v + 1], [u, y1, v + 1], [u, y1, v], '#756b5a');
            }
          }
        }
      }

      if (kind === 'water') {
        this.waterTiles.push({ u, v, z });
        terrainB.addGroundQuad(u, v, u + 1, v + 1, z, riverCol);

        // Recessed river banks on sides adjoining land
        for (const [du, dv, side] of [
          [-1, 0, 'west'],
          [1, 0, 'east'],
          [0, -1, 'north'],
          [0, 1, 'south'],
        ]) {
          const nt = town.get(u + du, v + dv);
          if (!nt || nt.kind === 'water' || nt.kind === 'bridge') continue;
          const topY = nt.elev * Z_SCALE;
          const botY = z * Z_SCALE;
          const bankCol = '#8a7a5c';
          if (side === 'west') {
            terrainB.addQuadRaw([u, botY, v], [u, botY, v + 1], [u, topY, v + 1], [u, topY, v], bankCol);
            terrainB.addGroundQuad(u, v, u + 0.14, v + 1, z + 0.015, shadeHex(riverCol, 0.84));
          } else if (side === 'east') {
            terrainB.addQuadRaw([u + 1, botY, v + 1], [u + 1, botY, v], [u + 1, topY, v], [u + 1, topY, v + 1], shadeHex(bankCol, 0.9));
            terrainB.addGroundQuad(u + 0.86, v, u + 1, v + 1, z + 0.015, shadeHex(riverCol, 1.18));
          } else if (side === 'north') {
            terrainB.addQuadRaw([u + 1, botY, v], [u, botY, v], [u, topY, v], [u + 1, topY, v], bankCol);
          } else {
            terrainB.addQuadRaw([u, botY, v + 1], [u + 1, botY, v + 1], [u + 1, topY, v + 1], [u, topY, v + 1], bankCol);
          }
        }

        continue;
      }

      if (kind === 'bridge') {
        this.waterTiles.push({ u, v, z: -0.35 });
        terrainB.addGroundQuad(u, v, u + 1, v + 1, -0.35, riverCol);
        // Bridge deck + piers + guardrails + yellow center markings
        terrainB.addBox(u, v + 0.06, u + 1, v + 0.94, -0.02, 0.12, '#7d8088');
        terrainB.addBox(u + 0.06, v + 0.1, u + 0.18, v + 0.22, -0.45, -0.02, '#9a968c');
        terrainB.addBox(u + 0.82, v + 0.78, u + 0.94, v + 0.9, -0.45, -0.02, '#9a968c');
        // Sidewalks & rails
        terrainB.addBox(u, v + 0.05, u + 1, v + 0.12, 0.12, 0.28, '#e2dcd0');
        terrainB.addBox(u, v + 0.88, u + 1, v + 0.95, 0.12, 0.28, '#e2dcd0');
        // Center dashes
        terrainB.addGroundQuad(u + 0.12, v + 0.48, u + 0.42, v + 0.52, 0.135, '#f2d272');
        terrainB.addGroundQuad(u + 0.58, v + 0.48, u + 0.88, v + 0.52, 0.135, '#f2d272');
        continue;
      }

      if (kind === 'road') {
        const eastRoad = isRoadTile(u + 1, v, town);
        const westRoad = isRoadTile(u - 1, v, town);
        const southRoad = isRoadTile(u, v + 1, town);
        const northRoad = isRoadTile(u, v - 1, town);

        // Cream sidewalk base (slightly raised curb along non-road edges)
        terrainB.addGroundQuad(u, v, u + 1, v + 1, z, '#e7d4ad');
        if (!northRoad && !(v === 0 && southRoad)) {
          terrainB.addBox(u, v, u + 1, v + 0.11, z, z + 0.055, '#ead8b4');
        }
        if (!southRoad && !(v === n - 1 && northRoad)) {
          terrainB.addBox(u, v + 0.89, u + 1, v + 1, z, z + 0.055, '#ead8b4');
        }
        if (!westRoad && !(u === 0 && eastRoad)) {
          terrainB.addBox(u, v, u + 0.11, v + 1, z, z + 0.055, '#ead8b4');
        }
        if (!eastRoad && !(u === n - 1 && westRoad)) {
          terrainB.addBox(u + 0.89, v, u + 1, v + 1, z, z + 0.055, '#ead8b4');
        }

        // Asphalt surface
        const roadCol = '#586070';
        const rz = z + 0.015;
        terrainB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, rz, roadCol);
        if (eastRoad || (u === n - 1 && westRoad)) terrainB.addGroundQuad(u + 0.88, v + 0.1, u + 1, v + 0.9, rz, roadCol);
        if (westRoad || (u === 0 && eastRoad)) terrainB.addGroundQuad(u, v + 0.1, u + 0.12, v + 0.9, rz, roadCol);
        if (southRoad || (v === n - 1 && northRoad)) terrainB.addGroundQuad(u + 0.1, v + 0.88, u + 0.9, v + 1, rz, roadCol);
        if (northRoad || (v === 0 && southRoad)) terrainB.addGroundQuad(u + 0.1, v, u + 0.9, v + 0.12, rz, roadCol);

        // Crosswalks or lane markings
        const alongU = westRoad || eastRoad;
        const alongV = northRoad || southRoad;
        const mz = z + 0.025;
        if (alongU && alongV) {
          for (let c = 0; c < 4; c++) {
            const a = 0.21 + c * 0.16;
            if (eastRoad) terrainB.addGroundQuad(u + 0.82, v + a, u + 0.96, v + a + 0.075, mz, '#e3dec9');
            if (southRoad) terrainB.addGroundQuad(u + a, v + 0.82, u + a + 0.075, v + 0.96, mz, '#e3dec9');
          }
        } else {
          const lineCol = v === 8 || u === 8 ? '#ffc856' : '#c0c4c8';
          for (const a of [0.1, 0.58]) {
            if (alongU) terrainB.addGroundQuad(u + a, v + 0.48, u + a + 0.28, v + 0.52, mz, lineCol);
            if (alongV) terrainB.addGroundQuad(u + 0.48, v + a, u + 0.52, v + a + 0.28, mz, lineCol);
          }
        }

        // Street lamps on sidewalk corner
        if ((u + v) % 3 === 0) {
          const lx = u + 0.06;
          const lz = v + 0.06;
          const poleCol = corpStreets ? '#2a2438' : '#293e4d';
          const lampCol = corpStreets
            ? dusk > 0.15 ? '#d19eff' : '#efe3ff'
            : darkSky
              ? dusk > 0.15 ? '#ffaa3b' : '#f2c77c'
              : dusk > 0.15 ? '#ffdb73' : '#fff8d7';
          terrainB.addCylinder(lx, lz, 0.018, 0.014, z + 0.04, z + 1.24, poleCol, 5);
          // Lantern arm & cap
          terrainB.addBox(lx - 0.04, lz - 0.04, lx + 0.04, lz + 0.04, z + 1.38, z + 1.45, poleCol);
          emissiveB.addBox(lx - 0.036, lz - 0.036, lx + 0.036, lz + 0.036, z + 1.2, z + 1.38, lampCol);
          if (corpStreets) {
            emissiveB.addBox(lx - 0.04, lz - 0.04, lx + 0.04, lz + 0.04, z + 0.72, z + 0.92, '#9b52f5');
          } else if (muniFiber) {
            emissiveB.addBox(lx - 0.035, lz - 0.035, lx + 0.035, lz + 0.035, z + 0.74, z + 0.9, '#29a882');
          }
        } else if (canopy && (u + v) % 3 === 1 && z < 0.2) {
          // Street canopy sapling on the sidewalk corner
          const tx = u + 0.06;
          const tz = v + 0.06;
          const ty = z * Z_SCALE;
          const ts = 0.58;
          trunkInstances.push({ x: tx, y: ty, z: tz, s: ts });
          leafInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickBroadleafColor(season, seed) });
          this.trees.push({ x: tx, y: ty, z: tz, radius: 0.24 * ts, height: 0.66 * ts, scale: ts, pine: false });
        }
        continue;
      }

      // Grass, trees, or lot base ground tile
      const tileCol = shadeHex(baseGrass, 1 + (seed - 0.5) * 0.09);
      terrainB.addGroundQuad(u, v, u + 1, v + 1, z, tileCol);

      // Subtle grass tufts / wildflowers on open grass
      if (kind === 'grass' || kind === 'trees') {
        const fx = u + 0.18 + 0.64 * hash2(u, v, 1);
        const fz = v + 0.18 + 0.64 * hash2(u, v, 2);
        terrainB.addGroundQuad(fx, fz, fx + 0.07, fz + 0.07, z + 0.012, season === 'winter' ? '#f3fbff' : '#fff8b8');
      }

      // Collect instanced trees for trees/grass tiles inside the 18x18 town
      if (kind === 'trees' || kind === 'grass') {
        const wooded = kind === 'trees';
        const count = wooded ? 3 + Math.floor(seed * 3) : seed > 0.55 ? 1 : 0;
        for (let k = 0; k < count; k++) {
          const r = hash2(u + k * 24, v, 42);
          const tx = u + 0.16 + 0.68 * r;
          const tz = v + 0.14 + 0.72 * ((k + 0.5) / count);
          const ty = z * Z_SCALE;
          const ts = (wooded ? 0.84 : 0.66) + 0.45 * hash2(v, u, k);
          const pine = z > 0.2 || r > 0.42;
          trunkInstances.push({ x: tx, y: ty, z: tz, s: ts });
          if (pine) {
            pineInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickPineColor(season, r) });
            this.trees.push({ x: tx, y: ty, z: tz, radius: 0.23 * ts, height: 0.85 * ts, scale: ts, pine: true });
          } else {
            leafInstances.push({ x: tx, y: ty, z: tz, s: ts, color: pickBroadleafColor(season, r) });
            this.trees.push({ x: tx, y: ty, z: tz, radius: 0.24 * ts, height: 0.66 * ts, scale: ts, pine: false });
          }
        }
      }
    }

    // Add merged opaque terrain + diorama slab mesh (1 draw call!)
    const terrainGeo = terrainB.build();
    if (terrainGeo) {
      const m = new Mesh(terrainGeo, SHARED_LAMBERT_VC);
      m.name = 'GroundTerrain';
      this.groundMesh = m;
      this.townGroup.add(m);
      this.disposables.push(terrainGeo);
    }

    // Add merged emissive street lamp lanterns (1 draw call!)
    const emGeo = emissiveB.build();
    if (emGeo) {
      const m = new Mesh(emGeo, SHARED_EMISSIVE_VC);
      m.name = 'StreetLampLights';
      this.townGroup.add(m);
      this.disposables.push(emGeo);
    }

    // Add instanced tree trunks, pine crowns, and broadleaf crowns (3 draw calls total!)
    if (trunkInstances.length > 0) {
      const trunks = new InstancedMesh(this.trunkGeo, this.trunkMat, trunkInstances.length);
      for (let i = 0; i < trunkInstances.length; i++) {
        const t = trunkInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        trunks.setMatrixAt(i, _mat4);
      }
      trunks.instanceMatrix.needsUpdate = true;
      this.townGroup.add(trunks);
      this.disposables.push(trunks);
    }

    if (pineInstances.length > 0) {
      const pines = new InstancedMesh(this.pineGeo, this.foliageMat, pineInstances.length);
      for (let i = 0; i < pineInstances.length; i++) {
        const t = pineInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        pines.setMatrixAt(i, _mat4);
        _col.set(t.color);
        pines.setColorAt(i, _col);
      }
      pines.instanceMatrix.needsUpdate = true;
      if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
      this.townGroup.add(pines);
      this.disposables.push(pines);
    }

    if (leafInstances.length > 0) {
      const leaves = new InstancedMesh(this.leafGeo, this.foliageMat, leafInstances.length);
      for (let i = 0; i < leafInstances.length; i++) {
        const t = leafInstances[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        leaves.setMatrixAt(i, _mat4);
        _col.set(t.color);
        leaves.setColorAt(i, _col);
      }
      leaves.instanceMatrix.needsUpdate = true;
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
      this.townGroup.add(leaves);
      this.disposables.push(leaves);
    }

    // Animated water shimmer streaks (1 draw call!)
    const glintCount = this.waterTiles.length * 3;
    if (glintCount > 0) {
      this.glintMesh = new InstancedMesh(this.glintGeo, this.glintMat, glintCount);
      this.townGroup.add(this.glintMesh);
      this.disposables.push(this.glintMesh);
    }

    // Animated south-edge waterfall glints (1 draw call!)
    const wfCount = this.waterfallTiles.length * 4;
    if (wfCount > 0) {
      this.wfGlintMesh = new InstancedMesh(this.wfGlintGeo, this.wfGlintMat, wfCount);
      this.townGroup.add(this.wfGlintMesh);
      this.disposables.push(this.wfGlintMesh);
    }
  }

  updateAnimation(clock, reducedMotion = false) {
    const t = reducedMotion ? 0 : clock;

    // Animate Cedar River shimmer glints
    if (this.glintMesh && this.waterTiles.length > 0) {
      let idx = 0;
      for (let i = 0; i < this.waterTiles.length; i++) {
        const wt = this.waterTiles[i];
        const y = wt.z * Z_SCALE + 0.008;
        for (let k = 0; k < 3; k++) {
          const a = wt.u + 0.16 + k * 0.32;
          const b = wt.v + 0.1 + ((t * 0.42 + hash2(k, wt.v, wt.u)) % 1) * 0.8;
          const s = 0.65 + 0.45 * Math.sin(t * 2.2 + wt.v + k * 1.7);
          _mat4.makeScale(s, 1, s);
          _mat4.setPosition(a, y, b);
          this.glintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.glintMesh.instanceMatrix.needsUpdate = true;
    }

    // Animate south-edge waterfall shimmer streaks
    if (this.wfGlintMesh && this.waterfallTiles.length > 0) {
      let idx = 0;
      for (let i = 0; i < this.waterfallTiles.length; i++) {
        const wt = this.waterfallTiles[i];
        for (let k = 0; k < 4; k++) {
          const frac = (t * 1.35 + hash2(k, wt.u, 4)) % 1;
          const a = wt.u + 0.14 + k * 0.24;
          const zFall = -0.45 - frac * 3.9;
          const zOut = GRID_SIZE + 0.05 + frac * 0.09;
          _mat4.makeScale(1, 1, 1);
          _mat4.setPosition(a, zFall * Z_SCALE, zOut);
          this.wfGlintMesh.setMatrixAt(idx++, _mat4);
        }
      }
      this.wfGlintMesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export function pickPineColor(season, seed) {
  if (season === 'winter') return seed > 0.5 ? '#c8dedb' : '#9bbdbf';
  return seed > 0.68 ? '#1b7a6b' : '#2f8255';
}

export function pickBroadleafColor(season, seed) {
  if (season === 'winter') return '#dcecf2';
  if (season === 'autumn') return seed > 0.28 ? '#f59f31' : '#db5c31';
  if (season === 'spring' && seed < 0.14) return '#ffa99a';
  return seed > 0.25 ? '#6ea836' : '#3d9655';
}
