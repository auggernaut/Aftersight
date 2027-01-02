import {
  Box3,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Vector3,
} from 'three';
import {
  COOP_PAL,
  MeshBuilder,
  SHARED_EMISSIVE_VC,
  SHARED_GLASS_VC,
  SHARED_LAMBERT_VC,
  Z_SCALE,
  shadeHex,
} from './shared3d.js';
import { pickBroadleafColor, pickPineColor } from './terrain3d.js';
import { models } from './models.js';
import { placeBuilding } from './architecture.js';
import { FacadeArt } from './facades.js';
import { addBlooms, addStorefronts } from './storefronts3d.js';

const HOUSE_WALLS = ['#fff0d7', '#81b8ac', '#efc48e', '#f5e3c9', '#ffe4ba', '#e5e9d8'];
const HOUSE_ROOFS = ['#d45834', '#455366', '#cf6133', '#3e6467', '#684e40', '#a64533'];

const _mat4 = new Matrix4();
const _col = new Color();

export class Buildings3D {
  constructor(terrain3d) {
    this.terrain3d = terrain3d;
    this.facades = typeof document === 'undefined' ? null : new FacadeArt();
    this.group = new Group();
    this.group.name = 'BuildingsRoot';
    this.buildingMeshes = []; // Individual vertical building meshes for exact raycasting & LOS checks
    this.quadMeshes = []; // Rendered opaque building quadrant meshes (includes non-solid benches/fountains/plinths)
    this.lotPadMesh = null;
    this.trees = []; // { x, y, z, radius, height, scale, pine } for street-view vantage occlusion checks
    this.lotMeta = new Map(); // "u,v" -> { u, v, heightY, baseY, mesh, isSolid }
    this.disposables = [];
  }

  clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.buildingMeshes.length = 0;
    this.quadMeshes.length = 0;
    this.lotPadMesh = null;
    this.trees.length = 0;
    this.lotMeta.clear();
  }

  getLotMeta(u, v) {
    return this.lotMeta.get(`${u},${v}`) || null;
  }

  rebuild(town, env) {
    this.clear();

    // 4 spatial quadrants so street-view frustum culling skips 50-75% of behind-camera buildings (only 4 draw calls!)
    const quadBuildings = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
    const flatB = new MeshBuilder();
    flatB.streetFurniture = this.group;
    const emissiveB = new MeshBuilder();
    const glassB = new MeshBuilder();
    const lotTrunks = [];
    const lotPines = [];
    const lotLeaves = [];

    const addLotTree = (x, y, z, scale, pine, seed) => {
      lotTrunks.push({ x, y, z, s: scale });
      this.trees.push({
        x,
        y,
        z,
        radius: (pine ? 0.23 : 0.24) * scale,
        height: (pine ? 0.85 : 0.66) * scale,
        scale,
        pine: Boolean(pine),
      });
      if (pine) {
        lotPines.push({ x, y, z, s: scale, color: pickPineColor(env.season, seed) });
      } else {
        lotLeaves.push({ x, y, z, s: scale, color: pickBroadleafColor(env.season, seed) });
      }
    };

    for (let i = 0; i < town.tiles.length; i++) {
      const tile = town.tiles[i];
      if (tile.kind !== 'lot' || !tile.lot) continue;
      const lot = tile.lot;
      const { u, v, elev: z } = tile;

      const b = new MeshBuilder();
      b.facades = this.facades;
      b.shopGroup = this.group;
      const info = { heightZ: 0.4, isSolid: false };

      const key = `${u},${v}`;
      const building = placeBuilding(b, flatB, tile, town, env);
      if (building) {
        this.buildingMeshes.push(building.mesh);
        this.lotMeta.set(key, building);
        if (lot.garden && lot.role === 'residential') {
          // Plant at the back corner of the rotated house, clear of its porch.
          const [dx, dz] = building.front;
          addLotTree(u + .5 + .425*dz - .42*dx, z * Z_SCALE, v + .5 - .425*dx - .42*dz, .49, false, lot.seed);
        }
        if (building.name === 'diner') {
          // The lit kitchen, awnings, signs and flowers wrap both street faces.
          addStorefronts(b, flatB, emissiveB, town, u, v, lot,
            [u + .047, v + .047, u + .82, v + .83], z, 2.36, env.dusk);
        } else if (building.name === 'serverhall') {
          buildTechPlateauLot(b, flatB, emissiveB, addLotTree, u, v, z, lot, env.season, env.dusk, info, true);
        }
      } else {
        buildLotGeometry(b, flatB, emissiveB, glassB, addLotTree, tile, env, info, town);
      }
      if (building && b.isEmpty) continue;

      const baseY = z * Z_SCALE;
      if (!b.isEmpty) {
        const qIdx = (u >= 9 ? 1 : 0) + (v >= 9 ? 2 : 0);
        const dstB = quadBuildings[qIdx];
        for (let k = 0; k < b.pos.length; k++) {
          dstB.pos.push(b.pos[k]);
          dstB.norm.push(b.norm[k]);
          dstB.col.push(b.col[k]);
        }

        if (building) continue;
        // Keep exact per-lot CPU collider mesh for raycasting & street-view LOS (never uploaded to GPU)
        const geo = b.build();
        const box3 = geo.boundingBox
          ? geo.boundingBox.clone()
          : new Box3(new Vector3(u, baseY, v), new Vector3(u + 1, baseY + info.heightZ * Z_SCALE, v + 1));
        if (info.isSolid) {
          const collider = new Mesh(geo, SHARED_LAMBERT_VC);
          collider.name = `Lot_${u}_${v}_${lot.role}_${lot.archetype || ''}`;
          collider.userData = {
            u,
            v,
            role: lot.role,
            archetype: lot.archetype || '',
            label: lot.label || tile.label || '',
            isSolid: true,
            bounds: box3,
          };
          collider.updateMatrixWorld(true);
          this.buildingMeshes.push(collider);
          this.disposables.push(geo);
          this.lotMeta.set(key, {
            u,
            v,
            baseY,
            heightY: Math.max(0.25, box3.max.y - baseY),
            bounds: box3,
            mesh: collider,
            isSolid: true,
          });
        } else {
          geo.dispose();
          this.lotMeta.set(key, {
            u,
            v,
            baseY,
            heightY: Math.max(0.25, box3.max.y - baseY),
            bounds: box3,
            mesh: null,
            isSolid: false,
          });
        }
      } else {
        this.lotMeta.set(key, {
          u,
          v,
          baseY,
          heightY: Math.max(0.2, info.heightZ * Z_SCALE),
          bounds: new Box3(new Vector3(u + 0.1, baseY, v + 0.1), new Vector3(u + 0.9, baseY + 0.35, v + 0.9)),
          mesh: null,
          isSolid: false,
        });
      }
    }

    for (let q = 0; q < 4; q++) {
      const qGeo = quadBuildings[q].build();
      if (qGeo) {
        const m = new Mesh(qGeo, this.facades?.stone ?? SHARED_LAMBERT_VC);
        m.name = `BuildingsQuad_${q}`;
        this.quadMeshes.push(m);
        this.group.add(m);
        this.disposables.push(qGeo);
      }
    }

    this.facades?.finish(this.group, this.disposables);
    const flatGeo = flatB.build();
    if (flatGeo) {
      const m = new Mesh(flatGeo, SHARED_LAMBERT_VC);
      m.name = 'LotGroundPads';
      this.lotPadMesh = m;
      this.group.add(m);
      this.disposables.push(flatGeo);
    }

    const emGeo = emissiveB.build();
    if (emGeo) {
      const m = new Mesh(emGeo, SHARED_EMISSIVE_VC);
      m.name = 'LotEmissiveDetails';
      this.group.add(m);
      this.disposables.push(emGeo);
    }

    const glassGeo = glassB.build();
    if (glassGeo) {
      const m = new Mesh(glassGeo, SHARED_GLASS_VC);
      m.name = 'LotGlassStructures';
      this.group.add(m);
      this.disposables.push(glassGeo);
    }

    // Instanced trees inside lots (reuses Terrain3D shared tree geometries)
    if (lotTrunks.length > 0) {
      const trunks = new InstancedMesh(this.terrain3d.trunkGeo, this.terrain3d.trunkMat, lotTrunks.length);
      for (let i = 0; i < lotTrunks.length; i++) {
        const t = lotTrunks[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        trunks.setMatrixAt(i, _mat4);
      }
      trunks.instanceMatrix.needsUpdate = true;
      this.group.add(trunks);
      this.disposables.push(trunks);
    }
    if (lotPines.length > 0) {
      const pines = new InstancedMesh(this.terrain3d.pineGeo, this.terrain3d.foliageMat, lotPines.length);
      for (let i = 0; i < lotPines.length; i++) {
        const t = lotPines[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        pines.setMatrixAt(i, _mat4);
        _col.set(t.color);
        pines.setColorAt(i, _col);
      }
      pines.instanceMatrix.needsUpdate = true;
      if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
      this.group.add(pines);
      this.disposables.push(pines);
    }
    if (lotLeaves.length > 0) {
      const leaves = new InstancedMesh(this.terrain3d.leafGeo, this.terrain3d.foliageMat, lotLeaves.length);
      for (let i = 0; i < lotLeaves.length; i++) {
        const t = lotLeaves[i];
        _mat4.makeScale(t.s, t.s, t.s);
        _mat4.setPosition(t.x, t.y, t.z);
        leaves.setMatrixAt(i, _mat4);
        _col.set(t.color);
        leaves.setColorAt(i, _col);
      }
      leaves.instanceMatrix.needsUpdate = true;
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
      this.group.add(leaves);
      this.disposables.push(leaves);
    }
  }
}

function addGroundBlob(flatB, u0, v0, u1, v1, z) {
  flatB.addGroundQuad(u0 - 0.03, v0 - 0.03, u1 + 0.05, v1 + 0.05, z + 0.016, '#5c6654');
}

function buildLotGeometry(b, flatB, emB, glassB, addTree, tile, env, info, town) {
  const lot = tile.lot;
  const { u, v, elev: z } = tile;
  const { season, dusk, vitality } = env;

  // Active construction site
  if (lot.phase === 'constructing' && lot.level > 0) {
    const isBig =
      lot.level >= 3 ||
      ['tech_plateau', 'coop_site', 'depot', 'energy_site', 'civic_square', 'clinic'].includes(lot.role) ||
      ['luxury_lofts', 'enterprise_tower', 'coop_market'].includes(lot.archetype);
    buildConstructionSite(b, flatB, u, v, z, lot.buildProgress || 0.4, isBig, lot.owner);
    info.isSolid = true;
    info.heightZ = isBig ? 3.8 : 2.1;
    return;
  }

  // Demolished / ruin / vacant weeds
  if (lot.condition === 'ruin' || lot.condition === 'vacant_weeds' || lot.phase === 'teardown') {
    buildDemolishedLot(b, flatB, u, v, z, lot.condition, lot.seed);
    info.isSolid = lot.condition === 'ruin';
    info.heightZ = lot.condition === 'ruin' ? 0.9 : 0.35;
    return;
  }

  // Empty unbuilt meadow or surveyed platted lot
  if (lot.condition === 'empty' || lot.archetype === 'meadow') {
    if (lot.label && lot.label.includes('Platted')) {
      flatB.addGroundQuad(u + 0.14, v + 0.14, u + 0.86, v + 0.86, z + 0.012, '#b6986c');
      for (const [cu, cv] of [[0.18, 0.18], [0.82, 0.18], [0.82, 0.82], [0.18, 0.82]]) {
        b.addBox(u + cu - 0.016, v + cv - 0.016, u + cu + 0.016, v + cv + 0.016, z, z + 0.28, '#d97828');
      }
    } else if (lot.seed > 0.64) {
      addTree(u + 0.5, z * Z_SCALE, v + 0.5, 0.72, lot.seed > 0.82, lot.seed);
    }
    return;
  }

  switch (lot.role) {
    case 'residential':
      buildHouseLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info);
      break;
    case 'commercial':
      buildShopLot(b, flatB, emB, u, v, z, lot, dusk, info, town);
      break;
    case 'tech_plateau':
      buildTechPlateauLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info);
      break;
    case 'energy_site':
      buildEnergySiteLot(b, flatB, emB, u, v, z, lot, info);
      break;
    case 'coop_site':
      buildCoopSiteLot(b, flatB, emB, u, v, z, lot, dusk, info);
      break;
    case 'depot':
      buildDepotLot(b, flatB, emB, u, v, z, lot, info);
      break;
    case 'civic_square':
      buildCivicSquareLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, vitality, info);
      break;
    case 'school':
      buildSchoolLot(b, flatB, emB, u, v, z, lot, dusk, info);
      break;
    case 'clinic':
      buildClinicLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info);
      break;
    case 'wetland_bank':
      buildWetlandBankLot(b, flatB, emB, addTree, u, v, z, lot, season, info, town);
      break;
    case 'farm_barn':
    case 'farm_field':
      buildFarmLot(b, flatB, emB, glassB, u, v, z, lot, season, info);
      break;
    default:
      break;
  }
}

function buildConstructionSite(b, flatB, u, v, z, progress, isBig, owner) {
  flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#a88f6c');
  flatB.addGroundQuad(u + 0.12, v + 0.12, u + 0.88, v + 0.88, z + 0.022, '#8d8b84');

  const targetH = isBig ? 2.3 : 1.45;
  const h = Math.max(0.42, targetH * progress);
  const wallCol = owner === 'coop' ? '#b7d4c6' : owner === 'keystone' ? '#6d7382' : '#c9b99f';
  b.addBox(u + 0.18, v + 0.18, u + 0.82, v + 0.8, z + 0.02, z + h, wallCol);

  // Scaffolding poles & crossbars around perimeter
  const scafH = h + 0.55;
  const posts = [
    [u + 0.13, v + 0.84],
    [u + 0.85, v + 0.84],
    [u + 0.85, v + 0.15],
    [u + 0.13, v + 0.15],
  ];
  for (const [pu, pv] of posts) {
    b.addBeam([pu, pv, z + 0.02], [pu, pv, z + scafH], 0.014, '#705436');
  }
  for (const frac of [0.5, 0.92]) {
    const hz = z + scafH * frac;
    b.addBeam([u + 0.13, v + 0.84, hz], [u + 0.85, v + 0.84, hz], 0.012, '#966f46');
    b.addBeam([u + 0.85, v + 0.15, hz], [u + 0.85, v + 0.84, hz], 0.012, '#86623d');
    b.addBeam([u + 0.13, v + 0.15, hz], [u + 0.85, v + 0.15, hz], 0.012, '#86623d');
  }

  // Yellow tower crane on big sites
  if (isBig) {
    const mastU = u + 0.18;
    const mastV = v + 0.22;
    const craneH = z + scafH + 1.5;
    b.addBox(mastU - 0.04, mastV - 0.04, mastU + 0.04, mastV + 0.04, z + 0.02, craneH, '#e8b32c');
    b.addBeam([mastU - 0.24, mastV - 0.08, craneH - 0.14], [u + 0.94, v + 0.72, craneH - 0.14], 0.024, '#f2c138');
    b.addBox(mastU - 0.26, mastV - 0.14, mastU - 0.08, mastV + 0.02, craneH - 0.34, craneH - 0.04, '#595f6b');
    b.addBeam([u + 0.72, v + 0.56, craneH - 0.14], [u + 0.72, v + 0.56, z + h + 0.18], 0.009, '#3a3e47');
  }

  // Orange safety cones
  b.addCylinder(u + 0.2, v + 0.92, 0.032, 0.008, z + 0.02, z + 0.18, '#f26a21', 5);
  b.addCylinder(u + 0.76, v + 0.92, 0.032, 0.008, z + 0.02, z + 0.18, '#f26a21', 5);
}

function buildDemolishedLot(b, flatB, u, v, z, condition, seed) {
  flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.012, '#8d887b');
  if (condition === 'ruin') {
    b.addBox(u + 0.2, v + 0.22, u + 0.65, v + 0.34, z + 0.01, z + 0.72, '#856e62');
    b.addBox(u + 0.2, v + 0.22, u + 0.32, v + 0.62, z + 0.01, z + 0.55, '#786257');
    b.addBox(u + 0.48, v + 0.56, u + 0.74, v + 0.74, z + 0.01, z + 0.24, '#9a9385');
    b.addBox(u + 0.36, v + 0.68, u + 0.52, v + 0.8, z + 0.01, z + 0.18, '#6f5c4e');
  }
  const clumps = [[0.24, 0.78], [0.76, 0.28], [0.68, 0.76]];
  for (let i = 0; i < clumps.length; i++) {
    if (i === 2 && seed < 0.4) continue;
    b.addCylinder(u + clumps[i][0], v + clumps[i][1], 0.07, 0.04, z + 0.01, z + 0.16, i % 2 === 0 ? '#6e7b49' : '#858550', 6);
  }
}

// Dormers sit clear of the chimney and are omitted on roofs with solar.
function addDormer(b, axis, u, v, z, eave, roof, dusk) {
  const color = '#f6e8cd';
  const rise = 0.184;
  const base = z + 0.457;
  const shade = shadeHex(roof, 0.83);
  const across = axis === 'u';
  const center = across ? u + 0.5 : v + 0.43;
  const face = across ? 'south' : 'east';
  const back = (across ? v : u) + 0.5;
  const front = eave - 0.045;
  const left = center - 0.077;
  const right = center + 0.077;
  const bounds = across ? [left, back, right, front] : [back, left, front, right];
  const [u0, v0, u1, v1] = bounds;
  b.addBox(...bounds, z + 0.14, base, color, { noTop: true });
  b.addGable(u0 - 0.012, v0 - 0.012, u1 + 0.012, v1 + 0.012, base, rise, shade, color, across ? 'v' : 'u');
  b.facades?.pane(face, front + 0.004, center - 0.041, center + 0.041, z + 0.265, base - 0.045, true, dusk);
}

function buildHouseLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info) {
  const boarded = lot.condition === 'boarded';
  const worn = lot.condition === 'worn';
  const vibrant = lot.condition === 'vibrant';
  info.isSolid = true;

  const yardCol = boarded
    ? '#8e8468'
    : worn
      ? '#949872'
      : season === 'winter'
        ? '#cdd7db'
        : vibrant
          ? '#7ab65c'
          : '#84ad64';
  flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.01, yardCol);
  flatB.addGroundQuad(u + 0.43, v + 0.72, u + 0.57, v + 0.96, z + 0.018, boarded ? '#8f8878' : '#d2cbb9');

  // Valley Time & Craft Commons (free kilns, looms, instruments & open AI studio desks beside Town Square)
  if (lot.archetype === 'time_commons_studio') {
    const lawn = season === 'winter' ? '#d4e0e2' : '#73b85c';
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, lawn);
    flatB.addGroundQuad(u + 0.1, v + 0.56, u + 0.9, v + 0.92, z + 0.02, '#e2d6be');
    addGroundBlob(flatB, u + 0.1, v + 0.08, u + 0.88, v + 0.58, z);

    // Sunlit timber-and-cream studio hall on north half + emerald solar gable roof
    const h = 1.54;
    b.addBox(u + 0.1, v + 0.1, u + 0.86, v + 0.56, z, z + h, '#f6ebd4', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.1, u + 0.86, v + 0.56, z, z + h, '#f6ebd4');
    b.facades?.door('north', v + 0.092, u + 0.48, z, 0.18, 0.78, 1);
    b.facades?.door('south', v + 0.568, u + 0.46, z, 0.18, 0.78, 1);
    b.facades?.sign('north', v + 0.092, u + 0.14, u + 0.82, z + 1.14, 'Time Commons');
    b.facades?.sign('south', v + 0.568, u + 0.14, u + 0.82, z + 1.14, 'Time Commons');
    b.addWindowGrid(u + 0.1, v + 0.1, u + 0.86, v + 0.56, z + 0.2, z + 1.06, {
      floors: 1, colsU: 3, colsV: 2, northDoor: true, southDoor: true, litChance: dusk > 0.18 ? 0.92 : 0.7, dusk, seed: lot.seed,
    }, emB);
    b.addGable(u + 0.06, v + 0.06, u + 0.9, v + 0.6, z + h, 0.66, '#238a6b', '#f6ebd4', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.09, u + 0.86, v + 0.57, z + h, 0.66, 'u');
    // Glowing studio windows facing the courtyard
    const winDst = dusk > 0.18 ? emB : b;
    winDst.addBox(u + 0.16, v + 0.555, u + 0.36, v + 0.58, z + 0.22, z + 1.02, dusk > 0.18 ? '#ffda78' : '#a8dfe6');
    winDst.addBox(u + 0.58, v + 0.555, u + 0.8, v + 0.58, z + 0.22, z + 1.02, dusk > 0.18 ? '#ffda78' : '#a8dfe6');
    // Terracotta pottery kiln & chimney on east flank
    b.addCylinder(u + 0.84, v + 0.68, 0.09, 0.075, z + 0.02, z + 0.76, '#c76442', 8);
    b.addCylinder(u + 0.84, v + 0.68, 0.04, 0.032, z + 0.76, z + 1.48, '#a65134', 6);
    emB.addBox(u + 0.79, v + 0.74, u + 0.88, v + 0.77, z + 0.2, z + 0.42, '#ffae42');
    // Open-air loom & craft workbench courtyard + warm lantern string
    b.addBox(u + 0.16, v + 0.66, u + 0.52, v + 0.84, z + 0.02, z + 0.28, '#be8148');
    b.addBeam([u + 0.14, v + 0.88, z + 0.02], [u + 0.14, v + 0.88, z + 1.0], 0.015, '#5e4731');
    b.addBeam([u + 0.72, v + 0.88, z + 0.02], [u + 0.72, v + 0.88, z + 1.0], 0.015, '#5e4731');
    b.addBeam([u + 0.14, v + 0.88, z + 0.96], [u + 0.72, v + 0.88, z + 0.96], 0.009, '#7a5f46');
    for (let i = 0; i < 3; i++) {
      const lx = u + 0.24 + i * 0.18;
      emB.addBox(lx - 0.024, v + 0.856, lx + 0.024, v + 0.904, z + 0.88, z + 0.96, '#ffe07d');
    }
    info.heightZ = h + 0.72;
    return;
  }

  // Keycard Creative Member Club (paid private glass studio beside Town Square)
  if (lot.archetype === 'keycard_creative_club') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#696f7a');
    addGroundBlob(flatB, u + 0.12, v + 0.12, u + 0.88, v + 0.68, z);
    const h = 1.88;
    b.addBox(u + 0.12, v + 0.12, u + 0.88, v + 0.66, z, z + h, '#2c3342');
    b.facades?.clad('metal', u + 0.12, v + 0.12, u + 0.88, v + 0.66, z, z + h, '#2c3342');
    b.facades?.door('north', v + 0.112, u + 0.5, z, 0.18, 0.82, 2);
    b.addBox(u + 0.1, v + 0.1, u + 0.9, v + 0.68, z + h, z + h + 0.14, '#1e232e');
    emB.addBox(u + 0.11, v + 0.11, u + 0.89, v + 0.67, z + 1.48, z + 1.66, '#9c54eb');
    emB.addBox(u + 0.18, v + 0.105, u + 0.38, v + 0.125, z + 0.3, z + 1.26, '#58d4ed');
    emB.addBox(u + 0.62, v + 0.105, u + 0.82, v + 0.125, z + 0.3, z + 1.26, '#b474ff');
    emB.addBox(u + 0.18, v + 0.652, u + 0.46, v + 0.678, z + 0.3, z + 1.26, '#58d4ed');
    emB.addBox(u + 0.54, v + 0.652, u + 0.82, v + 0.678, z + 0.3, z + 1.26, '#b474ff');
    // Keycard security gate & fenced terrace along south edge
    flatB.addBeam([u + 0.12, v + 0.88, z + 0.3], [u + 0.88, v + 0.88, z + 0.3], 0.014, '#3e4452');
    for (const pu of [0.12, 0.42, 0.58, 0.88]) {
      flatB.addBox(u + pu - 0.016, v + 0.864, u + pu + 0.016, v + 0.896, z + 0.01, z + 0.36, '#363c4a');
    }
    emB.addBox(u + 0.44, v + 0.865, u + 0.56, v + 0.895, z + 0.22, z + 0.32, '#d9534f');
    info.heightZ = h + 0.2;
    return;
  }

  // Maple Ave. Neighborhood Nursery (co-op childcare commons)
  if (lot.archetype === 'nursery_commons') {
    const lawn = season === 'winter' ? '#d4e0e2' : '#74b85b';
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, lawn);
    flatB.addGroundQuad(u + 0.42, v + 0.56, u + 0.58, v + 0.96, z + 0.02, '#dfd3bc');
    addGroundBlob(flatB, u + 0.1, v + 0.08, u + 0.9, v + 0.56, z);

    // Warm cream & honey-cedar nursery cottage on the north half
    const h = 1.46;
    b.addBox(u + 0.1, v + 0.08, u + 0.9, v + 0.54, z, z + h, '#fff1d6', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.08, u + 0.9, v + 0.54, z, z + h, '#fff1d6');
    b.addBox(u + 0.09, v + 0.07, u + 0.91, v + 0.55, z, z + 0.12, '#a8967c');
    b.facades?.door('south', v + 0.548, u + 0.5, z, 0.17, 0.72, 2);
    b.addBox(u + 0.43, v + 0.53, u + 0.57, v + 0.555, z, z + 0.7, '#b85c38');
    b.addWindowGrid(u + 0.1, v + 0.08, u + 0.9, v + 0.54, z + 0.18, z + h - 0.12, {
      floors: 1, colsU: 3, colsV: 1, southDoor: true, litChance: dusk > 0.2 ? 0.85 : 0.55, dusk, seed: lot.seed,
    }, emB);
    // Emerald gable roof + solar array
    b.addGable(u + 0.06, v + 0.05, u + 0.94, v + 0.57, z + h, 0.68, '#2a8668', '#fff1d6', 'u');
    b.addSlopedSolarPanel(u + 0.12, v + 0.08, u + 0.88, v + 0.54, z + h, 0.68, 'u');
    // Wide cedar front porch facing the play yard
    b.addBox(u + 0.16, v + 0.54, u + 0.84, v + 0.65, z + 0.02, z + 0.08, '#c79b6b');
    b.addBox(u + 0.14, v + 0.54, u + 0.86, v + 0.66, z + 0.74, z + 0.8, '#2a8668', { withBottom: true });
    for (const px of [0.18, 0.4, 0.6, 0.82]) {
      b.addBox(u + px - 0.015, v + 0.62, u + px + 0.015, v + 0.65, z + 0.08, z + 0.74, '#f5e6cc');
    }
    if (dusk > 0.2) {
      emB.addBox(u + 0.48, v + 0.6, u + 0.52, v + 0.64, z + 0.66, z + 0.73, '#ffe49c');
    }

    // Fenced sunlit play yard facing Maple Ave.
    for (const [x0, y0, x1, y1] of [
      [0.08, 0.92, 0.39, 0.92],
      [0.61, 0.92, 0.92, 0.92],
      [0.08, 0.58, 0.08, 0.92],
      [0.92, 0.58, 0.92, 0.92],
    ]) {
      b.facades?.fence(u + x0, v + y0, u + x1, v + y1, z);
    }
    for (const [px, pv] of [[0.08, 0.92], [0.39, 0.92], [0.61, 0.92], [0.92, 0.92]]) {
      flatB.addBox(u + px - 0.018, v + pv - 0.018, u + px + 0.018, v + pv + 0.018, z + 0.01, z + 0.34, '#f3e7d0');
    }

    // Wooden playhouse & yellow slide on west play yard
    flatB.addBox(u + 0.14, v + 0.69, u + 0.31, v + 0.85, z + 0.015, z + 0.34, '#c7884e');
    flatB.addGable(u + 0.12, v + 0.67, u + 0.33, v + 0.87, z + 0.34, 0.22, '#e06d44', '#f7e4c2', 'u');
    flatB.addBeam([u + 0.31, v + 0.77, z + 0.26], [u + 0.41, v + 0.84, z + 0.04], 0.032, '#f2bf49');

    // Warm timber sandbox + garden bed on east play yard
    flatB.addBox(u + 0.65, v + 0.71, u + 0.86, v + 0.87, z + 0.015, z + 0.12, '#a87444');
    flatB.addGroundQuad(u + 0.68, v + 0.74, u + 0.83, v + 0.84, z + 0.122, '#ebd498');
    if (season !== 'winter') {
      addBlooms(b.facades, u + 0.24, v + 0.9, z + 0.1, 0.22, 0.14);
      addBlooms(b.facades, u + 0.76, v + 0.9, z + 0.1, 0.22, 0.14);
    }

    // Play-yard pennant string across the porch yard
    b.addBeam([u + 0.18, v + 0.675, z + 0.71], [u + 0.82, v + 0.675, z + 0.71], 0.006, '#5c4b3a');
    const flagsCol = ['#e86842', '#f2bf49', '#2ea880', '#4d9fd6'];
    for (let k = 0; k < 4; k++) {
      const fx = u + 0.24 + k * 0.17;
      emB.addBox(fx - 0.032, v + 0.668, fx + 0.032, v + 0.692, z + 0.64, z + 0.71, flagsCol[k]);
    }
    addTree(u + 0.86, z * Z_SCALE, v + 0.62, 0.48, false, lot.seed);
    info.heightZ = h + 0.75;
    return;
  }

  // Corporate camera-monitored daycare franchise pod
  if (lot.archetype === 'franchise_daycare') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#757a84');
    flatB.addGroundQuad(u + 0.12, v + 0.66, u + 0.76, v + 0.91, z + 0.02, '#8b929d');
    flatB.addGroundQuad(u + 0.14, v + 0.92, u + 0.86, v + 0.95, z + 0.022, '#e2be4b');
    addGroundBlob(flatB, u + 0.12, v + 0.1, u + 0.88, v + 0.6, z);

    const h = 1.62;
    b.addBox(u + 0.12, v + 0.1, u + 0.88, v + 0.58, z, z + h, '#dfe3e8');
    b.addBox(u + 0.11, v + 0.09, u + 0.89, v + 0.59, z + h - 0.22, z + h, '#7b4ce2');
    b.addBox(u + 0.11, v + 0.09, u + 0.89, v + 0.59, z + h, z + h + 0.08, '#464b56');
    b.addBox(u + 0.24, v + 0.22, u + 0.42, v + 0.4, z + h + 0.08, z + h + 0.28, '#9aa2ad');
    b.addBox(u + 0.56, v + 0.24, u + 0.74, v + 0.42, z + h + 0.08, z + h + 0.24, '#8f97a3');
    b.addBox(u + 0.43, v + 0.57, u + 0.57, v + 0.6, z, z + 0.72, '#3a4252');
    b.addWindowGrid(u + 0.12, v + 0.1, u + 0.88, v + 0.58, z + 0.24, z + h - 0.3, {
      floors: 1, colsU: 3, colsV: 1, southDoor: true, litChance: dusk > 0.25 ? 0.65 : 0.3, dusk, seed: lot.seed,
    }, emB);
    // Security perimeter rail with grounded steel posts & tall camera mast
    for (const [x0, y0, x1, y1] of [
      [0.11, 0.91, 0.77, 0.91],
      [0.11, 0.62, 0.11, 0.91],
      [0.77, 0.62, 0.77, 0.91],
    ]) {
      flatB.addBeam([u + x0, v + y0, z + 0.28], [u + x1, v + y1, z + 0.28], 0.012, '#454a56');
      flatB.addBeam([u + x0, v + y0, z + 0.14], [u + x1, v + y1, z + 0.14], 0.008, '#555b68');
    }
    for (const [px, pv] of [[0.11, 0.62], [0.11, 0.91], [0.44, 0.91], [0.77, 0.91], [0.77, 0.62]]) {
      flatB.addBox(u + px - 0.014, v + pv - 0.014, u + px + 0.014, v + pv + 0.014, z + 0.01, z + 0.31, '#3c414d');
    }
    b.addCylinder(u + 0.86, v + 0.84, 0.022, 0.016, z, z + 2.08, '#3f4552', 6);
    b.addBox(u + 0.8, v + 0.8, u + 0.89, v + 0.88, z + 1.98, z + 2.1, '#eef1f6');
    emB.addBox(u + 0.81, v + 0.86, u + 0.85, v + 0.89, z + 2.01, z + 2.07, '#a56eff');
    info.heightZ = 2.15;
    return;
  }

  // Maple Ave. Elder Care Commons (accessible timber veranda, ramp, sunroom & solar)
  if (lot.archetype === 'elder_commons') {
    const lawn = season === 'winter' ? '#d4e0e2' : '#73b55a';
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, lawn);
    flatB.addGroundQuad(u + 0.4, v + 0.68, u + 0.58, v + 0.96, z + 0.02, '#dfd4be');
    addGroundBlob(flatB, u + 0.1, v + 0.09, u + 0.89, v + 0.68, z);

    // Main accessible cream & honey-cedar house on north half
    const h = 1.52;
    b.addBox(u + 0.1, v + 0.09, u + 0.88, v + 0.54, z, z + h, '#f8edd8', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.09, u + 0.88, v + 0.54, z, z + h, '#f8edd8');
    b.addBox(u + 0.09, v + 0.08, u + 0.89, v + 0.55, z, z + 0.12, '#a3937a');
    b.facades?.door('south', v + 0.548, u + 0.42, z, 0.18, 0.74, 1);
    b.addBox(u + 0.35, v + 0.53, u + 0.49, v + 0.555, z, z + 0.72, '#8f5734');
    b.addWindowGrid(u + 0.1, v + 0.09, u + 0.88, v + 0.54, z + 0.18, z + h - 0.12, {
      floors: 1, colsU: 3, colsV: 1, southDoor: true, litChance: dusk > 0.2 ? 0.9 : 0.55, dusk, seed: lot.seed,
    }, emB);
    // Emerald gable roof + sloped solar panels
    b.addGable(u + 0.06, v + 0.06, u + 0.92, v + 0.57, z + h, 0.68, '#278469', '#f8edd8', 'u');
    b.addSlopedSolarPanel(u + 0.12, v + 0.09, u + 0.86, v + 0.54, z + h, 0.68, 'u');

    // Sunlit glazed garden sunroom & evening supper nook on east wing
    b.addBox(u + 0.56, v + 0.54, u + 0.86, v + 0.7, z, z + 0.22, '#b09a7d');
    const sunDst = dusk > 0.18 ? emB : b;
    sunDst.addBox(u + 0.58, v + 0.55, u + 0.84, v + 0.69, z + 0.22, z + 0.92, dusk > 0.18 ? '#ffda78' : '#a8dde6');
    b.addBox(u + 0.55, v + 0.53, u + 0.87, v + 0.71, z + 0.92, z + 1.04, '#278469', { withBottom: true });

    // Wide cedar wrap-around veranda porch + gentle wheelchair access ramp on west side
    b.addBox(u + 0.12, v + 0.54, u + 0.56, v + 0.72, z + 0.02, z + 0.14, '#c79563');
    b.addBox(u + 0.1, v + 0.54, u + 0.57, v + 0.73, z + 0.82, z + 0.89, '#278469', { withBottom: true });
    for (const px of [0.14, 0.34, 0.54]) {
      b.addBox(u + px - 0.015, v + 0.69, u + px + 0.015, v + 0.72, z + 0.14, z + 0.82, '#f5e8ce');
    }
    // Accessible timber ramp sloping from veranda down to Maple Ave. walkway
    flatB.addBeam([u + 0.14, v + 0.72, z + 0.13], [u + 0.4, v + 0.84, z + 0.025], 0.055, '#c79563');
    flatB.addBeam([u + 0.14, v + 0.76, z + 0.34], [u + 0.4, v + 0.86, z + 0.24], 0.012, '#627378');
    // Shared porch bench & raised garden planters
    addBench(flatB, u + 0.6, v + 0.78, z);
    b.addBox(u + 0.12, v + 0.86, u + 0.34, v + 0.93, z + 0.015, z + 0.16, '#8f6948', { top: '#4a9e5a' });
    b.addBox(u + 0.64, v + 0.86, u + 0.86, v + 0.93, z + 0.015, z + 0.16, '#8f6948', { top: '#4a9e5a' });
    if (season !== 'winter') {
      addBlooms(b.facades, u + 0.23, v + 0.89, z + 0.16, 0.18, 0.1);
      addBlooms(b.facades, u + 0.75, v + 0.89, z + 0.16, 0.18, 0.1);
    }
    // Warm porch lantern glowing at dusk
    emB.addBox(u + 0.32, v + 0.68, u + 0.36, v + 0.72, z + 0.72, z + 0.8, '#ffe292');
    addTree(u + 0.89, z * Z_SCALE, v + 0.76, 0.5, false, lot.seed);
    info.heightZ = h + 0.72;
    return;
  }

  // Corporate Gated Assisted-Living Annex
  if (lot.archetype === 'corp_elder_annex') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#7d838c');
    flatB.addGroundQuad(u + 0.12, v + 0.62, u + 0.88, v + 0.92, z + 0.02, '#949aa4');
    flatB.addGroundQuad(u + 0.14, v + 0.92, u + 0.86, v + 0.95, z + 0.022, '#e2be4b');
    addGroundBlob(flatB, u + 0.11, v + 0.09, u + 0.89, v + 0.61, z);

    const h = 2.12;
    b.addBox(u + 0.12, v + 0.1, u + 0.88, v + 0.59, z, z + h, '#e4e8ee');
    b.addBox(u + 0.11, v + 0.09, u + 0.89, v + 0.6, z + h - 0.24, z + h, '#7b4ce2');
    b.addBox(u + 0.11, v + 0.09, u + 0.89, v + 0.6, z + h, z + h + 0.09, '#484d59');
    b.addBox(u + 0.22, v + 0.22, u + 0.44, v + 0.44, z + h + 0.09, z + h + 0.32, '#99a1ad');
    b.addBox(u + 0.56, v + 0.24, u + 0.76, v + 0.44, z + h + 0.09, z + h + 0.26, '#8c94a1');
    b.addBox(u + 0.43, v + 0.58, u + 0.57, v + 0.61, z, z + 0.72, '#3a4252');
    b.addWindowGrid(u + 0.12, v + 0.1, u + 0.88, v + 0.59, z + 0.22, z + h - 0.3, {
      floors: 2, colsU: 3, colsV: 1, southDoor: true, litChance: dusk > 0.2 ? 0.55 : 0.28, dusk, seed: lot.seed,
    }, emB);
    // Cool clinical lobby strip above glass doors
    emB.addBox(u + 0.22, v + 0.585, u + 0.78, v + 0.605, z + 0.78, z + 0.9, '#8fd1f2');
    // Perimeter security fence, keypad bollard & red-and-white barrier arm
    for (const [x0, y0, x1, y1] of [
      [0.1, 0.86, 0.4, 0.86],
      [0.64, 0.86, 0.9, 0.86],
      [0.1, 0.6, 0.1, 0.86],
      [0.9, 0.6, 0.9, 0.86],
    ]) {
      flatB.addBeam([u + x0, v + y0, z + 0.3], [u + x1, v + y1, z + 0.3], 0.013, '#3c414d');
      flatB.addBeam([u + x0, v + y0, z + 0.15], [u + x1, v + y1, z + 0.15], 0.008, '#535966');
    }
    for (const [px, pv] of [[0.1, 0.86], [0.4, 0.86], [0.64, 0.86], [0.9, 0.86]]) {
      flatB.addBox(u + px - 0.016, v + pv - 0.016, u + px + 0.016, v + pv + 0.016, z + 0.01, z + 0.36, '#343945');
    }
    // Keypad entry pedestal & closed gate arm
    b.addBox(u + 0.36, v + 0.83, u + 0.43, v + 0.9, z + 0.02, z + 0.48, '#2d323d');
    emB.addBox(u + 0.37, v + 0.89, u + 0.42, v + 0.91, z + 0.34, z + 0.43, '#a56eff');
    b.addBeam([u + 0.41, v + 0.86, z + 0.32], [u + 0.63, v + 0.86, z + 0.32], 0.016, '#d94d3d');
    info.heightZ = h + 0.38;
    return;
  }

  // McMansion
  if (lot.archetype === 'mcmansion') {
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.014, '#b8b3a8');
    flatB.addGroundQuad(u + 0.18, v + 0.76, u + 0.52, v + 0.91, z + 0.025, '#59b9e3');
    b.addBox(u + 0.12, v + 0.14, u + 0.86, v + 0.72, z, z + 1.85, '#eee5d4', { noTop: true });
    b.addGable(u + 0.08, v + 0.1, u + 0.9, v + 0.76, z + 1.85, 0.72, '#585c66', '#eee5d4', 'u');
    b.facades?.clad('stone', u + 0.12, v + 0.14, u + 0.86, v + 0.72, z, z + 1.85, '#efe9db');
    b.facades?.door('north', v + 0.127, u + 0.49, z, 0.19, 0.81, 3);
    b.addWindowGrid(u + 0.12, v + 0.14, u + 0.86, v + 0.72, z + 0.2, z + 1.75, {
      floors: 2, colsU: 3, colsV: 2, northDoor: true, litChance: dusk > 0.25 ? 0.55 : 0.25, dusk, seed: lot.seed,
    }, emB);
    info.heightZ = 2.6;
    return;
  }

  let wall = HOUSE_WALLS[lot.slotIndex % HOUSE_WALLS.length];
  let roof = HOUSE_ROOFS[(lot.slotIndex + 2) % HOUSE_ROOFS.length];
  if (boarded) {
    wall = '#9f9687';
    roof = '#595550';
  } else if (worn) {
    wall = shadeHex(wall, 0.9);
  }

  // Level 3 eco-townhouse / neighborhood mid-rise
  if ((lot.level >= 3 || lot.archetype === 'eco_apt') && !boarded) {
    const h = 2.85;
    addGroundBlob(flatB, u + 0.15, v + 0.15, u + 0.85, v + 0.82, z);
    b.addBox(u + 0.15, v + 0.15, u + 0.85, v + 0.82, z, z + h, lot.owner === 'coop' ? '#e7efe6' : wall);
    b.addBox(u + 0.13, v + 0.13, u + 0.87, v + 0.84, z + h, z + h + 0.22, lot.owner === 'coop' ? '#2f9674' : '#7b634e');
    b.facades?.clad('brick', u + 0.15, v + 0.15, u + 0.85, v + 0.82, z, z + h, lot.owner === 'coop' ? '#e7efe6' : wall);
    b.facades?.door('south', v + 0.83, u + 0.5, z, 0.165, 0.76, lot.slotIndex);
    b.addBox(u + 0.36, v + 0.82, u + 0.64, v + 0.95, z + 0.78, z + 0.86, roof, { withBottom: true });
    for (const floor of [0.99, 1.88]) {
      b.addBox(u + 0.13, v + 0.13, u + 0.87, v + 0.84, z + floor, z + floor + 0.063, '#eee0cb', { withBottom: true });
    }
    b.addWindowGrid(u + 0.15, v + 0.15, u + 0.85, v + 0.82, z + 0.18, z + h - 0.12, {
      floors: 3, colsU: 3, colsV: 2, southDoor: true, litChance: dusk > 0.25 ? 0.76 : 0.35, dusk, seed: lot.seed,
    }, emB);
    if (lot.solar) {
      b.addSolarPanel(u + 0.22, v + 0.22, u + 0.78, v + 0.74, z + h + 0.22);
    } else {
      b.addGroundQuad(u + 0.22, v + 0.22, u + 0.78, v + 0.75, z + h + 0.24, '#5ca856');
    }
    info.heightZ = h + 0.3;
    return;
  }

  // Starter cottage (L1) or 2-story Duplex / Land Trust home (L2)
  const h = lot.level >= 2 ? 2.17 : 1.43;
  const u0 = lot.level >= 2 ? u + 0.101 : u + 0.149;
  const u1 = lot.level >= 2 ? u + 0.899 : u + 0.851;
  const v0 = lot.level >= 2 ? v + 0.097 : v + 0.134;
  const v1 = lot.level >= 2 ? v + 0.76 : v + 0.734;

  addGroundBlob(flatB, u0, v0, u1, v1, z);
  if (lot.owner === 'coop' && !boarded) {
    flatB.addGroundQuad(u + 0.22, v + 0.77, u + 0.42, v + 0.89, z + 0.024, '#3da67a');
  }

  b.addBox(u0, v0, u1, v1, z, z + h, wall, { noTop: true });
  b.facades?.clad('wood', u0, v0, u1, v1, z, z + h, wall);
  // Foundation skirt and fascia give the eaves depth from street level.
  b.addBox(u0 - 0.012, v0 - 0.012, u1 + 0.012, v1 + 0.012, z, z + 0.125, '#a39682');
  b.addBox(u0 - 0.037, v0 - 0.037, u1 + 0.037, v1 + 0.037, z + h - 0.07, z + h, boarded ? '#847464' : '#efe1c7', { withBottom: true, noTop: true });
  if (!boarded) b.facades?.door('south', v1 + 0.022, u + 0.5, z, 0.16, 0.7, lot.slotIndex);
  // Front door on south face
  b.addBox(u + 0.44, v1 - 0.01, u + 0.56, v1 + 0.018, z, z + 0.68, boarded ? '#4a3d30' : '#6c4832');

  b.addWindowGrid(u0, v0, u1, v1, z + 0.16, z + h - 0.1, {
    floors: lot.level >= 2 ? 2 : 1,
    colsU: lot.level >= 2 ? 3 : 2,
    southDoor: true,
    colsV: 2,
    boarded,
    litChance: boarded ? 0 : worn ? 0.23 : dusk > 0.2 ? 0.79 : 0.45,
    dusk,
    seed: lot.seed,
  }, emB);

  if (!boarded) {
    // Projecting sills and corner boards give the clapboards real depth.
    for (const x of [u0, u1]) {
      for (const y of [v0, v1]) {
        b.addBox(x - 0.014, y - 0.014, x + 0.014, y + 0.014, z + 0.125, z + h - 0.068, '#fff2db');
      }
    }
    const stories = lot.level >= 2 ? 2 : 1;
    const story = (h - 0.26) / stories;
    const bay = (u1 - u0) / (stories + 1);
    for (let i = 0; i < stories; i++) {
      const sill = z + 0.16 + (i + 0.22) * story - 0.041;
      for (const x of [u0 + bay * 0.5, u1 - bay * 0.5]) {
        b.addBox(x - bay * 0.372, v1, x + bay * 0.372, v1 + 0.031, sill, sill + 0.037, '#fff3dc', { withBottom: true });
      }
    }
  }
  const axis = lot.slotIndex % 2 === 0 ? 'u' : 'v';
  if (!boarded && lot.seed > 0.35) {
    const cx = axis === 'v' ? u0 + 0.08 : u1 - 0.2;
    const cv = axis === 'v' ? v1 - 0.2 : v0 + 0.08;
    b.addBox(cx, cv, cx + 0.11, cv + 0.11, z + h, z + h + 0.85, '#8c5a4a');
    b.addBox(cx - 0.012, cv - 0.012, cx + 0.122, cv + 0.122, z + h + 0.8, z + h + 0.88, '#b67656', { top: '#543c35' });
  }

  const roofColor = lot.owner === 'coop' && !boarded ? '#2d7d64' : roof;
  b.addGable(u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, z + h, 0.82, roofColor, wall, axis);

  b.facades?.shingles(u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, z + h, 0.82, roofColor, axis);
  if (!boarded) {
    const crest = z + h + 0.82;
    const a = axis === 'v' ? [u + 0.5, v0 - 0.04, crest] : [u0 - 0.04, (v0 + v1) / 2, crest];
    const c = axis === 'v' ? [u + 0.5, v1 + 0.04, crest] : [u1 + 0.04, (v0 + v1) / 2, crest];
    b.addBeam(a, c, 0.013, shadeHex(roofColor, 1.12));
  }
  // Painted verge boards and a small louver at each gable end.
  for (const edge of [-1, 1]) {
    const pt = (side, rise) => axis === 'v'
      ? [u + 0.5 + side * (u1 - u0 + 0.08) / 2, (v0 + v1) / 2 + edge * (v1 - v0 + 0.08) / 2, z + h + rise]
      : [u + 0.5 + edge * (u1 - u0 + 0.08) / 2, (v0 + v1) / 2 + side * (v1 - v0 + 0.08) / 2, z + h + rise];
    for (const side of [-1, 1]) b.addBeam(pt(side, 0), pt(0, 0.82), 0.012, shadeHex(roofColor, 0.76));
    const [gx, gv] = pt(0, 0);
    const side = axis === 'v' ? (edge > 0 ? 'south' : 'north') : (edge > 0 ? 'east' : 'west');
    const center = axis === 'v' ? gx : gv;
    const plane = (axis === 'v' ? gv : gx) + edge * 0.004;
    b.facades?.shutter(side, plane, center - 0.061, center + 0.061, z + h + 0.18, 0.24, true);
  }
  if (lot.solar && !boarded) {
    b.addSlopedSolarPanel(u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, z + h, 0.82, axis);
  } else if (!boarded && lot.slotIndex % 3 !== 1) {
    addDormer(b, axis, u, v, z + h, axis === 'u' ? v1 : u1, roofColor, dusk);
  }

  if (!boarded) {
    // Alternate gabled and flat porch roofs. Leave the path open for the steps.
    const peaked = lot.seed < 0.5;
    b.addBox(u + 0.35, v1, u + 0.65, v1 + 0.14, z + 0.7, z + 0.764, peaked ? '#fff0cf' : roofColor, { withBottom: true });
    if (peaked) {
      b.addGable(u + 0.339, v1, u + 0.661, v1 + 0.148, z + 0.764, 0.282, roofColor, '#f6e3c7', 'v');
    }
    b.addBox(u + 0.36, v1, u + 0.64, v1 + 0.14, z + 0.02, z + 0.085, '#c2b39d');
    flatB.addBox(u + 0.403, v1 + 0.14, u + 0.597, v1 + 0.18, z + 0.013, z + 0.052, '#e3c9a6');
    // Clipped hedges stay behind the curb. Keep them in the ground batch
    // so low garden details never change collision or framing.
    if (!worn) {
      for (const x of [u0, u1 - 0.135]) {
        flatB.addBox(x, v1 + 0.035, x + 0.135, v1 + 0.125, z + 0.015, z + 0.18, '#427551', {
          top: season === 'winter' ? '#dce1da' : '#75a754',
        });
        if (season !== 'winter') addBlooms(b.facades, x + 0.068, v1 + 0.094, z + 0.094, 0.148, 0.19);
      }
      if (lot.seed > 0.34) {
        for (const a of [0.06, 0.94]) {
          const nearGate = a < 0.5 ? 0.395 : 0.605;
          b.facades?.fence(u + a, v + 0.94, u + nearGate, v + 0.94, z);
          b.facades?.fence(u + a, v + 0.1, u + a, v + 0.94, z);
          for (const p of [a, nearGate]) {
            flatB.addBox(u + p - 0.014, v + 0.928, u + p + 0.014, v + 0.952, z + 0.013, z + 0.316, '#efe6d8');
          }
        }
      }
    }
    if (dusk > 0.2 && !worn) {
      emB.addCylinder(u + 0.5, v1 + 0.085, 0.018, 0.013, z + 0.625, z + 0.697, '#ffe49c', 7);
      b.facades?.pools.quad('south', v1 + 0.111, u + 0.395, u + 0.605, z + 0.37, z + 0.94, '#ad6330');
      const y = (z + 0.09) * Z_SCALE;
      b.facades?.pools.panel([[u + 0.31, y, v1 + 0.216], [u + 0.69, y, v1 + 0.216],
        [u + 0.69, y, v1 - 0.072], [u + 0.31, y, v1 - 0.072]], '#99662d');
    }
    b.addBox(u + 0.37, v1 + 0.09, u + 0.4, v1 + 0.12, z, z + 0.72, '#fff4d7');
    b.addBox(u + 0.6, v1 + 0.09, u + 0.63, v1 + 0.12, z, z + 0.72, '#fff4d7');
  } else {
    // Small white/red "For Sale" vacant sign in front yard
    b.addBox(u + 0.26, v + 0.84, u + 0.28, v + 0.86, z, z + 0.38, '#5a4636');
    b.addBox(u + 0.2, v + 0.83, u + 0.34, v + 0.87, z + 0.24, z + 0.42, '#f5efe2');
    b.addBox(u + 0.22, v + 0.825, u + 0.32, v + 0.875, z + 0.31, z + 0.39, '#d64c3b');
  }

  if (lot.garden && !boarded) {
    addTree(u + 0.86, z * Z_SCALE, v + 0.28, 0.56, false, lot.seed);
  }
  info.heightZ = h + 0.88;
}

// Facilities with a bespoke shopfront still need street-facing entrances and
// glazing on their other walls when the camera moves around the block.
function addPavilionSides(b, u0, v0, u1, v1, z, h, color, dusk) {
  b.facades?.clad('wood', u0, v0, u1, v1, z, z + h, color);
  b.facades?.door('north', v0 - 0.01, (u0 + u1) / 2, z, 0.17, 0.81, 1);
  b.addWindowGrid(u0, v0, u1, v1, z + 0.12, z + Math.min(h - 0.1, 1.25), {
    floors: 1, colsU: 3, colsV: 2, northDoor: true, skipFaces: ['south'], dusk, seed: u0 + v0,
  });
}

function buildShopLot(b, flatB, emB, u, v, z, lot, dusk, info, town) {
  const boarded = lot.condition === 'boarded';
  const vibrant = lot.condition === 'vibrant';
  info.isSolid = true;

  flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, boarded ? '#99948b' : '#c9c3b6');

  // Luxury Lofts or Enterprise Tower
  if (lot.archetype === 'luxury_lofts' || lot.archetype === 'enterprise_tower') {
    const h = lot.archetype === 'enterprise_tower' ? 5.6 : 4.8;
    const col = lot.archetype === 'enterprise_tower' ? '#3d4c63' : '#536273';
    addGroundBlob(flatB, u + 0.12, v + 0.12, u + 0.88, v + 0.86, z);
    b.addBox(u + 0.12, v + 0.12, u + 0.88, v + 0.86, z, z + h, col);
    b.addBox(u + 0.16, v + 0.16, u + 0.84, v + 0.82, z + h, z + h + 0.35, '#2b3442');
    const crownCol = lot.archetype === 'enterprise_tower' ? '#b05eff' : '#63b8e8';
    emB.addBox(u + 0.11, v + 0.11, u + 0.89, v + 0.87, z + h - 0.32, z + h - 0.14, crownCol);
    b.facades?.clad('metal', u + 0.12, v + 0.12, u + 0.88, v + 0.86, z, z + h - 0.32, col);
    b.facades?.door('south', v + 0.872, u + 0.5, z, 0.17, 0.88, 2);
    b.facades?.door('north', v + 0.108, u + 0.5, z, 0.17, 0.88, 2);
    b.addWindowGrid(u + 0.12, v + 0.12, u + 0.88, v + 0.86, z + 0.3, z + h - 0.45, {
      floors: 5, colsU: 3, colsV: 2, southDoor: true, northDoor: true, litChance: dusk > 0.2 ? 0.65 : 0.4, dusk, seed: lot.seed,
    }, emB);
    info.heightZ = h + 0.4;
    return;
  }

  // Supper Hall
  if (lot.archetype === 'supper_hall') {
    addPavilionSides(b, u + 0.1, v + 0.1, u + 0.9, v + 0.58, z, 1.45, '#f2e4cc', dusk);
    b.facades?.sign('north', v + 0.094, u + 0.16, u + 0.84, z + 1.055, 'Supper Hall');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d9cdb8');
    flatB.addGroundQuad(u + 0.08, v + 0.56, u + 0.92, v + 0.94, z + 0.02, '#e6d8be');
    b.addBox(u + 0.1, v + 0.1, u + 0.9, v + 0.58, z, z + 1.45, '#f2e4cc', { noTop: true });
    b.addGable(u + 0.06, v + 0.06, u + 0.94, v + 0.62, z + 1.45, 0.72, '#c85a3a', '#f2e4cc', 'u');
    if (lot.solar) {
      b.addSlopedSolarPanel(u + 0.1, v + 0.09, u + 0.9, v + 0.6, z + 1.45, 0.72, 'u');
    }
    const winDst = dusk > 0.18 ? emB : b;
    winDst.addBox(u + 0.2, v + 0.57, u + 0.8, v + 0.6, z + 0.18, z + 1.05, dusk > 0.18 ? '#ffcf66' : '#ffe4a3');
    // Communal pine tables
    b.addBox(u + 0.16, v + 0.68, u + 0.46, v + 0.86, z + 0.02, z + 0.28, '#b57b45');
    b.addBox(u + 0.54, v + 0.68, u + 0.84, v + 0.86, z + 0.02, z + 0.28, '#b57b45');
    // String-light posts & glowing bulbs
    b.addBeam([u + 0.12, v + 0.9, z + 0.02], [u + 0.12, v + 0.9, z + 1.05], 0.015, '#5c4632');
    b.addBeam([u + 0.88, v + 0.9, z + 0.02], [u + 0.88, v + 0.9, z + 1.05], 0.015, '#5c4632');
    b.addBeam([u + 0.12, v + 0.9, z + 1.0], [u + 0.88, v + 0.9, z + 1.0], 0.009, '#80644a');
    for (let i = 0; i < 4; i++) {
      const lx = u + 0.23 + i * 0.18;
      emB.addBox(lx - 0.025, v + 0.875, lx + 0.025, v + 0.925, z + 0.92, z + 1.0, dusk > 0.18 ? '#ffda66' : '#fff0b0');
    }
    info.heightZ = 2.25;
    return;
  }

  // Main St. Co-op Post & Print Commons
  if (lot.archetype === 'postal_commons') {
    b.facades?.clad('brick', u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + 1.58, '#e8dcc6');
    b.facades?.door('north', v + 0.132, u + 0.42, z, 0.17, 0.82, 1);
    b.facades?.door('south', v + 0.848, u + 0.5, z, 0.16, 0.78, 1);
    b.facades?.sign('north', v + 0.132, u + 0.14, u + 0.86, z + 1.12, 'Post & Print');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d9d1c2');
    // Warm brick-and-cream civic hall facing Main Street (north)
    b.addBox(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + 1.58, '#e8dcc6', { noTop: true });
    b.addBox(u + 0.09, v + 0.13, u + 0.91, v + 0.85, z, z + 0.24, '#b8684b');
    b.addGable(u + 0.06, v + 0.1, u + 0.94, v + 0.88, z + 1.58, 0.68, '#268a6b', '#e8dcc6', 'u');
    if (lot.solar) {
      b.addSlopedSolarPanel(u + 0.1, v + 0.13, u + 0.9, v + 0.85, z + 1.58, 0.68, 'u');
    }
    b.addWindowGrid(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z + 0.24, z + 1.06, {
      floors: 1, colsU: 3, colsV: 2, northDoor: true, southDoor: true, litChance: dusk > 0.18 ? 0.92 : 0.65, dusk, seed: lot.seed,
    }, emB);
    // Welcoming emerald entry awning over the Main Street sidewalk
    b.addQuadRaw(
      [u + 0.16, (z + 0.94) * Z_SCALE, v + 0.14],
      [u + 0.16, (z + 0.72) * Z_SCALE, v + 0.02],
      [u + 0.84, (z + 0.72) * Z_SCALE, v + 0.02],
      [u + 0.84, (z + 0.94) * Z_SCALE, v + 0.14],
      '#289473',
    );
    // Docked co-op electric parcel handcart beside the entrance
    b.addBox(u + 0.71, v + 0.04, u + 0.85, v + 0.12, z + 0.04, z + 0.34, '#f4f0e4');
    b.addBox(u + 0.71, v + 0.04, u + 0.85, v + 0.12, z + 0.22, z + 0.3, '#eb8634');
    emB.addBox(u + 0.73, v + 0.032, u + 0.83, v + 0.046, z + 0.28, z + 0.34, '#46e2ad');
    info.heightZ = 2.32;
    return;
  }

  // 24h Automated Corporate Parcel Lockers
  if (lot.archetype === 'parcel_lockers') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#5e636e');
    // Flat industrial canopy & dark graphite unmanned locker bank facing Main Street
    b.addBox(u + 0.1, v + 0.26, u + 0.9, v + 0.82, z, z + 1.38, '#2d3340');
    b.addBox(u + 0.07, v + 0.12, u + 0.93, v + 0.86, z + 1.38, z + 1.58, '#3b4252', { withBottom: true });
    for (const pu of [u + 0.11, u + 0.89]) {
      b.addBox(pu - 0.024, v + 0.14, pu + 0.024, v + 0.19, z, z + 1.38, '#515a6b');
    }
    // Illuminated 24h locker door grids & violet scan-kiosk strip on Main St. facade
    emB.addBox(u + 0.08, v + 0.115, u + 0.92, v + 0.14, z + 1.44, z + 1.54, '#a25cff');
    for (let i = 0; i < 4; i++) {
      const lu = u + 0.15 + i * 0.18;
      b.addBox(lu, v + 0.245, lu + 0.15, v + 0.27, z + 0.1, z + 1.2, '#444c5c');
      emB.addBox(lu + 0.02, v + 0.24, lu + 0.13, v + 0.252, z + 0.98, z + 1.08, i === 1 ? '#52e0f5' : '#8b4be0');
    }
    info.heightZ = 1.65;
    return;
  }

  // Valley Commons Credit Union (Main St. resident-owned AI credit union)
  if (lot.archetype === 'credit_union') {
    b.facades?.clad('stone', u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + 1.82, '#efe7d6');
    b.facades?.door('north', v + 0.132, u + 0.5, z, 0.2, 0.86, 1);
    b.facades?.door('south', v + 0.848, u + 0.5, z, 0.16, 0.78, 1);
    b.facades?.sign('north', v + 0.132, u + 0.14, u + 0.86, z + 1.48, 'Credit Union');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d8d0c0');
    // Warm limestone civic bank body with emerald cornice pediment & columns facing Main Street (north)
    b.addBox(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + 1.82, '#efe7d6');
    b.addBox(u + 0.08, v + 0.12, u + 0.92, v + 0.86, z, z + 0.22, '#bfb49f');
    b.addBox(u + 0.08, v + 0.12, u + 0.92, v + 0.86, z + 1.82, z + 2.02, '#228768', { withBottom: true });
    // Classical front columns framing the Main St. entrance
    for (const cu of [u + 0.2, u + 0.36, u + 0.64, u + 0.8]) {
      b.addCylinder(cu, v + 0.11, 0.026, 0.024, z + 0.18, z + 1.32, '#f7f1e3', 8);
    }
    b.addBox(u + 0.15, v + 0.07, u + 0.85, v + 0.15, z + 1.32, z + 1.44, '#e0d6c1', { withBottom: true });
    // Brass town-commons medallion above pediment
    emB.addCylinder(u + 0.5, v + 0.115, 0.065, 0.065, z + 1.86, z + 1.98, '#f0c44d', 10);
    b.addWindowGrid(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z + 0.24, z + 1.65, {
      floors: 2, colsU: 3, colsV: 2, northDoor: true, southDoor: true, litChance: dusk > 0.18 ? 0.92 : 0.68, dusk, seed: lot.seed,
    }, emB);
    if (lot.solar) {
      b.addSolarPanel(u + 0.16, v + 0.2, u + 0.84, v + 0.78, z + 2.02);
    }
    // Sidewalk cedar planters flanking the front steps
    b.addBox(u + 0.12, v + 0.03, u + 0.28, v + 0.09, z + 0.02, z + 0.2, '#8b6240', { top: '#439656' });
    b.addBox(u + 0.72, v + 0.03, u + 0.88, v + 0.09, z + 0.02, z + 0.2, '#8b6240', { top: '#439656' });
    info.heightZ = 2.18;
    return;
  }

  // Instant-Credit Fintech Branch (corporate automated lending storefront on Main St.)
  if (lot.archetype === 'fintech_branch') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#626773');
    b.addBox(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.72, '#2d3342');
    b.facades?.clad('metal', u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.72, '#2d3342');
    b.addBox(u + 0.08, v + 0.14, u + 0.92, v + 0.86, z + 1.72, z + 1.9, '#1f2430');
    // Glowing violet fintech ticker band & automated ATM screens along Main Street facade
    emB.addBox(u + 0.09, v + 0.135, u + 0.91, v + 0.165, z + 1.48, z + 1.66, '#9c52eb');
    emB.addBox(u + 0.16, v + 0.148, u + 0.42, v + 0.172, z + 0.42, z + 1.12, '#53d8f2');
    emB.addBox(u + 0.58, v + 0.148, u + 0.84, v + 0.172, z + 0.42, z + 1.12, '#b775ff');
    b.addBox(u + 0.45, v + 0.145, u + 0.55, v + 0.175, z, z + 1.05, '#191d26');
    info.heightZ = 1.96;
    return;
  }

  // Bridge-Side Co-op Rail-Spur Transfer Yard (quiet steel rail siding + electric last-mile transfer shed)
  if (lot.archetype === 'rail_transfer_coop') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#c8c3b6');
    // Timber ties & twin steel rails along south siding apron
    for (let i = 0; i < 6; i++) {
      const tu = u + 0.08 + i * 0.16;
      flatB.addBox(tu, v + 0.72, tu + 0.055, v + 0.92, z + 0.012, z + 0.04, '#6b4c32');
    }
    flatB.addBeam([u + 0.03, v + 0.76, z + 0.05], [u + 0.97, v + 0.76, z + 0.05], 0.014, '#707b85');
    flatB.addBeam([u + 0.03, v + 0.88, z + 0.05], [u + 0.97, v + 0.88, z + 0.05], 0.014, '#707b85');
    // Warm-white & emerald transfer shed with orange co-op stripe & solar gable roof
    b.addBox(u + 0.1, v + 0.14, u + 0.88, v + 0.64, z, z + 1.44, COOP_PAL.body, { noTop: true });
    b.facades?.clad('metal', u + 0.1, v + 0.14, u + 0.88, v + 0.64, z, z + 1.44, COOP_PAL.body);
    b.facades?.shutter('north', v + 0.132, u + 0.18, u + 0.56, z, 0.92);
    b.facades?.sign('north', v + 0.132, u + 0.14, u + 0.84, z + 1.12, 'Rail Transfer');
    b.addBox(u + 0.09, v + 0.13, u + 0.89, v + 0.65, z + 1.18, z + 1.32, COOP_PAL.stripe);
    b.addBox(u + 0.092, v + 0.132, u + 0.888, v + 0.648, z + 1.32, z + 1.4, COOP_PAL.accent);
    b.addGable(u + 0.06, v + 0.1, u + 0.92, v + 0.68, z + 1.44, 0.6, '#238a6b', COOP_PAL.body, 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.13, u + 0.88, v + 0.65, z + 1.44, 0.6, 'u');
    // Docked quiet co-op electric transfer van facing Main St. north apron
    b.addBox(u + 0.6, v + 0.03, u + 0.84, v + 0.12, z + 0.03, z + 0.34, COOP_PAL.body);
    b.addBox(u + 0.6, v + 0.03, u + 0.84, v + 0.12, z + 0.18, z + 0.26, COOP_PAL.stripe);
    emB.addBox(u + 0.62, v + 0.024, u + 0.82, v + 0.036, z + 0.26, z + 0.32, '#46e2ad');
    info.heightZ = 2.1;
    return;
  }

  // Overnight Freight Toll Plaza (automated semi weigh-in-motion & corporate toll gantries beside bridge)
  if (lot.archetype === 'freight_toll_plaza') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#5a606c');
    // Weigh-in-motion concrete lane strips
    flatB.addGroundQuad(u + 0.12, v + 0.56, u + 0.88, v + 0.82, z + 0.022, '#7d8491');
    // Dark graphite toll control bunker on north side
    b.addBox(u + 0.14, v + 0.14, u + 0.86, v + 0.44, z, z + 1.24, '#2b313e');
    emB.addBox(u + 0.13, v + 0.13, u + 0.87, v + 0.45, z + 0.96, z + 1.12, '#9e54eb');
    // Twin steel overhead toll scanner gantries spanning the weigh lane
    for (const gu of [u + 0.28, u + 0.72]) {
      b.addBox(gu - 0.03, v + 0.5, gu + 0.03, v + 0.56, z, z + 1.72, '#4b5362');
      b.addBox(gu - 0.03, v + 0.84, gu + 0.03, v + 0.9, z, z + 1.72, '#4b5362');
      b.addBox(gu - 0.04, v + 0.48, gu + 0.04, v + 0.92, z + 1.62, z + 1.78, '#343b4a');
      emB.addBox(gu - 0.045, v + 0.56, gu + 0.045, v + 0.84, z + 1.65, z + 1.75, '#58dcf5');
    }
    info.heightZ = 1.84;
    return;
  }

  // Main St. Hand-Craft Row (rent-capped artisan bootmaker, luthier & timber joinery shops)
  if (lot.archetype === 'craft_row') {
    b.facades?.clad('wood', u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.54, '#e3c79e');
    b.facades?.door('north', v + 0.152, u + 0.34, z, 0.16, 0.82, 1);
    b.facades?.door('north', v + 0.152, u + 0.68, z, 0.16, 0.82, 1);
    b.facades?.sign('north', v + 0.152, u + 0.14, u + 0.86, z + 1.18, 'Craft Row');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d8cfbe');
    b.addBox(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.54, '#e3c79e', { noTop: true });
    b.addBox(u + 0.09, v + 0.15, u + 0.91, v + 0.85, z, z + 0.24, '#9e5d3d');
    b.addGable(u + 0.06, v + 0.12, u + 0.94, v + 0.88, z + 1.54, 0.68, '#268468', '#e3c79e', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.15, u + 0.9, v + 0.85, z + 1.54, 0.68, 'u');
    b.addWindowGrid(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z + 0.24, z + 1.06, {
      floors: 1, colsU: 3, colsV: 2, northDoor: true, litChance: dusk > 0.18 ? 0.92 : 0.72, dusk, seed: lot.seed,
    }, emB);
    // Warm striped artisan awnings & sidewalk display bench facing Main Street (north)
    const awCols = ['#d9613f', '#f5ebd6', '#d9613f'];
    for (let i = 0; i < 3; i++) {
      const au = u + 0.14 + i * 0.24;
      b.addQuadRaw(
        [au, (z + 0.96) * Z_SCALE, v + 0.16],
        [au, (z + 0.72) * Z_SCALE, v + 0.03],
        [au + 0.23, (z + 0.72) * Z_SCALE, v + 0.03],
        [au + 0.23, (z + 0.96) * Z_SCALE, v + 0.16],
        awCols[i],
      );
    }
    b.addBox(u + 0.16, v + 0.04, u + 0.44, v + 0.12, z + 0.02, z + 0.26, '#b57842');
    emB.addBox(u + 0.48, v + 0.05, u + 0.54, v + 0.1, z + 0.82, z + 0.92, '#ffd978');
    info.heightZ = 2.28;
    return;
  }

  // Main St. Co-op CNC Craft Studio (hybrid artisan + shared precision mill)
  if (lot.archetype === 'cnc_craft_studio') {
    b.facades?.clad('wood', u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.56, '#dfcfb7');
    b.facades?.door('north', v + 0.152, u + 0.34, z, 0.17, 0.82, 1);
    b.facades?.sign('north', v + 0.152, u + 0.14, u + 0.86, z + 1.24, 'CNC Craft');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d1ccc0');
    b.addBox(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.56, '#dfcfb7');
    b.addBox(u + 0.08, v + 0.14, u + 0.92, v + 0.86, z + 1.56, z + 1.76, '#2e7c8a', { withBottom: true });
    b.addSolarPanel(u + 0.16, v + 0.2, u + 0.84, v + 0.78, z + 1.76);
    emB.addBox(u + 0.5, v + 0.15, u + 0.84, v + 0.175, z + 0.26, z + 1.06, '#7ee0e6');
    info.heightZ = 1.88;
    return;
  }

  // Main St. West Co-op Robot Refurb & Parts Bay
  if (lot.archetype === 'robot_refurb_shop') {
    b.facades?.clad('brick', u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.56, '#e6dac5');
    b.facades?.door('north', v + 0.152, u + 0.28, z, 0.16, 0.82, 1);
    b.facades?.shutter('north', v + 0.152, u + 0.46, u + 0.84, z, 0.96);
    b.facades?.sign('north', v + 0.152, u + 0.14, u + 0.86, z + 1.24, 'Robot Refurb');
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d3cec2');
    // Warm cream-brick workshop hall with emerald & orange co-op livery band and sloped solar roof
    b.addBox(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z, z + 1.56, '#e6dac5', { noTop: true });
    b.addBox(u + 0.09, v + 0.15, u + 0.91, v + 0.85, z + 1.14, z + 1.32, COOP_PAL.stripe);
    b.addBox(u + 0.092, v + 0.152, u + 0.908, v + 0.848, z + 1.32, z + 1.4, COOP_PAL.accent);
    b.addGable(u + 0.06, v + 0.12, u + 0.94, v + 0.88, z + 1.56, 0.64, '#248c6c', '#e6dac5', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.15, u + 0.9, v + 0.85, z + 1.56, 0.64, 'u');
    b.addWindowGrid(u + 0.1, v + 0.16, u + 0.9, v + 0.84, z + 0.22, z + 1.06, {
      floors: 1, colsU: 2, colsV: 2, skipFaces: ['north'], litChance: dusk > 0.18 ? 0.9 : 0.62, dusk, seed: lot.seed,
    }, emB);
    // Open north repair apron with glowing diagnostic bay & docked co-op bot chassis on a lift
    b.addBox(u + 0.5, v + 0.04, u + 0.82, v + 0.14, z + 0.02, z + 0.14, '#7d8a8e');
    b.addBox(u + 0.56, v + 0.055, u + 0.76, v + 0.13, z + 0.14, z + 0.44, COOP_PAL.body);
    b.addBox(u + 0.555, v + 0.05, u + 0.765, v + 0.135, z + 0.3, z + 0.38, COOP_PAL.stripe);
    emB.addBox(u + 0.6, v + 0.042, u + 0.72, v + 0.056, z + 0.34, z + 0.42, '#46e2ad');
    info.heightZ = 2.26;
    return;
  }

  // Vendor Bot Trade-In Showroom (corporate subscription lock-in showroom on Main St. West)
  if (lot.archetype === 'vendor_bot_depot') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#5c616c');
    b.addBox(u + 0.1, v + 0.18, u + 0.9, v + 0.84, z, z + 1.68, '#292f3d');
    b.facades?.clad('metal', u + 0.1, v + 0.18, u + 0.9, v + 0.84, z, z + 1.68, '#292f3d');
    b.addBox(u + 0.08, v + 0.16, u + 0.92, v + 0.86, z + 1.68, z + 1.88, '#1d222e');
    // Glossy violet showroom fascia & illuminated sealed display bays facing Main Street
    emB.addBox(u + 0.085, v + 0.155, u + 0.915, v + 0.185, z + 1.46, z + 1.64, '#9e54eb');
    emB.addBox(u + 0.16, v + 0.168, u + 0.44, v + 0.192, z + 0.24, z + 1.18, '#5bd2f0');
    emB.addBox(u + 0.56, v + 0.168, u + 0.84, v + 0.192, z + 0.24, z + 1.18, '#b673ff');
    // Sealed corporate scrap bin beside the side alley
    b.addBox(u + 0.14, v + 0.05, u + 0.36, v + 0.15, z + 0.02, z + 0.42, '#414857');
    emB.addBox(u + 0.16, v + 0.044, u + 0.34, v + 0.058, z + 0.3, z + 0.36, '#d9534f');
    info.heightZ = 1.94;
    return;
  }

  // Co-op Market Pavilion
  if (lot.archetype === 'coop_market') {
    addPavilionSides(b, u + 0.12, v + 0.16, u + 0.88, v + 0.74, z, 1.55, '#eadcc7', dusk);
    b.facades?.sign('south', v + 0.748, u + 0.18, u + 0.82, z + 1.07, 'Co-op Market');
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#d9d1c1');
    b.addBox(u + 0.12, v + 0.16, u + 0.88, v + 0.74, z, z + 1.55, '#eadcc7', { noTop: true });
    b.addGable(u + 0.08, v + 0.12, u + 0.92, v + 0.78, z + 1.55, 0.78, '#289473', '#eadcc7', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.14, u + 0.9, v + 0.76, z + 1.55, 0.78, 'u');
    const stallCols = ['#e05c43', '#e6a832', '#3588b8'];
    for (let i = 0; i < 3; i++) {
      const su = u + 0.14 + i * 0.25;
      b.addQuadRaw(
        [su, (z + 0.85) * Z_SCALE, v + 0.74],
        [su, (z + 0.62) * Z_SCALE, v + 0.92],
        [su + 0.21, (z + 0.62) * Z_SCALE, v + 0.92],
        [su + 0.21, (z + 0.85) * Z_SCALE, v + 0.74],
        stallCols[i],
      );
      b.addBox(su + 0.02, v + 0.78, su + 0.19, v + 0.89, z + 0.02, z + 0.3, '#c89b62');
    }
    info.heightZ = 2.38;
    return;
  }

  // Chain Strip
  if (lot.archetype === 'chain_strip') {
    addPavilionSides(b, u + 0.08, v + 0.1, u + 0.92, v + 0.58, z, 1.35, '#dcd9d2', dusk);
    flatB.addGroundQuad(u + 0.04, v + 0.56, u + 0.96, v + 0.96, z + 0.015, '#5c6068');
    b.addBox(u + 0.08, v + 0.1, u + 0.92, v + 0.58, z, z + 1.65, '#dcd9d2');
    b.addBox(u + 0.06, v + 0.08, u + 0.94, v + 0.6, z + 1.35, z + 1.78, lot.slotIndex % 2 === 0 ? '#c93838' : '#2d5ea8');
    b.addBox(u + 0.16, v + 0.57, u + 0.84, v + 0.6, z + 0.1, z + 0.95, '#8ec0db');
    info.heightZ = 1.85;
    return;
  }

  // Leave enough room for the shopfronts, including corner locations.
  const diner = /Diner/.test(lot.label);
  const brick = boarded ? '#978a80' : lot.owner === 'coop' ? '#ecd4b5' :
    diner ? '#ec8963' : ['#bc6753', '#d68a5f', '#dfc194', '#bc6754'][lot.slotIndex % 4];
  const h = lot.level >= 4 ? 4.4 : lot.level === 3 ? 3.35 : lot.level === 2 ? (diner ? 2.36 : 2.25) : 1.55;
  const u0 = u + (diner ? 0.047 : 0.13);
  const u1 = u + (diner ? 0.82 : 0.87);
  const v0 = v + (diner ? 0.047 : 0.13);
  const v1 = v + (diner ? 0.83 : 0.87);
  const hasSolar = Boolean(lot.solar && !boarded);
  const hasGreenRoof = Boolean(!hasSolar && lot.level >= 3 && vibrant && !boarded);
  const hasNewsroom = Boolean(lot.newsroom && !boarded);
  const roofMaxV = hasNewsroom ? v1 - 0.21 : v1 - 0.12;

  addGroundBlob(flatB, u0, v0, u1, v1, z);
  b.addBox(u0, v0, u1, v1, z, z + h, brick);
  b.facades?.clad('brick', u0, v0, u1, v1, z, z + h, brick);
  // Decorative parapet cornice
  b.addBox(u0 - 0.025, v0 - 0.025, u1 + 0.025, v1 + 0.025, z + h, z + h + 0.2, '#f5d6a5', { withBottom: true });
  b.addBox(u0 - 0.032, v0 - 0.032, u1 + 0.032, v1 + 0.032, z + h + 0.1, z + h + 0.145, '#a5795c');
  b.addGroundQuad(u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.04, z + h + 0.21, '#78675a');
  if (!hasSolar && !hasGreenRoof) {
    b.addBox(u0 + 0.09, v0 + 0.14, u0 + 0.3, v0 + 0.34, z + h + 0.21, z + h + 0.47, '#b6ada0');
    b.facades?.radiator('south', v0 + 0.345, u0 + 0.1, u0 + 0.29, z + h + 0.25, z + h + 0.44);
    b.addCylinder(u0 + 0.2, v0 + 0.24, 0.07, 0.07, z + h + 0.47, z + h + 0.51, '#576168', 10);
    if (diner) {
      b.addCylinder(u1 - 0.17, v1 - 0.24, 0.026, 0.026, z + h + 0.2, z + h + 0.47, '#8f8c7f');
      b.addCylinder(u1 - 0.17, v1 - 0.24, 0.032, 0.032, z + h + 0.44, z + h + 0.47, '#b6b6af');
    }
  }

  addStorefronts(b, flatB, emB, town, u, v, lot, [u0, v0, u1, v1], z, h, dusk);

  if (hasSolar) {
    b.addSolarPanel(u0 + 0.12, v0 + 0.12, u1 - 0.12, roofMaxV, z + h + 0.21);
  } else if (hasGreenRoof) {
    b.addGroundQuad(u0 + 0.14, v0 + 0.14, u1 - 0.14, hasNewsroom ? v1 - 0.21 : v1 - 0.14, z + h + 0.23, '#59a653');
  }

  // Gazette press marquee
  if (hasNewsroom) {
    const signZ = z + h + 0.22;
    b.addBox(u0 + 0.14, v1 - 0.16, u1 - 0.14, v1 - 0.04, signZ, signZ + 0.48, '#f5efe0');
    emB.addBox(u0 + 0.18, v1 - 0.04, u1 - 0.18, v1 - 0.02, signZ + 0.1, signZ + 0.38, '#1e7a62');
  }
  info.heightZ = h + 0.45;
}

function buildTechPlateauLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info, modeled = false) {
  if (lot.archetype === 'ridge_observatory') {
    info.isSolid = true;
    // Star-gazing terrace & stone plinth overlooking Cedar Valley
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#79a864');
    flatB.addGroundQuad(u + 0.1, v + 0.12, u + 0.9, v + 0.88, z + 0.02, '#cfc8b8');
    addGroundBlob(flatB, u + 0.16, v + 0.16, u + 0.84, v + 0.82, z);
    // Warm cedar & stone cylindrical observatory base
    b.addCylinder(u + 0.5, v + 0.48, 0.34, 0.32, z, z + 0.22, '#9a9387', 12);
    b.addCylinder(u + 0.5, v + 0.48, 0.29, 0.29, z + 0.22, z + 1.18, '#e8dfc9', 12);
    // Emerald & amber co-op trim band + warm entry doorway facing south
    b.addCylinder(u + 0.5, v + 0.48, 0.305, 0.305, z + 1.06, z + 1.2, '#258f70', 12);
    b.addBox(u + 0.42, v + 0.74, u + 0.58, v + 0.82, z + 0.18, z + 0.82, '#6b4a33');
    emB.addBox(u + 0.45, v + 0.79, u + 0.55, v + 0.83, z + 0.5, z + 0.74, dusk > 0.18 ? '#ffcf66' : '#ffe8a8');
    // Stepped white hemispherical observatory dome
    b.addCylinder(u + 0.5, v + 0.48, 0.29, 0.26, z + 1.2, z + 1.48, '#f5f4ee', 14);
    b.addCylinder(u + 0.5, v + 0.48, 0.26, 0.19, z + 1.48, z + 1.78, '#faf9f4', 14);
    b.addCylinder(u + 0.5, v + 0.48, 0.19, 0.09, z + 1.78, z + 2.02, '#ffffff', 12);
    // Dark sky viewing slit & brass telescope barrel angled toward the horizon
    b.addBox(u + 0.45, v + 0.46, u + 0.55, v + 0.76, z + 1.28, z + 1.92, '#222b38');
    b.addBeam([u + 0.5, v + 0.52, z + 1.56], [u + 0.5, v + 0.86, z + 2.08], 0.036, '#c89b44');
    // Small solar bench array & ridge pine
    b.addSolarPanel(u + 0.14, v + 0.72, u + 0.34, v + 0.88, z + 0.24);
    addTree(u + 0.84, z * Z_SCALE, v + 0.82, 0.62, true, lot.seed);
    info.heightZ = 2.15;
    return;
  }

  if (lot.archetype === 'geothermal_vault') {
    info.isSolid = true;
    // Terraced stone & meadow pad tucked into Cedar Ridge bedrock
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#7da867');
    flatB.addGroundQuad(u + 0.08, v + 0.1, u + 0.92, v + 0.9, z + 0.02, '#c8c2b2');
    addGroundBlob(flatB, u + 0.12, v + 0.14, u + 0.88, v + 0.86, z);
    // Low-slung limestone & cedar archive vault hall
    b.addBox(u + 0.12, v + 0.16, u + 0.88, v + 0.66, z, z + 1.08, '#e6dfd0');
    b.addBox(u + 0.11, v + 0.15, u + 0.89, v + 0.67, z + 1.06, z + 1.2, '#259474');
    // Warm glazed science clerestory ribbon overlooking the valley
    emB.addBox(u + 0.18, v + 0.65, u + 0.82, v + 0.68, z + 0.56, z + 0.92, dusk > 0.18 ? '#ffd372' : '#cbe8ec');
    // Recessed oak entrance & rooftop dry-cooling fin bank + solar canopy
    b.addBox(u + 0.42, v + 0.64, u + 0.58, v + 0.71, z, z + 0.52, '#6b4d36');
    b.addBox(u + 0.16, v + 0.2, u + 0.52, v + 0.4, z + 1.2, z + 1.48, '#8fa6ba');
    b.addSolarPanel(u + 0.54, v + 0.18, u + 0.86, v + 0.6, z + 1.22);
    // Twin deep-rock closed-loop geothermal wellheads & copper heat-exchange loops
    b.addCylinder(u + 0.26, v + 0.8, 0.085, 0.075, z, z + 0.68, '#b9783e', 10);
    b.addCylinder(u + 0.74, v + 0.8, 0.085, 0.075, z, z + 0.68, '#b9783e', 10);
    b.addBeam([u + 0.26, v + 0.8, z + 0.62], [u + 0.26, v + 0.64, z + 0.78], 0.028, '#d49a56');
    b.addBeam([u + 0.74, v + 0.8, z + 0.62], [u + 0.74, v + 0.64, z + 0.78], 0.028, '#d49a56');
    addTree(u + 0.12, z * Z_SCALE, v + 0.84, 0.58, true, lot.seed);
    addTree(u + 0.88, z * Z_SCALE, v + 0.84, 0.54, true, lot.seed + 0.3);
    info.heightZ = 1.65;
    return;
  }

  if (lot.archetype === 'geothermal_gas_vault') {
    info.isSolid = true;
    // Industrial concrete pad with dark corporate vault bunker
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#7d818a');
    addGroundBlob(flatB, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z);
    b.addBox(u + 0.1, v + 0.14, u + 0.9, v + 0.68, z, z + 1.48, '#3a414d');
    emB.addBox(u + 0.09, v + 0.13, u + 0.91, v + 0.69, z + 1.12, z + 1.28, '#9b59e6');
    // Twin tall backup gas-turbine exhaust stacks
    b.addCylinder(u + 0.28, v + 0.32, 0.085, 0.07, z + 1.48, z + 2.52, '#5f646d', 10);
    b.addCylinder(u + 0.72, v + 0.32, 0.085, 0.07, z + 1.48, z + 2.66, '#5f646d', 10);
    emB.addCylinder(u + 0.28, v + 0.32, 0.09, 0.09, z + 2.38, z + 2.46, '#eb7b38', 10);
    emB.addCylinder(u + 0.72, v + 0.32, 0.09, 0.09, z + 2.52, z + 2.6, '#eb7b38', 10);
    // Evaporative cooling towers + pale steam caps on south apron
    b.addCylinder(u + 0.32, v + 0.78, 0.15, 0.11, z, z + 1.02, '#c2c8d1', 12);
    b.addCylinder(u + 0.68, v + 0.78, 0.15, 0.11, z, z + 0.92, '#b6bec9', 12);
    b.addCylinder(u + 0.32, v + 0.78, 0.12, 0.15, z + 1.02, z + 1.24, '#e5ebf2', 10);
    b.addCylinder(u + 0.68, v + 0.78, 0.12, 0.15, z + 0.92, z + 1.12, '#e5ebf2', 10);
    info.heightZ = 2.75;
    return;
  }

  if (lot.archetype === 'inference_solar_hub') {
    info.isSolid = true;
    // Cedar Ridge 15 MW closed-loop solar + battery inference hub (shared co-op livery)
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#7ba865');
    flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.02, '#c8c3b6');
    addGroundBlob(flatB, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z);
    // Warm-white modular rack hall with emerald & orange co-op livery bands
    b.addBox(u + 0.1, v + 0.14, u + 0.88, v + 0.66, z, z + 1.48, COOP_PAL.body);
    b.addBox(u + 0.09, v + 0.13, u + 0.89, v + 0.67, z + 1.16, z + 1.34, COOP_PAL.stripe);
    b.addBox(u + 0.092, v + 0.132, u + 0.888, v + 0.668, z + 1.34, z + 1.42, COOP_PAL.accent);
    // Quiet closed-loop rooftop dry-cooler fins + tilted solar canopy
    b.addBox(u + 0.14, v + 0.44, u + 0.48, v + 0.62, z + 1.48, z + 1.76, '#8fa6ba');
    b.addSolarPanel(u + 0.14, v + 0.16, u + 0.86, v + 0.44, z + 1.5);
    b.addSolarPanel(u + 0.52, v + 0.44, u + 0.86, v + 0.64, z + 1.5);
    // Twin grid-scale battery storage pods on the south terrace
    b.addCylinder(u + 0.28, v + 0.8, 0.11, 0.11, z, z + 0.72, '#e2ebe6', 10);
    b.addCylinder(u + 0.56, v + 0.8, 0.11, 0.11, z, z + 0.72, '#e2ebe6', 10);
    b.addCylinder(u + 0.28, v + 0.8, 0.115, 0.115, z + 0.56, z + 0.66, COOP_PAL.stripe, 10);
    b.addCylinder(u + 0.56, v + 0.8, 0.115, 0.115, z + 0.56, z + 0.66, COOP_PAL.stripe, 10);
    emB.addBox(u + 0.74, v + 0.74, u + 0.86, v + 0.86, z + 0.18, z + 0.52, '#4ce2ad');
    info.heightZ = 1.85;
    return;
  }

  if (lot.archetype === 'inference_evap_hub') {
    info.isSolid = true;
    // Cedar Ridge 15 MW evaporative river-cooled grid-power inference annex (corporate livery)
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#7b808a');
    addGroundBlob(flatB, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z);
    b.addBox(u + 0.09, v + 0.12, u + 0.9, v + 0.68, z, z + 1.72, '#353c4a');
    emB.addBox(u + 0.082, v + 0.112, u + 0.908, v + 0.688, z + 1.32, z + 1.5, '#9d56eb');
    // Twin rooftop evaporative cooling towers (steam emitted by agents.js via lot.cooling === 'river')
    b.addBox(u + 0.16, v + 0.2, u + 0.48, v + 0.56, z + 1.72, z + 2.38, '#cfd5de');
    b.addBox(u + 0.54, v + 0.22, u + 0.84, v + 0.56, z + 1.72, z + 2.26, '#c1c8d3');
    // High-voltage grid substation transformer bus & river water intake pipe on south apron
    b.addBox(u + 0.16, v + 0.74, u + 0.52, v + 0.88, z, z + 0.68, '#5a6370');
    b.addCylinder(u + 0.24, v + 0.81, 0.032, 0.022, z + 0.68, z + 1.06, '#d9dfe6', 6);
    b.addCylinder(u + 0.42, v + 0.81, 0.032, 0.022, z + 0.68, z + 1.06, '#d9dfe6', 6);
    b.addBeam([u + 0.72, v + 0.66, z + 1.75], [u + 0.72, v + 0.92, z + 0.14], 0.034, '#7f98ad');
    info.heightZ = 2.45;
    return;
  }

  if (lot.archetype === 'district_heat_hub') {
    info.isSolid = true;
    // Cedar Ridge East 20 MW Materials-AI District-Heat Hall (closed-loop solar + batteries + copper heat pipes)
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#79a864');
    flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.02, '#cec8ba');
    addGroundBlob(flatB, u + 0.1, v + 0.1, u + 0.9, v + 0.86, z);
    // Warm-white compute hall with emerald & copper district-heat trim
    b.addBox(u + 0.1, v + 0.12, u + 0.88, v + 0.68, z, z + 1.62, COOP_PAL.body);
    b.addBox(u + 0.09, v + 0.11, u + 0.89, v + 0.69, z + 1.24, z + 1.44, COOP_PAL.stripe);
    b.addBox(u + 0.092, v + 0.112, u + 0.888, v + 0.688, z + 1.44, z + 1.54, '#d97b38');
    // Rooftop solar canopy + closed-loop dry radiator bank
    b.addSolarPanel(u + 0.14, v + 0.15, u + 0.84, v + 0.44, z + 1.64);
    b.addBox(u + 0.16, v + 0.48, u + 0.82, v + 0.65, z + 1.62, z + 1.92, '#8fa6ba');
    // Insulated copper thermal-buffer tank & twin district-heat feeder pipes heading south toward town
    b.addCylinder(u + 0.3, v + 0.82, 0.13, 0.13, z, z + 0.98, '#d48248', 10);
    b.addCylinder(u + 0.3, v + 0.82, 0.135, 0.135, z + 0.72, z + 0.84, COOP_PAL.stripe, 10);
    b.addBeam([u + 0.42, v + 0.68, z + 0.56], [u + 0.68, v + 0.94, z + 0.24], 0.036, '#c97136');
    b.addBeam([u + 0.54, v + 0.68, z + 0.56], [u + 0.8, v + 0.94, z + 0.24], 0.036, '#e09652');
    emB.addBox(u + 0.66, v + 0.74, u + 0.84, v + 0.84, z + 0.22, z + 0.54, '#ffbe66');
    info.heightZ = 1.98;
    return;
  }

  if (lot.archetype === 'evap_materials_annex') {
    info.isSolid = true;
    // Cedar Ridge East 20 MW Evaporative Materials-AI Annex (corporate graphite hall + twin steam towers + gas stacks)
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#787d87');
    addGroundBlob(flatB, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z);
    b.addBox(u + 0.09, v + 0.12, u + 0.91, v + 0.74, z, z + 1.82, '#323846');
    emB.addBox(u + 0.082, v + 0.112, u + 0.918, v + 0.748, z + 1.38, z + 1.58, '#a052eb');
    // Evaporative cooling tower pair (steam emitted via lot.cooling === 'river') + twin gas peaker stacks (smoke via lot.power === 'gas')
    b.addBox(u + 0.14, v + 0.42, u + 0.48, v + 0.7, z + 1.82, z + 2.48, '#ced4dd');
    b.addBox(u + 0.54, v + 0.44, u + 0.86, v + 0.7, z + 1.82, z + 2.38, '#bfc6d1');
    b.addCylinder(u + 0.28, v + 0.26, 0.075, 0.065, z + 1.82, z + 2.74, '#606570', 8);
    b.addCylinder(u + 0.62, v + 0.26, 0.075, 0.065, z + 1.82, z + 2.82, '#606570', 8);
    // River water supply pipe down south wall
    b.addBeam([u + 0.32, v + 0.72, z + 1.84], [u + 0.32, v + 0.93, z + 0.14], 0.036, '#7f98ad');
    info.heightZ = 2.88;
    return;
  }

  if (lot.level === 0) {
    addTree(u + 0.35, z * Z_SCALE, v + 0.35, 0.82, true, lot.seed);
    addTree(u + 0.72, z * Z_SCALE, v + 0.68, 0.74, true, lot.seed + 0.2);
    info.isSolid = false;
    info.heightZ = 1.4;
    return;
  }

  info.isSolid = true;
  const isShared = lot.owner === 'shared' || lot.owner === 'coop';
  const bodyCol = isShared ? '#ebe5d8' : '#3b4250';
  const accentCol = isShared ? '#25a87e' : '#b25cff';
  const h = lot.level >= 3 ? 2.45 : 1.85;

  if (!modeled) {
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#8a8d94');
    addGroundBlob(flatB, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z);

    // Main server hall body with louver ribs
    b.addBox(u + 0.08, v + 0.1, u + 0.92, v + 0.88, z, z + h, bodyCol);
    b.facades?.clad('metal', u + 0.08, v + 0.1, u + 0.92, v + 0.88, z, z + h, bodyCol);
    // Loading shutter, service entrance and three banks of intake louvers.
    b.facades?.shutter('south', v + 0.887, u + 0.48, u + 0.82, z, 0.9);
    b.facades?.door('south', v + 0.888, u + 0.215, z, 0.15, 0.76, isShared ? 1 : 2);
    b.facades?.radiator('east', u + 0.927, v + 0.18, v + 0.8, z + 0.27, z + h - 0.66);
    b.facades?.radiator('west', u + 0.073, v + 0.18, v + 0.8, z + 0.27, z + h - 0.66);
    b.facades?.radiator('north', v + 0.093, u + 0.2, u + 0.8, z + 0.27, z + h - 0.66);
    for (const x of [u + 0.41, u + 0.865]) {
      b.addCylinder(x, v + 0.94, 0.013, 0.013, z + 0.02, z + 0.24, '#f8c947', 5);
    }
    // Crisp corporate/co-op livery accent band wrapping all 4 walls
    emB.addBox(u + 0.072, v + 0.092, u + 0.928, v + 0.888, z + h - 0.46, z + h - 0.28, accentCol);
    if (isShared) {
      // Orange co-op safety accent stripe
      b.addBox(u + 0.074, v + 0.094, u + 0.926, v + 0.886, z + h - 0.26, z + h - 0.18, '#eb8634');
    }
  }

  // Rooftop power units
  if (lot.power === 'solar') {
    const solarMaxV = lot.cooling === 'river' || lot.cooling === 'closed' ? v + 0.46 : v + 0.8;
    b.addSolarPanel(u + 0.14, v + 0.16, u + 0.86, solarMaxV, z + h);
  } else if (lot.power === 'gas') {
    b.addCylinder(u + 0.34, v + 0.33, 0.08, 0.07, z + h, z + h + 0.9, '#686b73', 8);
    b.addCylinder(u + 0.65, v + 0.33, 0.08, 0.07, z + h, z + h + 1.0, '#686b73', 8);
  }

  // Rooftop cooling units & river pipes
  if (lot.cooling === 'river') {
    b.addBox(u + 0.18, v + 0.52, u + 0.52, v + 0.8, z + h, z + h + 0.72, '#cfd4dc');
    b.addBox(u + 0.58, v + 0.54, u + 0.84, v + 0.78, z + h, z + h + 0.56, '#bfc6d0');
    b.facades?.radiator('south', v + 0.805, u + 0.2, u + 0.5, z + h + 0.26, z + h + 0.64);
    b.facades?.radiator('south', v + 0.785, u + 0.6, u + 0.82, z + h + 0.13, z + h + 0.48);
    // River cooling intake pipe running down side wall
    b.addBeam([u + 0.36, v + 0.82, z + h + 0.2], [u + 0.36, v + 0.94, z + 0.15], 0.03, '#8da4b8');
  } else if (lot.cooling === 'closed') {
    b.addBox(u + 0.16, v + 0.54, u + 0.84, v + 0.76, z + h, z + h + 0.34, '#8fa6ba');
    b.facades?.radiator('south', v + 0.765, u + 0.18, u + 0.82, z + h + 0.05, z + h + 0.29);
  }

  // Vegetated earth acoustic berm + buffer trees along town-facing ridge edges
  if (lot.noiseCapped) {
    if (lot.slotIndex >= 3) {
      b.addBox(u + 0.04, v + 0.89, u + 0.96, v + 0.99, z, z + 0.44, '#5a944d');
      addTree(u + 0.3, (z + 0.32) * Z_SCALE, v + 0.94, 0.48, true, lot.seed);
      addTree(u + 0.72, (z + 0.32) * Z_SCALE, v + 0.94, 0.46, true, lot.seed + 0.3);
    }
    if (lot.slotIndex === 2 || lot.slotIndex === 5) {
      b.addBox(u + 0.9, v + 0.05, u + 0.99, v + 0.95, z, z + 0.44, '#5a944d');
    }
  }
  info.heightZ = h + 1.0;
}

function buildEnergySiteLot(b, flatB, emB, u, v, z, lot, info) {
  info.isSolid = true;
  if (lot.archetype === 'research_solar_hub') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#7db268');
    flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.02, '#d5d0c3');
    // Clean white & emerald closed-loop research compute hall on north half with sloped solar roof
    b.addBox(u + 0.1, v + 0.12, u + 0.68, v + 0.64, z + 0.02, z + 1.44, COOP_PAL.body, { noTop: true });
    b.addGable(u + 0.07, v + 0.09, u + 0.71, v + 0.67, z + 1.44, 0.56, COOP_PAL.stripe, COOP_PAL.body, 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.12, u + 0.68, v + 0.64, z + 1.44, 0.56, 'u');
    emB.addBox(u + 0.14, v + 0.635, u + 0.64, v + 0.655, z + 1.06, z + 1.24, '#46e2ad');
    // Cylindrical closed-loop rainwater cooling cistern on east flank with glowing cyan water band
    b.addCylinder(u + 0.82, v + 0.34, 0.12, 0.12, z + 0.02, z + 1.38, '#d4e2e6', 10);
    emB.addCylinder(u + 0.82, v + 0.34, 0.126, 0.126, z + 0.76, z + 0.92, '#4ccfe0', 10);
    b.addCylinder(u + 0.82, v + 0.34, 0.125, 0.04, z + 1.38, z + 1.56, COOP_PAL.stripe, 10);
    // Copper cooling pipe connecting cistern to hall
    b.addBeam([u + 0.72, v + 0.34, z + 0.84], [u + 0.64, v + 0.34, z + 0.84], 0.025, COOP_PAL.accent);
    // Iron-air battery storage cabinets along south edge
    b.addBox(u + 0.12, v + 0.74, u + 0.46, v + 0.9, z + 0.02, z + 0.72, '#eef2eb');
    emB.addBox(u + 0.16, v + 0.895, u + 0.42, v + 0.91, z + 0.42, z + 0.56, '#36d6a0');
    b.addBox(u + 0.54, v + 0.74, u + 0.88, v + 0.9, z + 0.02, z + 0.72, '#eef2eb');
    emB.addBox(u + 0.58, v + 0.895, u + 0.84, v + 0.91, z + 0.42, z + 0.56, '#36d6a0');
    info.heightZ = 2.08;
    return;
  }

  if (lot.archetype === 'evap_research_annex') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#777b85');
    // Dark graphite corporate compute hall with Keystone violet accent band
    b.addBox(u + 0.1, v + 0.14, u + 0.88, v + 0.58, z + 0.02, z + 1.62, '#2d3340');
    b.facades?.clad('metal', u + 0.1, v + 0.14, u + 0.88, v + 0.58, z + 0.02, z + 1.62, '#2d3340');
    emB.addBox(u + 0.095, v + 0.135, u + 0.885, v + 0.585, z + 1.24, z + 1.42, '#9f52eb');
    // Twin flared evaporative cooling towers on south apron
    for (const tu of [u + 0.28, u + 0.56]) {
      b.addCylinder(tu, v + 0.76, 0.13, 0.095, z + 0.02, z + 1.32, '#8d949e', 10);
      b.addCylinder(tu, v + 0.76, 0.095, 0.115, z + 1.32, z + 1.88, '#a6adb8', 10);
      emB.addCylinder(tu, v + 0.76, 0.095, 0.095, z + 1.86, z + 1.93, '#d7e3eb', 8);
    }
    // Gas peaker exhaust stack on southeast corner
    b.addCylinder(u + 0.82, v + 0.78, 0.068, 0.055, z + 0.02, z + 2.48, '#b54c3e', 8);
    b.addCylinder(u + 0.82, v + 0.78, 0.072, 0.06, z + 2.1, z + 2.28, '#e3d5c5', 8);
    info.heightZ = 2.52;
    return;
  }

  if (lot.archetype === 'battery_dome') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#7eb067');
    flatB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, z + 0.02, '#cec9bc');
    const cu = u + 0.5;
    const cv = v + 0.48;
    // Stepped circular iron-air seasonal storage dome in warm cream, emerald & copper trim
    b.addCylinder(cu, cv, 0.36, 0.36, z + 0.02, z + 0.32, '#8b969c', 12);
    b.addCylinder(cu, cv, 0.34, 0.31, z + 0.32, z + 1.15, COOP_PAL.body, 12);
    emB.addCylinder(cu, cv, 0.346, 0.336, z + 0.56, z + 0.72, '#3ce0a8', 12);
    b.addCylinder(cu, cv, 0.31, 0.22, z + 1.15, z + 1.68, COOP_PAL.stripe, 12);
    b.addCylinder(cu, cv, 0.22, 0.08, z + 1.68, z + 1.98, '#dfe8e3', 12);
    emB.addCylinder(cu, cv, 0.09, 0.04, z + 1.98, z + 2.1, '#7cf2c8', 8);
    // Copper co-op busbar ribs & inverter shed
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      b.addBeam(
        [cu + Math.cos(a) * 0.34, cv + Math.sin(a) * 0.34, z + 0.32],
        [cu + Math.cos(a) * 0.2, cv + Math.sin(a) * 0.2, z + 1.68],
        0.016,
        COOP_PAL.accent,
      );
    }
    b.addBox(u + 0.14, v + 0.72, u + 0.42, v + 0.9, z + 0.02, z + 0.58, '#eef2eb');
    b.addSolarPanel(u + 0.14, v + 0.72, u + 0.42, v + 0.9, z + 0.58);
    info.heightZ = 2.15;
    return;
  }

  if (lot.archetype === 'corp_battery_yard') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#7d818a');
    // Dark graphite utility battery containers with violet strips & peak-rate transformer gantry
    b.addBox(u + 0.1, v + 0.14, u + 0.88, v + 0.42, z + 0.02, z + 1.05, '#2d3340');
    emB.addBox(u + 0.12, v + 0.13, u + 0.86, v + 0.43, z + 0.74, z + 0.88, '#9f52eb');
    b.addBox(u + 0.1, v + 0.52, u + 0.62, v + 0.84, z + 0.02, z + 1.05, '#2d3340');
    emB.addBox(u + 0.12, v + 0.51, u + 0.6, v + 0.85, z + 0.74, z + 0.88, '#9f52eb');
    // Steel utility gantry & amber tariff beacon
    b.addBox(u + 0.72, v + 0.54, u + 0.88, v + 0.82, z + 0.02, z + 1.85, '#4b5362');
    emB.addBox(u + 0.75, v + 0.62, u + 0.85, v + 0.74, z + 1.85, z + 2.0, '#f5a83b');
    info.heightZ = 2.05;
    return;
  }

  if (lot.archetype === 'solar_interconnect') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#83b068');
    // North solar row matching the adjacent microgrid
    b.addBox(u + 0.2, v + 0.24, u + 0.24, v + 0.28, z, z + 0.26, '#6d7882');
    b.addBox(u + 0.76, v + 0.24, u + 0.8, v + 0.28, z, z + 0.26, '#6d7882');
    b.addSolarPanel(u + 0.1, v + 0.12, u + 0.9, v + 0.4, z + 0.24);
    // Concrete regional interconnect substation pad on south half
    flatB.addGroundQuad(u + 0.1, v + 0.48, u + 0.9, v + 0.92, z + 0.02, '#c4c9cc');
    const isSolidarity = lot.gridExport === 'solidarity';
    const accent = isSolidarity ? '#25a87e' : '#e0952b';
    const glow = isSolidarity ? '#46e2ad' : '#ffd166';
    // Step-up transformer bus & ceramic insulator bushings
    b.addBox(u + 0.14, v + 0.56, u + 0.4, v + 0.84, z + 0.02, z + 0.72, '#dde3e6');
    b.addBox(u + 0.13, v + 0.55, u + 0.41, v + 0.85, z + 0.58, z + 0.72, accent);
    for (const bv of [0.62, 0.7, 0.78]) {
      b.addCylinder(u + 0.27, v + bv, 0.022, 0.018, z + 0.72, z + 0.98, '#8d9aa6', 6);
    }
    // Tapered steel lattice HVDC transmission pylon + cross-arms
    const pu = u + 0.66;
    const pv = v + 0.7;
    const topZ = z + 2.3;
    for (const [du, dv] of [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]]) {
      b.addBeam([pu + du, pv + dv, z + 0.02], [pu + du * 0.24, pv + dv * 0.24, topZ], 0.016, '#6f7c87');
    }
    // Cross-arms & overhead conductors linking transformer to regional lines
    b.addBeam([pu - 0.24, pv, z + 1.56], [pu + 0.24, pv, z + 1.56], 0.018, '#7e8c97');
    b.addBeam([pu - 0.18, pv, z + 1.98], [pu + 0.18, pv, z + 1.98], 0.016, '#7e8c97');
    b.addBeam([u + 0.27, v + 0.7, z + 0.96], [pu - 0.2, pv, z + 1.54], 0.009, '#394652');
    b.addBeam([pu - 0.2, pv, z + 1.54], [pu - 0.24, v + 0.98, z + 1.28], 0.008, '#394652');
    b.addBeam([pu + 0.2, pv, z + 1.54], [pu + 0.24, v + 0.98, z + 1.28], 0.008, '#394652');
    // Glowing status beacon at pylon crown (emerald mutual-aid vs amber commercial export)
    emB.addBox(pu - 0.045, pv - 0.045, pu + 0.045, pv + 0.045, topZ, topZ + 0.14, glow);
    info.heightZ = 2.48;
    return;
  }

  if (lot.archetype === 'solar_field') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#87b36a');
    if (lot.slotIndex === 2) {
      flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.02, '#c5c9cc');
      b.addBox(u + 0.14, v + 0.18, u + 0.86, v + 0.44, z + 0.02, z + 0.95, '#eef3f5');
      emB.addBox(u + 0.2, v + 0.17, u + 0.78, v + 0.45, z + 0.6, z + 0.75, '#2cc98d');
      b.addBox(u + 0.14, v + 0.54, u + 0.86, v + 0.8, z + 0.02, z + 0.95, '#eef3f5');
      emB.addBox(u + 0.2, v + 0.53, u + 0.78, v + 0.81, z + 0.6, z + 0.75, '#2cc98d');
      info.heightZ = 1.0;
    } else {
      for (const pv of [0.16, 0.56]) {
        b.addBox(u + 0.2, v + pv + 0.12, u + 0.24, v + pv + 0.16, z, z + 0.26, '#6d7882');
        b.addBox(u + 0.76, v + pv + 0.12, u + 0.8, v + pv + 0.16, z, z + 0.26, '#6d7882');
        b.addSolarPanel(u + 0.1, v + pv, u + 0.9, v + pv + 0.3, z + 0.24);
      }
      info.heightZ = 0.5;
    }
    return;
  }

  if (lot.archetype === 'diesel_yard') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#757578');
    b.addBox(u + 0.12, v + 0.16, u + 0.86, v + 0.46, z, z + 0.95, '#d9a42b');
    b.addCylinder(u + 0.71, v + 0.28, 0.055, 0.05, z + 0.95, z + 1.85, '#3b3c40', 6);
    b.addBox(u + 0.12, v + 0.54, u + 0.86, v + 0.84, z, z + 0.95, '#c79222');
    b.addCylinder(u + 0.71, v + 0.66, 0.055, 0.05, z + 0.95, z + 1.85, '#3b3c40', 6);
    info.heightZ = 1.9;
    return;
  }

  if (lot.archetype === 'gas_peaker') {
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#87888c');
    b.addBox(u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, z + 1.35, '#7c818a');
    b.addCylinder(u + 0.67, v + 0.33, 0.085, 0.07, z + 1.35, z + 2.55, '#b84c3e', 8);
    info.heightZ = 2.6;
  }
}

function buildCoopSiteLot(b, flatB, emB, u, v, z, lot, dusk, info) {
  info.isSolid = true;
  if (lot.archetype === 'bot_library') {
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#d4d0c2');
    flatB.addGroundQuad(u + 0.1, v + 0.64, u + 0.9, v + 0.93, z + 0.02, '#b8c4bc');
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.64, z, z + 1.38, '#e8dcc7', { noTop: true });
    b.addGable(u + 0.06, v + 0.08, u + 0.94, v + 0.68, z + 1.38, 0.62, '#249470', '#e8dcc7', 'u');
    b.addSlopedSolarPanel(u + 0.09, v + 0.1, u + 0.91, v + 0.66, z + 1.38, 0.62, 'u');
    b.facades?.clad('wood', u + 0.1, v + 0.12, u + 0.9, v + 0.64, z, z + 1.38, '#e8dcc7');
    b.facades?.sign('south', v + 0.648, u + 0.16, u + 0.84, z + 0.97, 'Bot Library');
    b.addWindowGrid(u + 0.1, v + 0.12, u + 0.9, v + 0.64, z + 0.18, z + 1.22, {
      floors: 1, colsU: 3, colsV: 2, skipFaces: ['south'], dusk, seed: lot.seed,
    }, emB);
    // 3 open lending bays
    const bayDst = dusk > 0.2 ? emB : b;
    for (let i = 0; i < 3; i++) {
      const bu = u + 0.15 + i * 0.24;
      bayDst.addBox(bu, v + 0.63, bu + 0.19, v + 0.655, z + 0.04, z + 0.84, dusk > 0.2 ? '#f7d883' : '#354952');
    }
    // Charging pads & docked bots out front
    const botCols = ['#29b885', '#e3a030', '#3d99c7'];
    for (let i = 0; i < 3; i++) {
      const bu = u + 0.19 + i * 0.25;
      flatB.addGroundQuad(bu - 0.02, v + 0.72, bu + 0.14, v + 0.88, z + 0.026, '#2cc98d');
      b.addBox(bu, v + 0.74, bu + 0.12, v + 0.86, z + 0.03, z + 0.36, botCols[i]);
    }
    info.heightZ = 2.05;
    return;
  }

  if (lot.archetype === 'coop_commons' || lot.archetype === 'coop_annex') {
    const exchange = lot.label === 'Valley AI Exchange' || lot.label === 'Cedar Cloud Exchange';
    const leased = exchange && lot.owner === 'keystone';
    const trim = leased ? '#385477' : '#269e78';
    const h = lot.archetype === 'coop_commons' ? (lot.level >= 3 ? 2.7 : 2.05) : 1.55;
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#d4d0c2');
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.86, z, z + h, lot.archetype === 'coop_commons' ? '#ede6d8' : '#d6c4b0');
    b.addBox(u + 0.08, v + 0.1, u + 0.92, v + 0.88, z + h, z + h + 0.26, trim);
    b.facades?.clad('brick', u + 0.1, v + 0.12, u + 0.9, v + 0.86, z, z + h, lot.archetype === 'coop_commons' ? '#ede6d8' : '#d6c4b0');
    b.facades?.door('north', v + 0.11, u + 0.5, z, 0.18, 0.78, 1);
    b.facades?.sign('north', v + 0.095, u + 0.15, u + 0.85, z + h - 0.01, exchange ? lot.label : lot.archetype === 'coop_commons' ? 'Co-op Compute' : 'Library Annex');
    if (exchange) {
      // A louvered cooling gallery and illuminated entry canopy distinguish
      // the wholesale racks from the community computer lab next door.
      b.addBox(u + .32, v + .045, u + .68, v + .13, z + .81, z + .88, trim);
      for (const x of [.16, .26, .74, .84]) {
        b.addBox(u + x - .012, v + .095, u + x + .012, v + .13, z, z + h, trim);
      }
      for (const y of [.22, .42, .62]) {
        b.addBox(u + .885, v + y, u + .966, v + y + .16, z + .04, z + .97, '#516577');
        for (let i = 0; i < 6; i++) {
          b.addBox(u + .965, v + y, u + .972, v + y + .16, z + .16 + i * .13, z + .19 + i * .13, '#b1bebd');
        }
        emB.addBox(u + .966, v + y + .02, u + .972, v + y + .13, z + .88, z + .92, leased ? '#72c0ff' : '#74f1bb');
      }
    }
    b.addWindowGrid(u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 0.2, z + h - 0.15, {
      floors: 2, colsU: 3, colsV: 2, northDoor: true, litChance: dusk > 0.2 ? 0.9 : 0.6, dusk, seed: lot.seed,
    }, emB);
    if (lot.solar) {
      b.addSolarPanel(u + 0.18, v + 0.2, u + 0.82, v + 0.78, z + h + 0.26);
    }
    info.heightZ = h + 0.35;
    return;
  }

  const boarded = lot.condition === 'boarded';
  flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.012, boarded ? '#8f8876' : '#aba495');
  b.addBox(u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, z + 1.15, boarded ? '#7e6c63' : '#9c5b48', { noTop: true });
  b.addGable(u + 0.14, v + 0.18, u + 0.86, v + 0.82, z + 1.15, 0.55, '#595550', '#9c5b48', 'u');
  b.facades?.clad('brick', u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, z + 1.15, boarded ? '#7e6c63' : '#9c5b48');
  b.facades?.shingles(u + 0.14, v + 0.18, u + 0.86, v + 0.82, z + 1.15, 0.55, '#595550', 'u');
  for (const x of [u + 0.14, u + 0.86]) {
    for (const d of [0.18, 0.82]) b.addBeam([x, v + d, z + 1.15], [x, v + 0.5, z + 1.7], 0.013, '#b29875');
    b.addBeam([x, v + 0.18, z + 1.15], [x, v + 0.82, z + 1.15], 0.014, '#b29875');
    b.facades?.shutter(x > u + 0.5 ? 'east' : 'west', x + (x > u + 0.5 ? 0.003 : -0.003), v + 0.43, v + 0.57, z + 1.235, 0.238, true);
  }
  b.facades?.shutter('north', v + 0.191, u + 0.25, u + 0.75, z, 0.78);
  b.facades?.sign('north', v + 0.19, u + 0.2, u + 0.8, z + 0.81, lot.slotIndex ? 'Freight' : 'Cedar Valley Rail');
  b.addWindowGrid(u + 0.16, v + 0.2, u + 0.84, v + 0.8, z + 0.15, z + 1.03, {
    floors: 1, colsU: 3, colsV: 2, boarded, skipFaces: ['north'], dusk, litChance: 0,
  }, emB);
  if (boarded) {
    b.addBeam([u + 0.3, v + 0.81, z + 0.1], [u + 0.7, v + 0.81, z + 0.85], 0.016, '#3d2c1e');
    b.addBeam([u + 0.7, v + 0.81, z + 0.1], [u + 0.3, v + 0.81, z + 0.85], 0.016, '#3d2c1e');
  }
  info.heightZ = 1.75;
}

function buildDepotLot(b, flatB, emB, u, v, z, lot, info) {
  const boarded = lot.condition === 'boarded';
  info.isSolid = true;
  flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#9c9a92');

  if (lot.archetype === 'robot_coop') {
    b.facades?.clad('metal', u + 0.1, v + 0.12, u + 0.9, v + 0.74, z, z + 1.65, '#dfd9cb');
    b.facades?.shutter('north', v + 0.113, u + 0.18, u + 0.82, z, 1.02);
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.74, z, z + 1.65, '#dfd9cb');
    b.addBox(u + 0.08, v + 0.1, u + 0.92, v + 0.76, z + 1.65, z + 1.9, '#289c78');
    b.addBox(u + 0.2, v + 0.73, u + 0.45, v + 0.76, z, z + 0.92, '#313f47');
    b.addBox(u + 0.55, v + 0.73, u + 0.8, v + 0.76, z, z + 0.92, '#313f47');
    b.addBox(u + 0.34, v + 0.8, u + 0.52, v + 0.92, z, z + 0.38, '#e3a030');
    if (lot.solar) b.addSolarPanel(u + 0.18, v + 0.18, u + 0.82, v + 0.68, z + 1.9);
    info.heightZ = 2.0;
    return;
  }

  if (lot.archetype === 'makers_guild') {
    addPavilionSides(b, u + 0.12, v + 0.14, u + 0.88, v + 0.8, z, 1.4, '#c27150', 0);
    b.facades?.shutter('south', v + 0.806, u + 0.26, u + 0.74, z, 0.88);
    b.facades?.sign('north', v + 0.133, u + 0.18, u + 0.82, z + 1.02, 'Makers Guild');
    b.addBox(u + 0.12, v + 0.14, u + 0.88, v + 0.8, z, z + 1.4, '#c27150', { noTop: true });
    b.addGable(u + 0.1, v + 0.12, u + 0.9, v + 0.82, z + 1.4, 0.65, '#467a69', '#c27150', 'u');
    b.addSlopedSolarPanel(u + 0.12, v + 0.14, u + 0.88, v + 0.8, z + 1.4, 0.65, 'u');
    info.heightZ = 2.1;
    return;
  }

  if (lot.archetype === 'lights_out_factory') {
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.015, '#686d76');
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.8, z, z + 1.8, '#4e5563');
    b.facades?.shutter('north', v + 0.113, u + 0.18, u + 0.82, z, 1.02);
    b.facades?.radiator('south', v + 0.807, u + 0.18, u + 0.82, z + 0.24, z + 1.19);
    b.addBox(u + 0.16, v + 0.22, u + 0.44, v + 0.46, z + 1.8, z + 2.15, '#6c7482');
    emB.addBox(u + 0.095, v + 0.115, u + 0.905, v + 0.805, z + 1.38, z + 1.5, '#58b8e6');
    b.addBeam([u + 0.08, v + 0.92, z + 0.22], [u + 0.92, v + 0.92, z + 0.22], 0.012, '#9ca4b0');
    info.heightZ = 2.2;
    return;
  }

  if (lot.archetype === 'corp_warehouse') {
    b.facades?.clad('metal', u + 0.06, v + 0.08, u + 0.94, v + 0.86, z, z + 1.75, '#737882');
    b.facades?.shutter('north', v + 0.073, u + 0.18, u + 0.82, z, 1.02);
    b.addBox(u + 0.06, v + 0.08, u + 0.94, v + 0.86, z, z + 1.75, '#737882');
    b.addBox(u + 0.14, v + 0.85, u + 0.36, v + 0.875, z, z + 0.72, '#383c42');
    b.addBox(u + 0.62, v + 0.85, u + 0.84, v + 0.875, z, z + 0.72, '#383c42');
    info.heightZ = 1.8;
    return;
  }

  if (lot.archetype === 'robot_corp') {
    b.facades?.shutter('north', v + 0.113, u + 0.18, u + 0.82, z, 1.02);
    b.facades?.radiator('south', v + 0.767, u + 0.18, u + 0.82, z + 0.24, z + 1.19);
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.76, z, z + 1.7, '#454a57');
    emB.addBox(u + 0.095, v + 0.115, u + 0.905, v + 0.765, z + 1.3, z + 1.48, '#a653f5');
    b.addBox(u + 0.58, v + 0.8, u + 0.74, v + 0.92, z, z + 0.36, '#8b4be0');
    info.heightZ = 1.75;
    return;
  }

  // Starter freight depot
  b.addBox(u + 0.14, v + 0.18, u + 0.86, v + 0.78, z, z + 1.25, boarded ? '#7b756d' : '#a88f76', { noTop: true });
  b.addGable(u + 0.1, v + 0.14, u + 0.9, v + 0.82, z + 1.25, 0.65, '#416076', '#dba56a', 'u');
  b.facades?.clad('metal', u + 0.14, v + 0.18, u + 0.86, v + 0.78, z, z + 1.25, boarded ? '#7b756d' : '#bba184');
  b.facades?.sign('north', v + 0.174, u + 0.16, u + 0.84, z + 0.9, lot.slotIndex ? 'Repairs' : 'Machine Shop');
  b.facades?.door('north', v + 0.173, u + 0.5, z, 0.16, 0.81, 2);
  b.addWindowGrid(u + 0.14, v + 0.18, u + 0.86, v + 0.78, z + 0.16, z + 0.98, {
    floors: 1, colsU: 3, colsV: 2, northDoor: true, boarded, skipFaces: ['south'],
  }, emB);
  for (const a of [u + 0.22, u + 0.56]) {
    b.facades?.shutter('south', v + 0.8, a, a + 0.22, z, 0.92);
    b.addBox(a, v + 0.77, a + 0.22, v + 0.795, z, z + 0.92, '#354452');
  }
  if (boarded) {
    b.addBeam([u + 0.25, v + 0.8, z + 0.15], [u + 0.75, v + 0.8, z + 0.9], 0.016, '#3c2c1f');
  }
  info.heightZ = 1.95;
}

// Each dial lives in its own local plane. Hand lengths and hour markers stay
// identical on all four sides, including the back of the clock seen from Oak.
function addTowerClocks(b, emB, x, v, y, dusk) {
  for (const [dx, dv] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const point = (across, up, out) => [x + dv * across + dx * out, y + up, v - dx * across + dv * out];
    const circle = (radius, angle, out) => point(Math.cos(angle) * radius, Math.sin(angle) * radius, out);
    for (const [r, out, color] of [[0.146, 0.206, '#273e49'], [0.133, 0.21, '#db9351'], [0.122, 0.214, dusk > 0.2 ? '#ffdf88' : '#fff4d6']]) {
      for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        emB.addTriRaw(point(0, 0, out), circle(r, a, out), circle(r, a + Math.PI / 12, out), color);
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const inner = i % 3 === 0 ? 0.085 : 0.098;
      emB.addQuadRaw(circle(inner, a - 0.04, 0.216), circle(0.113, a - 0.04, 0.216),
        circle(0.113, a + 0.04, 0.216), circle(inner, a + 0.04, 0.216), '#795030');
    }
    for (const [angle, length] of [[2.54, 0.066], [0.52, 0.096]]) {
      emB.addTriRaw(circle(0.011, angle - Math.PI / 2, 0.22), circle(length, angle, 0.22),
        circle(0.011, angle + Math.PI / 2, 0.22), '#203840');
    }
    b.addBox(x + dx * 0.221 - 0.012, v + dv * 0.221 - 0.012, x + dx * 0.221 + 0.012, v + dv * 0.221 + 0.012, y - 0.011, y + 0.011, '#ba6739', { rawY: true });
  }
}

function addBench(flatB, x, v, z) {
  if (models.bench && flatB.streetFurniture) {
    const bench = new Mesh(models.bench, SHARED_LAMBERT_VC);
    bench.name = 'Civic Square bench';
    bench.rotation.y = Math.PI;
    bench.position.set(x + 0.12, (z + 0.02) * Z_SCALE, v + 0.04);
    flatB.streetFurniture.add(bench);
    return;
  }
  for (const u of [x + 0.038, x + 0.202]) {
    flatB.addBox(u - 0.009, v, u + 0.009, v + 0.08, z + 0.02, z + 0.17, '#334d50');
    flatB.addBox(u - 0.009, v + 0.069, u + 0.009, v + 0.085, z + 0.17, z + 0.36, '#334d50');
  }
  flatB.addBox(x, v, x + 0.24, v + 0.08, z + 0.15, z + 0.2, '#c48449');
  flatB.addBox(x, v + 0.067, x + 0.24, v + 0.089, z + 0.25, z + 0.36, '#b97541');
}

function buildCivicSquareLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, vitality, info) {
  const vibrant = lot.condition === 'vibrant';
  const worn = lot.condition === 'worn';

  if (lot.archetype === 'storage_units') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#8d8c87');
    for (const [va, vb] of [[0.12, 0.48], [0.56, 0.9]]) {
      b.addBox(u + 0.08, v + va, u + 0.92, v + vb, z, z + 1.05, '#d6ccb8');
      for (let i = 0; i < 3; i++) {
        const du = u + 0.14 + i * 0.26;
        b.addBox(du, v + vb - 0.01, du + 0.19, v + vb + 0.015, z + 0.05, z + 0.75, '#d6742b');
      }
    }
    info.heightZ = 1.1;
    return;
  }

  if (lot.archetype === 'corp_conference') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#b8bdc4');
    b.addBox(u + 0.1, v + 0.1, u + 0.9, v + 0.88, z, z + 2.6, '#62839e');
    b.addWindowGrid(u + 0.1, v + 0.1, u + 0.9, v + 0.88, z + 0.2, z + 2.4, {
      floors: 3, colsU: 3, colsV: 3, litChance: 0.5, dusk, seed: lot.seed,
    }, emB);
    info.heightZ = 2.65;
    return;
  }

  // Civic Sabbatical Studio & Garden on Town Square (slotIndex === 1; keeps <=0.2 / >=0.8 gathering rim clear)
  if (lot.archetype === 'sabbatical_studio') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, '#79b860');
    flatB.addGroundQuad(u + 0.16, v + 0.16, u + 0.84, v + 0.84, z + 0.02, '#dfd8c7');
    addGroundBlob(flatB, u + 0.22, v + 0.21, u + 0.78, v + 0.67, z);
    // Warm cedar & cream studio pavilion
    const h = 1.44;
    b.addBox(u + 0.22, v + 0.21, u + 0.78, v + 0.65, z, z + h, '#f5ebd6', { noTop: true });
    b.facades?.clad('wood', u + 0.22, v + 0.21, u + 0.78, v + 0.65, z, z + h, '#f5ebd6');
    b.addGable(u + 0.19, v + 0.18, u + 0.81, v + 0.68, z + h, 0.58, '#238c6e', '#f5ebd6', 'u');
    b.addSlopedSolarPanel(u + 0.22, v + 0.21, u + 0.78, v + 0.65, z + h, 0.58, 'u');
    // Glowing studio glass clerestory & wide sliding craft doors facing the courtyard
    const winDst = dusk > 0.18 ? emB : b;
    winDst.addBox(u + 0.27, v + 0.64, u + 0.73, v + 0.665, z + 0.16, z + 1.12, dusk > 0.18 ? '#ffdc82' : '#9edbe3');
    // Outdoor timber craft workbench & blooming planter beds inside the 0.22..0.78 apron
    b.addBox(u + 0.26, v + 0.71, u + 0.52, v + 0.78, z + 0.02, z + 0.26, '#bf7f47');
    b.addBox(u + 0.58, v + 0.71, u + 0.76, v + 0.78, z + 0.02, z + 0.16, '#8f6948', { top: '#479c59' });
    // Warm corner studio lanterns
    for (const lu of [u + 0.23, u + 0.77]) {
      b.addCylinder(lu, v + 0.78, 0.013, 0.013, z + 0.02, z + 0.64, '#5a4430', 5);
      emB.addBox(lu - 0.022, v + 0.758, lu + 0.022, v + 0.802, z + 0.62, z + 0.72, '#ffe082');
    }
    info.heightZ = h + 0.66;
    return;
  }

  // Valley Timebank Care Porch on Town Square (slotIndex === 2; leaves central promenade u+0.32..0.68 clear!)
  if (lot.archetype === 'timebank_pavilion') {
    info.isSolid = false;
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, '#79b860');
    flatB.addGroundQuad(u + 0.14, v + 0.14, u + 0.88, v + 0.88, z + 0.018, '#dcd6c6');
    // Unobstructed Town Hall central walkway
    flatB.addGroundQuad(u + 0.32, v, u + 0.68, v + 1, z + 0.022, '#e3d9c3');
    // Warm cedar Timebank pergola & care-swap kiosk on east flank (u+0.70..0.95)
    b.addBox(u + 0.71, v + 0.2, u + 0.94, v + 0.78, z + 0.02, z + 0.14, '#c7b89c');
    for (const [pu, pv] of [[0.73, 0.23], [0.92, 0.23], [0.73, 0.75], [0.92, 0.75]]) {
      b.addCylinder(u + pu, v + pv, 0.02, 0.018, z + 0.14, z + 1.18, '#8a5a32', 6);
    }
    b.addBox(u + 0.69, v + 0.18, u + 0.96, v + 0.8, z + 1.16, z + 1.28, '#238c6e');
    b.addSolarPanel(u + 0.71, v + 0.21, u + 0.94, v + 0.77, z + 1.28);
    // Glowing amber-emerald community time-swap board facing the promenade
    b.addBox(u + 0.78, v + 0.3, u + 0.87, v + 0.68, z + 0.14, z + 1.04, '#e6d8be');
    emB.addBox(u + 0.765, v + 0.34, u + 0.885, v + 0.64, z + 0.38, z + 0.92, '#ffe082');
    emB.addBox(u + 0.76, v + 0.36, u + 0.89, v + 0.62, z + 0.86, z + 0.95, '#3cd9a2');
    // Shade tree & neighbor bench on west lawn (u+0.06..0.28)
    addTree(u + 0.16, z * Z_SCALE, v + 0.34, 0.76, false, lot.seed);
    addBench(flatB, u + 0.08, v + 0.72, z);
    info.heightZ = 1.42;
    return;
  }

  // Commercial Gig-App Dispatch Kiosk on Town Square (slotIndex === 2; keeps promenade clear)
  if (lot.archetype === 'gig_care_kiosk') {
    info.isSolid = false;
    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, '#8c9c7a');
    flatB.addGroundQuad(u + 0.14, v + 0.14, u + 0.88, v + 0.88, z + 0.018, '#cfd2d6');
    flatB.addGroundQuad(u + 0.32, v, u + 0.68, v + 1, z + 0.022, '#dcd8cc');
    // Sleek dark-slate gig terminal & glowing violet screen pillar on east edge
    b.addBox(u + 0.72, v + 0.28, u + 0.93, v + 0.72, z + 0.02, z + 1.24, '#2b313e');
    emB.addBox(u + 0.71, v + 0.34, u + 0.94, v + 0.66, z + 0.42, z + 1.06, '#a259f0');
    b.addBox(u + 0.7, v + 0.24, u + 0.95, v + 0.76, z + 1.24, z + 1.34, '#444c5c');
    addBench(flatB, u + 0.08, v + 0.72, z);
    info.heightZ = 1.4;
    return;
  }

  // TOWN HALL / COMMONS HALL (slotIndex === 0, tile 9,6!)
  if (lot.slotIndex === 0) {
    info.isSolid = true;
    const h = lot.archetype === 'commons_hall' ? 2.55 : vibrant ? 2.25 : 1.8;
    const wallCol = lot.archetype === 'commons_hall' ? '#f5efe2' : '#e6dfd0';
    const roof = lot.archetype === 'commons_hall' ? '#178168' : '#235667';
    const floor = z + h;

    flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.012, '#d4cec0');
    // Stone steps plinth
    b.addBox(u + 0.08, v + 0.1, u + 0.92, v + 0.9, z, z + 0.14, '#c7bfb0');
    // Main civic building block
    b.addBox(u + 0.14, v + 0.14, u + 0.86, v + 0.8, z + 0.14, floor, wallCol);

    b.facades?.clad('stone', u + 0.14, v + 0.14, u + 0.86, v + 0.8, z + 0.14, floor, wallCol);
    const hallName = lot.archetype === 'commons_hall' ? 'Commons Hall' : 'Town Hall';
    b.facades?.sign('south', v + 0.917, u + 0.23, u + 0.77, floor - 0.05, hallName);
    b.facades?.sign('west', u + 0.047, v + 0.22, v + 0.76, floor - 0.05, hallName);
    b.facades?.door('south', v + 0.824, u + 0.5, z + 0.14, 0.19, 0.81, 3);
    b.facades?.door('west', u + 0.116, v + 0.49, z + 0.14, 0.19, 0.81, 3);
    // Classical front portico columns & pediment on south (+Z) and west (-X, facing Cross Ave!)
    for (const cu of [u + 0.2, u + 0.38, u + 0.62, u + 0.8]) {
      b.addCylinder(cu, v + 0.85, 0.032, 0.028, z + 0.14, floor - 0.05, '#f7f2e6', 7);
      b.addBox(cu - 0.041, v + 0.809, cu + 0.041, v + 0.891, z + 0.14, z + 0.25, '#d8c49e');
      b.addBox(cu - 0.043, v + 0.807, cu + 0.043, v + 0.893, floor - 0.201, floor - 0.116, '#fff7ec', { withBottom: true });
    }
    b.addBox(u + 0.14, v + 0.78, u + 0.86, v + 0.9, floor - 0.12, floor + 0.06, '#f2ead8');
    // West portico columns facing Cross Avenue (u=8)!
    for (const cv of [v + 0.24, v + 0.42, v + 0.58, v + 0.74]) {
      b.addCylinder(u + 0.09, cv, 0.028, 0.024, z + 0.14, floor - 0.05, '#f7f2e6', 7);
      b.addBox(u + 0.053, cv - 0.037, u + 0.127, cv + 0.037, z + 0.14, z + 0.25, '#d8c49e');
      b.addBox(u + 0.05, cv - 0.04, u + 0.13, cv + 0.04, floor - 0.201, floor - 0.116, '#fff7ec', { withBottom: true });
    }
    b.addBox(u + 0.06, v + 0.18, u + 0.16, v + 0.8, floor - 0.12, floor + 0.06, '#f2ead8');
    // Grand wooden doors on south & west
    b.addBox(u + 0.43, v + 0.79, u + 0.57, v + 0.82, z + 0.14, z + 0.92, '#6b4730');
    b.addBox(u + 0.12, v + 0.42, u + 0.15, v + 0.56, z + 0.14, z + 0.92, '#6b4730');

    b.addWindowGrid(u + 0.14, v + 0.14, u + 0.86, v + 0.8, z + 0.3, floor - 0.18, {
      floors: 2, colsU: 3, colsV: 2, litChance: worn ? 0.15 : dusk > 0.2 ? 0.85 : 0.45, dusk, seed: lot.seed,
    }, emB);

    // Copper-teal roof cornice
    b.addBox(u + 0.07, v + 0.09, u + 0.91, v + 0.91, floor, floor + 0.24, roof, { withBottom: true });
    b.addBox(u + 0.05, v + 0.07, u + 0.93, v + 0.93, floor + 0.21, floor + 0.25, '#518b84', { withBottom: true });

    // Rooftop solar sitting directly ON the Town Hall roof when built!
    if (lot.solar) {
      b.addSolarPanel(u + 0.1, v + 0.14, u + 0.28, v + 0.84, floor + 0.24);
      b.addSolarPanel(u + 0.32, v + 0.14, u + 0.86, v + 0.28, floor + 0.24);
    }

    // Iconic golden-cream Clock Tower rising above the roof
    b.addBox(u + 0.3, v + 0.29, u + 0.7, v + 0.69, floor + 0.24, floor + 2.25, '#f6dcaa');
    b.addBox(u + 0.26, v + 0.25, u + 0.74, v + 0.73, floor + 2.15, floor + 2.42, roof, { withBottom: true });
    b.addBox(u + 0.252, v + 0.242, u + 0.748, v + 0.738, floor + 2.28, floor + 2.33, '#eac38c');

    b.facades?.clad('stone', u + 0.3, v + 0.29, u + 0.7, v + 0.69, floor + 0.24, floor + 2.15, '#f6dcaa');
    for (const level of [0.34, 0.78, 2.08]) {
      b.addBox(u + 0.284, v + 0.274, u + 0.716, v + 0.706, floor + level, floor + level + 0.065, '#eac38c', { withBottom: true });
    }
    for (const cu of [u + 0.3, u + 0.7]) {
      for (const cv of [v + 0.29, v + 0.69]) {
        b.addBox(cu - 0.018, cv - 0.018, cu + 0.018, cv + 0.018, floor + 0.24, floor + 2.15, '#fff2d5');
      }
    }
    addTowerClocks(b, emB, u + 0.5, v + 0.49, (floor + 1.44) * Z_SCALE, dusk);

    // Copper pyramid spire + flagpole + terracotta flag
    b.addPyramid(u + 0.26, v + 0.25, u + 0.74, v + 0.73, floor + 2.42, floor + 4.05, roof, '#3b9690');
    b.addCylinder(u + 0.5, v + 0.49, 0.012, 0.01, floor + 4.0, floor + 5.15, '#825332', 5);
    // Double-sided flag pennant
    b.addTriRaw(
      [u + 0.5, (floor + 5.12) * Z_SCALE, v + 0.49],
      [u + 0.5, (floor + 4.52) * Z_SCALE, v + 0.49],
      [u + 0.85, (floor + 4.92) * Z_SCALE, v + 0.49],
      '#fc653a',
    );
    b.addTriRaw(
      [u + 0.5, (floor + 4.52) * Z_SCALE, v + 0.49],
      [u + 0.5, (floor + 5.12) * Z_SCALE, v + 0.49],
      [u + 0.85, (floor + 4.92) * Z_SCALE, v + 0.49],
      '#e55730',
    );
    info.heightZ = h + 5.15;
    return;
  }

  // Town Square / Park plaza tiles (slotIndex 1, 2, 3)
  flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, worn ? '#9aa07d' : '#7eb862');
  flatB.addGroundQuad(u + 0.16, v + 0.16, u + 0.84, v + 0.84, z + 0.02, '#d8d2c3');

  if (lot.slotIndex === 3) {
    // Central stone fountain
    b.addBox(u + 0.28, v + 0.28, u + 0.72, v + 0.72, z + 0.02, z + 0.24, '#e6dfd0');
    b.addGroundQuad(u + 0.33, v + 0.33, u + 0.67, v + 0.67, z + 0.245, worn ? '#8e8a80' : '#58b3d6');
    if (!worn) {
      b.addCylinder(u + 0.5, v + 0.5, 0.05, 0.105, z + 0.45, z + 0.57, '#d7c6ae', 10);
      b.addCylinder(u + 0.5, v + 0.5, 0.091, 0.091, z + 0.57, z + 0.58, '#6ad5eb', 10);
      for (const [dx, dv] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        b.addBeam([u + 0.5 + dx * 0.09, v + 0.5 + dv * 0.09, z + 0.58],
          [u + 0.5 + dx * 0.135, v + 0.5 + dv * 0.135, z + 0.245], 0.008, '#a5e8f7');
      }
    }
    b.addCylinder(u + 0.5, v + 0.5, 0.06, 0.04, z + 0.2, z + 0.56, '#dad2c2', 7);
    // Park benches around fountain
    addBench(flatB, u + 0.18, v + 0.78, z);
    addBench(flatB, u + 0.58, v + 0.78, z);
    // Century Trust bronze & solar lantern arch framing the fountain's north rim (inside 0.26..0.74)
    if (lot.centuryArch && !worn) {
      for (const au of [u + 0.29, u + 0.71]) {
        b.addBox(au - 0.036, v + 0.22, au + 0.036, v + 0.29, z + 0.02, z + 0.22, '#cfc6b4');
        b.addCylinder(au, v + 0.255, 0.028, 0.024, z + 0.22, z + 1.44, '#c89b46', 8);
        emB.addBox(au - 0.03, v + 0.225, au + 0.03, v + 0.285, z + 1.44, z + 1.56, '#ffde7d');
      }
      b.addBeam([u + 0.29, v + 0.255, z + 1.4], [u + 0.5, v + 0.255, z + 1.62], 0.026, '#c89b46');
      b.addBeam([u + 0.71, v + 0.255, z + 1.4], [u + 0.5, v + 0.255, z + 1.62], 0.026, '#c89b46');
      b.addBox(u + 0.44, v + 0.225, u + 0.56, v + 0.285, z + 1.54, z + 1.72, '#1f8f70');
      emB.addBox(u + 0.465, v + 0.22, u + 0.535, v + 0.29, z + 1.58, z + 1.68, '#ffe694');
    }
    info.isSolid = false;
    info.heightZ = lot.centuryArch && !worn ? 1.78 : 0.65;
  } else {
    if ((vibrant && vitality >= 62) || lot.archetype === 'commons_hall') {
      const tentCol = lot.slotIndex === 1 ? '#d95d43' : '#e0a534';
      b.addBox(u + 0.25, v + 0.28, u + 0.72, v + 0.68, z + 0.02, z + 0.65, '#f2ede2', { noTop: true });
      b.addGable(u + 0.22, v + 0.25, u + 0.75, v + 0.71, z + 0.65, 0.45, tentCol, '#f2ede2', 'u');
      info.isSolid = true;
      info.heightZ = 1.15;
    } else {
      // Leave a clear promenade from the crossing to Town Hall's front steps.
      if (lot.slotIndex === 2) {
        flatB.addGroundQuad(u + .32, v, u + .68, v + 1, z + .022, '#dfd4bc');
      }
      const treeU = lot.slotIndex === 2 ? u + 0.88 : u + 0.5;
      const treeV = lot.slotIndex === 2 ? v + 0.54 : v + 0.5;
      addTree(treeU, z * Z_SCALE, treeV, 0.84, false, lot.seed);
      // Park bench under the shade tree
      addBench(flatB, u + 0.22, v + 0.74, z);
      info.isSolid = false;
      info.heightZ = 1.4;
    }
  }

  if (lot.festival && !worn) {
    b.addBeam([u + 0.14, v + 0.14, z], [u + 0.14, v + 0.14, z + 1.1], 0.015, '#5e4c3a');
    b.addBeam([u + 0.86, v + 0.86, z], [u + 0.86, v + 0.86, z + 1.1], 0.015, '#5e4c3a');
    b.addBeam([u + 0.14, v + 0.14, z + 1.05], [u + 0.86, v + 0.86, z + 1.05], 0.01, '#f2c14e');
    const cols = ['#28a87e', '#f2b844', '#e8684a'];
    for (let i = 0; i < 3; i++) {
      const f = 0.28 + i * 0.22;
      emB.addBox(u + f - 0.03, v + f - 0.03, u + f + 0.03, v + f + 0.03, z + 0.94, z + 1.04, cols[i]);
    }
  }
}

function buildSchoolLot(b, flatB, emB, u, v, z, lot, dusk, info) {
  info.isSolid = true;
  if (lot.archetype === 'youth_guild') {
    addPavilionSides(b, u + 0.12, v + 0.12, u + 0.88, v + 0.72, z, 1.45, '#e6d3b8', dusk);
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.01, '#89b86c');
    flatB.addGroundQuad(u + 0.1, v + 0.62, u + 0.9, v + 0.94, z + 0.018, '#d9cfbc');
    b.addBox(u + 0.12, v + 0.12, u + 0.88, v + 0.72, z, z + 1.45, '#e6d3b8', { noTop: true });
    b.addGable(u + 0.08, v + 0.08, u + 0.92, v + 0.76, z + 1.45, 0.7, '#2c8a72', '#e6d3b8', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.1, u + 0.9, v + 0.74, z + 1.45, 0.7, 'u');
    const winDst = dusk > 0.2 ? emB : b;
    winDst.addBox(u + 0.2, v + 0.71, u + 0.8, v + 0.735, z + 0.18, z + 1.15, dusk > 0.2 ? '#ffd97d' : '#96d0de');
    b.addBox(u + 0.26, v + 0.78, u + 0.5, v + 0.89, z + 0.02, z + 0.34, '#e39d34');
    info.heightZ = 2.2;
    return;
  }

  const h = lot.level >= 3 ? 2.3 : 1.75;
  flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.01, '#c7c2b3');
  addGroundBlob(flatB, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z);
  b.addBox(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + h, lot.archetype === 'school_open_ai' ? '#cf7355' : '#b86850');
  b.facades?.clad('brick', u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + h, lot.archetype === 'school_open_ai' ? '#cf7355' : '#b86850');
  b.facades?.door('north', v + 0.126, u + 0.5, z, 0.18, 0.8, 2);
  b.addBox(u + 0.36, v + 0.035, u + 0.64, v + 0.15, z + 0.81, z + 0.9, '#275662', { withBottom: true });
  b.addBox(u + 0.08, v + 0.12, u + 0.92, v + 0.86, z + h, z + h + 0.14, '#e6dfd0', { withBottom: true });
  b.addBox(u + 0.143, v + 0.092, u + 0.857, v + 0.142, z + h - 0.16, z + h + 0.14, '#7f604b', { withBottom: true });
  const wing = lot.archetype === 'school_helix' ? 'Helix Pavilion' : lot.archetype === 'school_open_ai' ? 'Open AI Wing' : 'East Wing';
  b.facades?.sign('north', v + 0.086, u + 0.155, u + 0.845, z + h - 0.15, lot.slotIndex ? wing : 'Cedar Valley High');
  b.addBox(u + 0.09, v + 0.13, u + 0.91, v + 0.85, z, z + 0.16, '#bc9f7b');
  b.addWindowGrid(u + 0.1, v + 0.14, u + 0.9, v + 0.84, z + 0.2, z + h - 0.15, {
    floors: 2, colsU: 3, colsV: 2, northDoor: true, litChance: dusk > 0.25 ? 0.65 : 0.4, dusk, seed: lot.seed,
  }, emB);
  if (lot.archetype === 'school_open_ai') {
    b.addBox(u + 0.2, v + 0.24, u + 0.8, v + 0.72, z + h + 0.14, z + h + 0.48, '#55b0b8');
    if (lot.solar) b.addSolarPanel(u + 0.24, v + 0.28, u + 0.76, v + 0.68, z + h + 0.48);
  } else if (lot.archetype === 'school_helix') {
    b.addBox(u + 0.22, v + 0.24, u + 0.78, v + 0.72, z + h + 0.14, z + h + 0.4, '#8f59d9');
    if (lot.solar) b.addSolarPanel(u + 0.26, v + 0.28, u + 0.74, v + 0.68, z + h + 0.4);
  } else if (lot.solar) {
    b.addSolarPanel(u + 0.16, v + 0.2, u + 0.84, v + 0.74, z + h + 0.14);
  }
  info.heightZ = h + 0.55;
}

function addClinicDronePad(b, emB, u, v, padZ, mode) {
  if (!mode) return;
  const isCoop = mode === 'coop';
  const deckCol = isCoop ? '#f3f6f2' : '#2d3340';
  const ringCol = isCoop ? '#229672' : '#9652eb';
  const beaconCol = isCoop ? '#4ce2ad' : '#c07bff';
  // Raised helipad deck on rooftop corner
  b.addBox(u + 0.56, v + 0.18, u + 0.86, v + 0.48, padZ, padZ + 0.1, deckCol);
  b.addGroundQuad(u + 0.58, v + 0.2, u + 0.84, v + 0.46, padZ + 0.105, ringCol);
  b.addGroundQuad(u + 0.61, v + 0.23, u + 0.81, v + 0.43, padZ + 0.11, deckCol);
  // Crisp medical cross / air-medic H marking
  b.addGroundQuad(u + 0.69, v + 0.26, u + 0.73, v + 0.4, padZ + 0.116, isCoop ? '#d9483e' : '#9652eb');
  b.addGroundQuad(u + 0.64, v + 0.31, u + 0.78, v + 0.35, padZ + 0.116, isCoop ? '#d9483e' : '#9652eb');
  // Corner landing beacons
  for (const [bu, bv] of [[0.58, 0.2], [0.84, 0.2], [0.58, 0.46], [0.84, 0.46]]) {
    emB.addBox(u + bu - 0.016, v + bv - 0.016, u + bu + 0.016, v + bv + 0.016, padZ + 0.1, padZ + 0.18, beaconCol);
  }
}

function buildClinicLot(b, flatB, emB, addTree, u, v, z, lot, season, dusk, info) {
  const boarded = lot.condition === 'boarded';

  if (lot.archetype === 'soccer_park') {
    for (const x of [u + 0.12, u + 0.88]) {
      for (const y of [v + 0.37, v + 0.63]) b.addBox(x - 0.01, y - 0.01, x + 0.01, y + 0.01, z + 0.01, z + 0.38, '#f9f6e4');
      b.addBox(x - 0.01, v + 0.36, x + 0.01, v + 0.64, z + 0.38, z + 0.43, '#f9f6e4', { withBottom: true });
      flatB.addGroundQuad(x - 0.006, v + 0.16, x + 0.006, v + 0.84, z + 0.021, '#eef5ee');
    }
    for (const y of [v + 0.16, v + 0.84]) flatB.addGroundQuad(u + 0.12, y - 0.005, u + 0.88, y + 0.005, z + 0.021, '#eef5ee');
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#4da852');
    flatB.addGroundQuad(u + 0.49, v + 0.16, u + 0.51, v + 0.84, z + 0.02, '#eef5ee');
    b.addCylinder(u + 0.1, v + 0.1, 0.016, 0.012, z, z + 1.5, '#47505c', 5);
    b.addCylinder(u + 0.9, v + 0.9, 0.016, 0.012, z, z + 1.5, '#47505c', 5);
    emB.addBox(u + 0.06, v + 0.06, u + 0.14, v + 0.14, z + 1.46, z + 1.58, '#fff7cc');
    emB.addBox(u + 0.86, v + 0.86, u + 0.94, v + 0.94, z + 1.46, z + 1.58, '#fff7cc');
    info.isSolid = false;
    info.heightZ = 1.6;
    return;
  }

  info.isSolid = true;

  if (lot.archetype === 'pharmacy_coop') {
    addPavilionSides(b, u + 0.14, v + 0.14, u + 0.86, v + 0.76, z, 1.65, '#f5f7f3', dusk);
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.01, '#84b96c');
    flatB.addGroundQuad(u + 0.09, v + 0.09, u + 0.91, v + 0.91, z + 0.018, '#dfd9cb');
    b.addBox(u + 0.14, v + 0.14, u + 0.86, v + 0.76, z, z + 1.65, '#f5f7f3');
    b.addBox(u + 0.11, v + 0.11, u + 0.89, v + 0.79, z + 1.65, z + 1.88, '#239472');
    b.addGroundQuad(u + 0.3, v + 0.26, u + 0.7, v + 0.64, z + 1.9, '#fffbef');
    b.addGroundQuad(u + 0.45, v + 0.32, u + 0.55, v + 0.58, z + 1.92, '#1f9d73');
    b.addGroundQuad(u + 0.36, v + 0.4, u + 0.64, v + 0.5, z + 1.92, '#1f9d73');
    const winDst = dusk > 0.2 ? emB : b;
    winDst.addBox(u + 0.22, v + 0.75, u + 0.78, v + 0.775, z + 0.18, z + 1.25, dusk > 0.2 ? '#ffe08a' : '#96d7de');
    b.addBox(u + 0.16, v + 0.82, u + 0.44, v + 0.92, z + 0.02, z + 0.24, '#8f6948', { top: '#479c59' });
    b.addBox(u + 0.56, v + 0.82, u + 0.84, v + 0.92, z + 0.02, z + 0.24, '#8f6948', { top: '#479c59' });
    info.heightZ = 2.0;
    return;
  }

  if (lot.archetype === 'care_pavilion') {
    addPavilionSides(b, u + 0.14, v + 0.14, u + 0.86, v + 0.8, z, 1.85, '#f3f5ef', dusk);
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.01, '#84b96c');
    flatB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, z + 0.018, '#dfd8c8');
    b.addBox(u + 0.14, v + 0.14, u + 0.86, v + 0.8, z, z + 1.85, '#f3f5ef');
    b.addBox(u + 0.12, v + 0.12, u + 0.88, v + 0.82, z + 1.85, z + 2.08, '#28997c');
    b.addGroundQuad(u + 0.2, v + 0.2, u + 0.8, v + 0.74, z + 2.1, '#62b368');
    if (lot.pharmacyAnnex) {
      b.addGroundQuad(u + 0.36, v + 0.3, u + 0.64, v + 0.58, z + 2.12, '#fffbef');
      b.addGroundQuad(u + 0.46, v + 0.34, u + 0.54, v + 0.54, z + 2.14, '#1f9d73');
      b.addGroundQuad(u + 0.4, v + 0.4, u + 0.6, v + 0.48, z + 2.14, '#1f9d73');
      b.addBox(u + 0.18, v + 0.83, u + 0.52, v + 0.92, z + 0.02, z + 0.22, '#8f6948', { top: '#479c59' });
    }
    const winDst = dusk > 0.2 ? emB : b;
    winDst.addBox(u + 0.22, v + 0.79, u + 0.78, v + 0.815, z + 0.22, z + 1.52, dusk > 0.2 ? '#ffe08a' : '#8ed1d9');
    addTree(u + 0.82, z * Z_SCALE, v + 0.86, 0.46, false, lot.seed);
    info.heightZ = 2.2;
    return;
  }

  flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#cbc6b8');

  if (lot.archetype === 'hybrid_clinic') {
    b.facades?.door('south', v + 0.854, u + 0.5, z, 0.18, 0.8, 1);
    b.facades?.clad('stone', u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.1, '#f4f6f4');
    b.addBox(u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.1, '#f4f6f4');
    b.addBox(u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 2.1, z + 2.32, '#2d9e7b');
    b.addGroundQuad(u + 0.44, v + 0.3, u + 0.56, v + 0.7, z + 2.35, '#d9534f');
    b.addGroundQuad(u + 0.3, v + 0.44, u + 0.7, v + 0.56, z + 2.35, '#d9534f');
    // Front & west red cross sign visible at street level
    b.addBox(u + 0.47, v + 0.84, u + 0.53, v + 0.87, z + 1.55, z + 1.98, '#d9534f');
    b.addBox(u + 0.41, v + 0.84, u + 0.59, v + 0.87, z + 1.71, z + 1.83, '#d9534f');
    b.addWindowGrid(u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 0.2, z + 1.5, {
      floors: 2, colsU: 3, colsV: 2, southDoor: true, litChance: 0.8, dusk, seed: lot.seed,
    }, emB);
    addClinicDronePad(b, emB, u, v, z + 2.32, lot.medicDronePad);
    info.heightZ = lot.medicDronePad ? 2.55 : 2.4;
    return;
  }

  if (lot.archetype === 'ai_kiosk') {
    b.facades?.clad('metal', u + 0.18, v + 0.18, u + 0.82, v + 0.82, z, z + 1.55, '#dde3ec');
    b.facades?.door('south', v + 0.828, u + 0.5, z, 0.18, 0.81, 2);
    b.addBox(u + 0.18, v + 0.18, u + 0.82, v + 0.82, z, z + 1.55, '#dde3ec');
    emB.addBox(u + 0.175, v + 0.175, u + 0.825, v + 0.825, z + 0.9, z + 1.18, '#9f52eb');
    addClinicDronePad(b, emB, u, v, z + 1.55, lot.medicDronePad);
    info.heightZ = lot.medicDronePad ? 1.78 : 1.6;
    return;
  }

  // Starter Valley Health Clinic
  b.addBox(u + 0.2, v + 0.22, u + 0.8, v + 0.78, z, z + 1.25, boarded ? '#8f8980' : '#ebe6db');
  if (!boarded) {
    b.facades?.clad('stone', u + 0.2, v + 0.22, u + 0.8, v + 0.78, z, z + 1.25, '#ebe6db');
    b.facades?.door('south', v + 0.79, u + 0.5, z, 0.15, 0.79, 1);
    b.facades?.sign('south', v + 0.787, u + 0.25, u + 0.75, z + 0.91, 'Clinic');
    b.addWindowGrid(u + 0.2, v + 0.22, u + 0.8, v + 0.78, z + 0.14, z + 1.05, { floors: 1, colsU: 3, colsV: 2, southDoor: true, dusk, seed: lot.seed }, emB);
    b.addBox(u + 0.16, v + 0.18, u + 0.84, v + 0.82, z + 1.25, z + 1.46, '#328595', { withBottom: true });
    b.addGroundQuad(u + 0.28, v + 0.44, u + 0.72, v + 0.56, z + 1.48, '#fffcdd');
    b.addGroundQuad(u + 0.44, v + 0.28, u + 0.56, v + 0.72, z + 1.48, '#fffcdd');
    // Street-facing red cross emblem on south & west fascia
    b.addBox(u + 0.47, v + 0.81, u + 0.53, v + 0.84, z + 1.26, z + 1.45, '#e0483e');
    b.addBox(u + 0.41, v + 0.81, u + 0.59, v + 0.84, z + 1.32, z + 1.39, '#e0483e');
    b.addBox(u + 0.14, v + 0.47, u + 0.17, v + 0.53, z + 1.26, z + 1.45, '#e0483e');
    b.addBox(u + 0.14, v + 0.41, u + 0.17, v + 0.59, z + 1.32, z + 1.39, '#e0483e');
    addClinicDronePad(b, emB, u, v, z + 1.46, lot.medicDronePad);
  } else {
    b.addBeam([u + 0.3, v + 0.79, z + 0.15], [u + 0.7, v + 0.79, z + 0.85], 0.016, '#3d2c1e');
  }
  info.heightZ = lot.medicDronePad ? 1.7 : 1.55;
}

function buildWetlandBankLot(b, flatB, emB, addTree, u, v, z, lot, season, info, town) {
  if (lot.archetype === 'bathhouse_commons') {
    info.isSolid = true;
    // Lush riverbank meadow + river-stone bath deck
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.01, '#6fb264');
    flatB.addGroundQuad(u + 0.08, v + 0.08, u + 0.92, v + 0.92, z + 0.018, '#d4cbb8');
    // Cedar timber bathhouse pavilion on north half + emerald trim & solar gable roof
    b.addBox(u + 0.1, v + 0.1, u + 0.9, v + 0.52, z, z + 1.38, '#c88b55', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.1, u + 0.9, v + 0.52, z, z + 1.38, '#d99e66');
    b.facades?.door('south', v + 0.528, u + 0.5, z, 0.17, 0.82, 1);
    b.facades?.door('north', v + 0.092, u + 0.5, z, 0.17, 0.82, 1);
    b.facades?.sign('south', v + 0.528, u + 0.2, u + 0.8, z + 1.02, 'Bathhouse');
    b.addWindowGrid(u + 0.1, v + 0.1, u + 0.9, v + 0.52, z + 0.14, z + 0.92, {
      floors: 1, colsU: 3, colsV: 2, southDoor: true, northDoor: true, litChance: 0.9, dusk: 0.55, seed: lot.seed,
    }, emB);
    b.addGable(u + 0.06, v + 0.06, u + 0.94, v + 0.56, z + 1.38, 0.68, '#267d67', '#d99e66', 'u');
    b.addSlopedSolarPanel(u + 0.1, v + 0.09, u + 0.9, v + 0.54, z + 1.38, 0.68, 'u');
    // Steaming turquoise outdoor thermal pool rimmed in river stone on south half
    b.addBox(u + 0.14, v + 0.6, u + 0.86, v + 0.88, z + 0.02, z + 0.2, '#b8b0a0');
    emB.addGroundQuad(u + 0.19, v + 0.65, u + 0.81, v + 0.83, z + 0.21, '#58cfe0');
    // Warm cedar lanterns flanking the front pool corners
    for (const lu of [u + 0.16, u + 0.84]) {
      b.addCylinder(lu, v + 0.85, 0.016, 0.016, z + 0.2, z + 0.66, '#5c432c', 6);
      emB.addBox(lu - 0.026, v + 0.824, lu + 0.026, v + 0.876, z + 0.64, z + 0.76, '#ffda72');
    }
    info.heightZ = 2.12;
    return;
  }

  if (lot.archetype === 'river_amphitheater') {
    info.isSolid = true;
    // South river bend lush green lawn + stepped timber amphitheater facing the river
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.01, '#6eb062');
    // Raised cedar stage platform & curved acoustic timber shell on west/north side
    b.addBox(u + 0.1, v + 0.12, u + 0.86, v + 0.44, z, z + 0.28, '#a66e3d');
    b.addBox(u + 0.12, v + 0.12, u + 0.84, v + 0.24, z + 0.28, z + 1.38, '#d49a64');
    b.addBox(u + 0.1, v + 0.14, u + 0.2, v + 0.42, z + 0.28, z + 1.18, '#c2864f');
    b.addBox(u + 0.76, v + 0.14, u + 0.86, v + 0.42, z + 0.28, z + 1.18, '#c2864f');
    // Angled emerald & solar acoustic canopy sweeping out over the stage
    b.addQuadRaw(
      [u + 0.08, (z + 1.38) * Z_SCALE, v + 0.12],
      [u + 0.08, (z + 1.56) * Z_SCALE, v + 0.46],
      [u + 0.88, (z + 1.56) * Z_SCALE, v + 0.46],
      [u + 0.88, (z + 1.38) * Z_SCALE, v + 0.12],
      '#248a6b',
    );
    b.addSolarPanel(u + 0.14, v + 0.15, u + 0.82, v + 0.42, z + 1.48);
    // Warm glowing stage proscenium lights
    emB.addBox(u + 0.22, v + 0.23, u + 0.74, v + 0.26, z + 0.42, z + 1.16, '#ffe08a');
    // Three stepped cedar-and-grass lawn seating tiers on south half
    b.addBox(u + 0.16, v + 0.54, u + 0.8, v + 0.63, z + 0.01, z + 0.14, '#c48f56');
    b.addBox(u + 0.13, v + 0.68, u + 0.83, v + 0.77, z + 0.01, z + 0.24, '#c48f56');
    b.addBox(u + 0.1, v + 0.82, u + 0.86, v + 0.91, z + 0.01, z + 0.34, '#c48f56');
    // Warm lantern posts framing the lawn
    for (const lu of [u + 0.1, u + 0.86]) {
      b.addCylinder(lu, v + 0.52, 0.015, 0.015, z + 0.02, z + 0.84, '#594029', 6);
      emB.addBox(lu - 0.024, v + 0.496, lu + 0.024, v + 0.544, z + 0.82, z + 0.94, '#ffd76a');
    }
    info.heightZ = 1.72;
    return;
  }

  if (lot.archetype === 'drone_staging_pad') {
    info.isSolid = true;
    // Paved corporate drone-delivery tarmac & automated cargo locker hub above Cedar Falls
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.012, '#5a606c');
    // Automated cargo bunker & locker stack on north edge
    b.addBox(u + 0.1, v + 0.1, u + 0.88, v + 0.42, z, z + 1.15, '#2b313e');
    emB.addBox(u + 0.095, v + 0.095, u + 0.885, v + 0.425, z + 0.88, z + 1.04, '#9f52eb');
    // Telemetry mast & beacon
    b.addCylinder(u + 0.8, v + 0.22, 0.024, 0.014, z + 1.15, z + 2.25, '#8c95a3', 6);
    emB.addBox(u + 0.77, v + 0.19, u + 0.83, v + 0.25, z + 2.24, z + 2.34, '#ff5c77');
    // Twin illuminated violet drone landing pads on south tarmac
    for (const pu of [u + 0.28, u + 0.68]) {
      b.addBox(pu - 0.16, v + 0.54, pu + 0.16, v + 0.88, z + 0.01, z + 0.08, '#3a4150');
      emB.addGroundQuad(pu - 0.11, v + 0.6, pu + 0.11, v + 0.82, z + 0.09, '#9f52eb');
      b.addGroundQuad(pu - 0.075, v + 0.635, pu + 0.075, v + 0.785, z + 0.095, '#3a4150');
      emB.addGroundQuad(pu - 0.04, v + 0.69, pu + 0.04, v + 0.73, z + 0.1, '#58e2f5');
    }
    info.heightZ = 2.36;
    return;
  }

  if (lot.archetype === 'music_theater') {
    addPavilionSides(b, u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, 1.65, '#f2e2c8', 0);
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.01, '#7cb86c');
    flatB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, z + 0.018, '#e0d3be');
    b.addBox(u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, z + 1.65, '#f2e2c8', { noTop: true });
    b.addGable(u + 0.09, v + 0.12, u + 0.91, v + 0.84, z + 1.65, 0.85, '#c4553d', '#f2e2c8', 'v');
    b.addSlopedSolarPanel(u + 0.12, v + 0.14, u + 0.88, v + 0.82, z + 1.65, 0.85, 'v');
    emB.addBox(u + 0.24, v + 0.79, u + 0.76, v + 0.815, z + 0.14, z + 1.28, '#ffd578');
    info.heightZ = 2.55;
    return;
  }

  if (lot.archetype === 'hologram_arena') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#656975');
    b.addBox(u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.15, '#303445');
    emB.addBox(u + 0.115, v + 0.135, u + 0.885, v + 0.845, z + 1.45, z + 1.68, '#d652f0');
    emB.addBox(u + 0.115, v + 0.135, u + 0.885, v + 0.845, z + 1.78, z + 1.94, '#4ee6f5');
    info.heightZ = 2.2;
    return;
  }

  if (lot.archetype === 'private_spa') {
    addPavilionSides(b, u + 0.14, v + 0.12, u + 0.86, v + 0.58, z, 1.55, '#f6f3ec', 0);
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.012, '#d6d1c6');
    flatB.addGroundQuad(u + 0.2, v + 0.66, u + 0.8, v + 0.88, z + 0.024, '#4bc7e0');
    b.addBox(u + 0.14, v + 0.12, u + 0.86, v + 0.58, z, z + 1.55, '#f6f3ec');
    b.addBox(u + 0.12, v + 0.1, u + 0.88, v + 0.6, z + 1.55, z + 1.72, '#8b99a8');
    info.heightZ = 1.78;
    return;
  }

  if (lot.archetype === 'climate_river_hall') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, '#899099');
    b.addBox(u + 0.1, v + 0.12, u + 0.84, v + 0.82, z, z + 1.75, '#425263');
    b.addBox(u + 0.2, v + 0.24, u + 0.56, v + 0.62, z + 1.75, z + 2.35, '#cfd6de');
    emB.addBox(u + 0.095, v + 0.115, u + 0.845, v + 0.825, z + 1.18, z + 1.38, '#58c8f0');
    b.addBeam([u + 0.84, v + 0.34, z + 0.35], [u + 1.08, v + 0.34, z - 0.2], 0.032, '#9ea8b4');
    b.addBeam([u + 0.84, v + 0.6, z + 0.35], [u + 1.08, v + 0.6, z - 0.2], 0.032, '#7a8a9c');
    info.heightZ = 2.4;
    return;
  }

  if (lot.archetype === 'arts_conservatory' || lot.archetype === 'science_lab') {
    info.isSolid = true;
    const isHydroShed =
      lot.archetype === 'science_lab' &&
      (lot.slotIndex === 25 || (typeof lot.label === 'string' && lot.label.includes('Hydro')));

    if (isHydroShed) {
      // Mill Weir Hydro-Compute Shed: compact riverside co-op shed (warm-white + emerald + orange livery),
      // sloped rooftop solar, dry closed-loop cooler bay, and micro-hydro waterwheel + penstock toward the river.
      const waterWest = town?.get(u - 1, v)?.kind === 'water';
      const waterEast = town?.get(u + 1, v)?.kind === 'water';
      const riverOnWest = waterWest || !waterEast;

      // Lush riverbank grass + stone weir deck
      flatB.addGroundQuad(u + 0.02, v + 0.02, u + 0.98, v + 0.98, z + 0.01, '#6eb062');
      flatB.addGroundQuad(u + 0.12, v + 0.1, u + 0.92, v + 0.9, z + 0.02, '#c8c0b0');
      b.addBox(u + 0.16, v + 0.14, u + 0.9, v + 0.86, z, z + 0.16, '#b8b0a0');

      // Main compact co-op hydro-compute shed body (offset slightly away from river bank so wheel & penstock sit cleanly on bank)
      const sU0 = riverOnWest ? u + 0.3 : u + 0.12;
      const sU1 = riverOnWest ? u + 0.88 : u + 0.7;
      const sV0 = v + 0.18;
      const sV1 = v + 0.82;
      const wallH = 1.18;

      // Warm-white co-op shed walls + emerald foundation trim + orange co-op livery accent band
      b.addBox(sU0, sV0, sU1, sV1, z + 0.16, z + 0.16 + wallH, COOP_PAL.body, { noTop: true });
      b.addBox(sU0 - 0.01, sV0 - 0.01, sU1 + 0.01, sV1 + 0.01, z + 0.16, z + 0.34, COOP_PAL.stripe);
      b.addBox(sU0 - 0.012, sV0 - 0.012, sU1 + 0.012, sV1 + 0.012, z + 1.06, z + 1.2, COOP_PAL.accent);
      b.addBox(sU0 - 0.015, sV0 - 0.015, sU1 + 0.015, sV1 + 0.015, z + 1.2, z + 1.34, COOP_PAL.stripeDark);

      // Emerald gabled metal roof + sloped solar panel array directly on roof
      b.addGable(sU0 - 0.04, sV0 - 0.04, sU1 + 0.04, sV1 + 0.04, z + 1.34, 0.56, COOP_PAL.stripeDark, COOP_PAL.body, 'u');
      b.addSlopedSolarPanel(sU0 - 0.02, sV0 - 0.02, sU1 + 0.02, sV1 + 0.02, z + 1.34, 0.56, 'u');

      // South facade (+Z): co-op timber door + glowing compute rack observation window with emerald/amber LED strips
      b.addBox(sU0 + 0.08, sV1 - 0.01, sU0 + 0.24, sV1 + 0.025, z + 0.16, z + 0.88, '#286e58');
      b.addBox(sU0 + 0.29, sV1 - 0.01, sU1 - 0.08, sV1 + 0.02, z + 0.38, z + 0.94, '#243a44');
      emB.addBox(sU0 + 0.32, sV1 + 0.005, sU1 - 0.11, sV1 + 0.026, z + 0.44, z + 0.88, '#6ef0c8');
      emB.addBox(sU0 + 0.35, sV1 + 0.012, sU0 + 0.43, sV1 + 0.032, z + 0.52, z + 0.62, COOP_PAL.accent);
      emB.addBox(sU0 + 0.47, sV1 + 0.012, sU1 - 0.14, sV1 + 0.032, z + 0.68, z + 0.78, COOP_PAL.accent);

      // Dry closed-loop air heat-exchanger / radiator fin bank on the land-facing side
      const finU0 = riverOnWest ? sU1 : sU0 - 0.1;
      const finU1 = riverOnWest ? sU1 + 0.1 : sU0;
      b.addBox(finU0, sV0 + 0.1, finU1, sV1 - 0.1, z + 0.22, z + 0.92, '#cfd8dc');
      b.addBox(finU0 - 0.005, sV0 + 0.14, finU1 + 0.005, sV1 - 0.14, z + 0.84, z + 0.95, COOP_PAL.stripe);
      for (let r = 0; r < 3; r++) {
        const rz = z + 0.34 + r * 0.16;
        b.addBox(finU0 - 0.008, sV0 + 0.15, finU1 + 0.008, sV1 - 0.15, rz, rz + 0.06, '#48606d');
      }

      // Riverside micro-hydro weir abutment, turbine housing, iron penstock, and undershot waterwheel
      const bankSign = riverOnWest ? -1 : 1;
      const bankEdge = riverOnWest ? u : u + 1;
      const turbU0 = riverOnWest ? u + 0.08 : u + 0.7;
      const turbU1 = riverOnWest ? u + 0.3 : u + 0.92;

      // Stone weir abutment & emerald/orange turbine powerhouse annex
      b.addBox(turbU0, v + 0.24, turbU1, v + 0.74, z - 0.34, z + 0.26, '#968f80');
      b.addBox(turbU0 + 0.02, v + 0.3, turbU1 - 0.01, v + 0.68, z + 0.26, z + 0.84, COOP_PAL.stripe);
      b.addBox(turbU0 + 0.01, v + 0.28, turbU1, v + 0.7, z + 0.84, z + 0.94, COOP_PAL.accent);

      // Penstock intake pipe angling smoothly from river headwater into the turbine housing
      const penOutU = bankEdge + bankSign * 0.24;
      const penInU = riverOnWest ? turbU0 + 0.06 : turbU1 - 0.06;
      b.addCylinder(penOutU, v + 0.24, 0.055, 0.048, z - 0.36, z - 0.08, '#3c4d59', 8);
      b.addBeam([penOutU, v + 0.24, z - 0.14], [penInU, v + 0.42, z + 0.56], 0.04, '#4f6270');
      // Orange-copper hydro power conduit feeding into the compute shed
      b.addBeam([penInU, v + 0.49, z + 0.68], [riverOnWest ? sU0 + 0.06 : sU1 - 0.06, v + 0.49, z + 0.78], 0.028, COOP_PAL.accent);

      // Undershot timber & emerald waterwheel dipping cleanly toward the river
      const wheelU = bankEdge + bankSign * 0.03;
      const wheelV = v + 0.52;
      const wheelCenterY = (z + 0.14) * Z_SCALE;
      const wheelR = 0.21;
      const wheelHalfW = 0.055;
      b.addBeam([wheelU - bankSign * 0.14, wheelV, z + 0.14], [wheelU + bankSign * 0.09, wheelV, z + 0.14], 0.024, '#36434d');
      const SPOKES = 8;
      for (let s = 0; s < SPOKES; s++) {
        const a0 = (s / SPOKES) * Math.PI * 2;
        const a1 = ((s + 1) / SPOKES) * Math.PI * 2;
        const dy0 = Math.sin(a0) * wheelR;
        const dv0 = Math.cos(a0) * wheelR;
        const dy1 = Math.sin(a1) * wheelR;
        const dv1 = Math.cos(a1) * wheelR;
        b.addBeam(
          [wheelU, wheelV, wheelCenterY],
          [wheelU, wheelV + dv0, wheelCenterY + dy0],
          0.013,
          '#7a4f2d',
          true,
        );
        b.addBeam(
          [wheelU, wheelV + dv0 * 0.86, wheelCenterY + dy0 * 0.86],
          [wheelU, wheelV + dv1 * 0.86, wheelCenterY + dy1 * 0.86],
          0.016,
          '#5e3b20',
          true,
        );
        const pMidV = wheelV + dv0 * 0.98;
        const pMidY = wheelCenterY + dy0 * 0.98;
        b.addBox(
          wheelU - wheelHalfW,
          pMidV - 0.028,
          wheelU + wheelHalfW,
          pMidV + 0.028,
          pMidY - 0.018,
          pMidY + 0.018,
          s % 2 === 0 ? '#a86b3a' : COOP_PAL.stripe,
          { rawY: true },
        );
      }

      // Frothy cyan-white tailrace foam below the waterwheel on the river surface
      if (waterWest || waterEast) {
        const foamU0 = riverOnWest ? u - 0.28 : u + 1.02;
        const foamU1 = riverOnWest ? u - 0.01 : u + 1.28;
        flatB.addGroundQuad(foamU0, v + 0.34, foamU1, v + 0.86, -0.33, '#d7ffff');
        flatB.addGroundQuad(foamU0 + 0.04, v + 0.22, foamU1 - 0.04, v + 0.38, -0.335, '#8eeaf5');
      }

      info.heightZ = 2.02;
      return;
    }

    const isScience = lot.archetype === 'science_lab';
    addPavilionSides(b, u + 0.14, v + 0.16, u + 0.86, v + 0.82, z, 1.55, isScience ? '#e6eff2' : '#f2e6d3', 0);
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.01, '#76b56d');
    flatB.addGroundQuad(u + 0.1, v + 0.1, u + 0.9, v + 0.9, z + 0.018, '#ddd5c5');
    b.addBox(u + 0.14, v + 0.16, u + 0.86, v + 0.82, z, z + 1.55, isScience ? '#e6eff2' : '#f2e6d3', { noTop: true });
    b.addGable(u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 1.55, 0.72, isScience ? '#2b889c' : '#c96545', '#f2e6d3', 'u');
    b.addSlopedSolarPanel(u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 1.55, 0.72, 'u');
    emB.addBox(u + 0.24, v + 0.81, u + 0.76, v + 0.835, z + 0.18, z + 1.2, isScience ? '#7dd4df' : '#ffd88a');
    if (lot.climateSolar) {
      b.addBox(u + 0.11, v + 0.9, u + 0.14, v + 0.93, z + 0.02, z + 0.44, '#61707a');
      b.addBox(u + 0.45, v + 0.9, u + 0.48, v + 0.93, z + 0.02, z + 0.44, '#61707a');
      b.addSolarPanel(u + 0.08, v + 0.85, u + 0.5, v + 0.97, z + 0.44);
    }
    info.heightZ = 2.32;
    return;
  }

  if (lot.archetype === 'watershed_station') {
    info.isSolid = true;
    // Lush riverbank meadow + timber boardwalk & river-overlook gauge pier
    flatB.addGroundQuad(u + 0.03, v + 0.03, u + 0.97, v + 0.97, z + 0.01, '#63ab61');
    flatB.addGroundQuad(u + 0.36, v + 0.02, u + 0.64, v + 0.98, z + 0.024, '#b88c58');
    // Cedar river-charter shelter & stone guardian plinth
    b.addBox(u + 0.14, v + 0.22, u + 0.56, v + 0.68, z + 0.02, z + 0.18, '#b5afa2');
    b.addBox(u + 0.18, v + 0.26, u + 0.52, v + 0.64, z + 0.18, z + 1.08, '#ebdcb9', { noTop: true });
    b.addGable(u + 0.14, v + 0.22, u + 0.56, v + 0.68, z + 1.08, 0.48, '#238c6e', '#ebdcb9', 'u');
    b.addSlopedSolarPanel(u + 0.17, v + 0.25, u + 0.53, v + 0.65, z + 1.08, 0.48, 'u');
    // Open solar flow-gauge telemetry mast & glowing turquoise water-level panel near the water edge
    b.addCylinder(u + 0.78, v + 0.46, 0.035, 0.024, z + 0.02, z + 1.72, '#5a6b73', 6);
    b.addSolarPanel(u + 0.68, v + 0.36, u + 0.88, v + 0.56, z + 1.72);
    emB.addBox(u + 0.72, v + 0.41, u + 0.84, v + 0.51, z + 0.86, z + 1.32, '#4ee2ec');
    // River charter marker stone + riverbank willow
    b.addBox(u + 0.68, v + 0.72, u + 0.86, v + 0.86, z + 0.02, z + 0.52, '#cfc8b8');
    emB.addBox(u + 0.71, v + 0.71, u + 0.83, v + 0.87, z + 0.34, z + 0.46, '#3cd9a2');
    addTree(u + 0.22, z * Z_SCALE, v + 0.82, 0.72, false, lot.seed);
    info.heightZ = 1.85;
    return;
  }

  if (lot.archetype === 'water_broker_kiosk') {
    info.isSolid = true;
    // Fenced concrete metering pad & brokered commercial river diversion manifold
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.012, '#7d828c');
    b.addBox(u + 0.14, v + 0.2, u + 0.6, v + 0.66, z + 0.02, z + 1.18, '#2d3340');
    emB.addBox(u + 0.135, v + 0.195, u + 0.605, v + 0.665, z + 0.88, z + 1.04, '#9f52eb');
    // Heavy steel intake pipes & valve wheels extending toward the river
    b.addCylinder(u + 0.76, v + 0.34, 0.065, 0.065, z + 0.02, z + 0.78, '#555d6b', 8);
    b.addCylinder(u + 0.76, v + 0.62, 0.065, 0.065, z + 0.02, z + 0.78, '#555d6b', 8);
    b.addBeam([u + 0.56, v + 0.34, z + 0.56], [u + 0.94, v + 0.34, z + 0.56], 0.04, '#434b59');
    b.addBeam([u + 0.56, v + 0.62, z + 0.56], [u + 0.94, v + 0.62, z + 0.56], 0.04, '#434b59');
    // Market rate telemetry beacon
    b.addCylinder(u + 0.36, v + 0.42, 0.022, 0.015, z + 1.18, z + 1.92, '#77808f', 6);
    emB.addBox(u + 0.32, v + 0.38, u + 0.4, v + 0.46, z + 1.9, z + 2.02, '#f5a83b');
    info.heightZ = 2.04;
    return;
  }

  if (lot.archetype === 'wetland_park') {
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.012, '#60a862');
    flatB.addGroundQuad(u + 0.42, v + 0.02, u + 0.62, v + 0.98, z + 0.026, '#b58d5b');
    addTree(u + 0.24, z * Z_SCALE, v + 0.4, 0.72, false, lot.seed);
    addTree(u + 0.8, z * Z_SCALE, v + 0.7, 0.64, false, lot.seed + 0.2);
    info.heightZ = 1.2;
  } else if (lot.seed > 0.5) {
    addTree(u + 0.5, z * Z_SCALE, v + 0.5, 0.62, false, lot.seed);
    info.heightZ = 1.0;
  }
}

function buildFarmLot(b, flatB, emB, glassB, u, v, z, lot, season, info) {
  const parched = lot.condition === 'parched';
  const vibrant = lot.condition === 'vibrant';

  const soilCol = parched
    ? '#b59d70'
    : season === 'winter'
      ? '#c8d1d4'
      : season === 'autumn'
        ? '#c6a24b'
        : vibrant
          ? '#6eb348'
          : lot.seed > 0.38 ? '#ebbc4f' : '#84b04a';
  flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.012, soilCol);

  if (lot.archetype === 'agri_compute_barn') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.016, '#c7b89c');
    // Cedar-timber grower agri-compute barn with emerald solar gable roof
    b.addBox(u + 0.1, v + 0.14, u + 0.58, v + 0.76, z, z + 1.38, '#b54c3a', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.14, u + 0.58, v + 0.76, z, z + 1.38, '#b54c3a');
    b.addGable(u + 0.06, v + 0.1, u + 0.62, v + 0.8, z + 1.38, 0.74, '#248c6c', '#b54c3a', 'u');
    b.addSlopedSolarPanel(u + 0.09, v + 0.13, u + 0.59, v + 0.77, z + 1.38, 0.74, 'u');
    // Glowing emerald compute louver band on barn facade
    emB.addBox(u + 0.15, v + 0.755, u + 0.53, v + 0.78, z + 0.96, z + 1.14, '#44dfaa');
    // Translucent glass winter greenhouse heated by closed-loop compute waste heat
    glassB.addBox(u + 0.6, v + 0.18, u + 0.92, v + 0.74, z + 0.04, z + 1.04, '#bce8e2');
    b.addBox(u + 0.6, v + 0.18, u + 0.92, v + 0.74, z, z + 0.16, '#648c7e');
    // Copper ground-source heat loop pipe from barn to greenhouse
    b.addBeam([u + 0.56, v + 0.46, z + 0.52], [u + 0.64, v + 0.46, z + 0.52], 0.03, COOP_PAL.accent);
    // Warm greenhouse glow & ground-loop manifold box
    emB.addBox(u + 0.64, v + 0.24, u + 0.88, v + 0.68, z + 0.18, z + 0.48, '#a4eb96');
    b.addBox(u + 0.16, v + 0.8, u + 0.48, v + 0.92, z + 0.02, z + 0.42, '#eef2eb');
    emB.addBox(u + 0.2, v + 0.915, u + 0.44, v + 0.93, z + 0.2, z + 0.32, '#36d6a0');
    info.heightZ = 2.18;
    return;
  }

  if (lot.archetype === 'evap_agri_node') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.04, v + 0.04, u + 0.96, v + 0.96, z + 0.016, '#7b8089');
    // Windowless dark-steel corporate cold-chain compute block with violet strip
    b.addBox(u + 0.1, v + 0.14, u + 0.66, v + 0.76, z, z + 1.58, '#363d4c');
    b.facades?.clad('metal', u + 0.1, v + 0.14, u + 0.66, v + 0.76, z, z + 1.58, '#363d4c');
    emB.addBox(u + 0.095, v + 0.135, u + 0.665, v + 0.765, z + 1.24, z + 1.4, '#9f52eb');
    // Flared evaporative farm-well cooling tower & diesel backup exhaust stack
    b.addCylinder(u + 0.81, v + 0.34, 0.125, 0.09, z + 0.02, z + 1.26, '#8d949e', 10);
    b.addCylinder(u + 0.81, v + 0.34, 0.09, 0.11, z + 1.26, z + 1.84, '#a7aeb8', 10);
    emB.addCylinder(u + 0.81, v + 0.34, 0.09, 0.09, z + 1.82, z + 1.89, '#d6e3eb', 8);
    b.addBox(u + 0.7, v + 0.6, u + 0.92, v + 0.84, z + 0.02, z + 0.86, '#d49d2a');
    b.addCylinder(u + 0.82, v + 0.72, 0.055, 0.048, z + 0.86, z + 2.25, '#3b3c40', 7);
    info.heightZ = 2.3;
    return;
  }

  if (lot.archetype === 'orchard_cannery') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.06, v + 0.06, u + 0.94, v + 0.94, z + 0.016, '#cbbda4');
    // Warm cedar-red grower co-op packing barn + emerald solar gable roof
    b.addBox(u + 0.1, v + 0.14, u + 0.64, v + 0.76, z, z + 1.32, '#b04235', { noTop: true });
    b.facades?.clad('wood', u + 0.1, v + 0.14, u + 0.64, v + 0.76, z, z + 1.32, '#b04235');
    b.addGable(u + 0.06, v + 0.1, u + 0.68, v + 0.8, z + 1.32, 0.76, '#268a6b', '#b04235', 'u');
    b.addSlopedSolarPanel(u + 0.09, v + 0.13, u + 0.65, v + 0.77, z + 1.32, 0.76, 'u');
    // Translucent glass cold-pack annex on east flank + stainless cider press vat
    glassB.addBox(u + 0.64, v + 0.18, u + 0.92, v + 0.64, z + 0.04, z + 1.02, '#bce6ec');
    b.addBox(u + 0.64, v + 0.18, u + 0.92, v + 0.64, z, z + 0.16, '#6e8c86');
    b.addCylinder(u + 0.79, v + 0.78, 0.1, 0.1, z, z + 1.45, '#d7dee3', 10);
    b.addCylinder(u + 0.79, v + 0.78, 0.105, 0.02, z + 1.45, z + 1.66, '#268a6b', 10);
    // Wooden loading porch with stacked golden apple crates & warm eave lights
    b.addBox(u + 0.12, v + 0.76, u + 0.62, v + 0.92, z, z + 0.18, '#a87645');
    b.addBox(u + 0.16, v + 0.78, u + 0.3, v + 0.89, z + 0.18, z + 0.42, '#e39e36');
    b.addBox(u + 0.33, v + 0.78, u + 0.47, v + 0.89, z + 0.18, z + 0.38, '#d9633b');
    emB.addBox(u + 0.16, v + 0.755, u + 0.58, v + 0.78, z + 1.12, z + 1.24, '#ffd778');
    info.heightZ = 2.15;
    return;
  }

  if (lot.archetype === 'corp_packing') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.05, v + 0.05, u + 0.95, v + 0.95, z + 0.016, '#848991');
    // Corrugated steel automated chiller depot with corporate violet stripe & condenser stacks
    b.addBox(u + 0.1, v + 0.14, u + 0.88, v + 0.76, z, z + 1.62, '#434a59');
    b.facades?.clad('metal', u + 0.1, v + 0.14, u + 0.88, v + 0.76, z, z + 1.62, '#434a59');
    emB.addBox(u + 0.095, v + 0.135, u + 0.885, v + 0.765, z + 1.3, z + 1.46, '#9854eb');
    b.addBox(u + 0.18, v + 0.75, u + 0.44, v + 0.78, z, z + 0.88, '#222730');
    b.addBox(u + 0.54, v + 0.75, u + 0.8, v + 0.78, z, z + 0.88, '#222730');
    b.addCylinder(u + 0.28, v + 0.34, 0.08, 0.075, z + 1.62, z + 2.22, '#aeb7c2', 8);
    b.addCylinder(u + 0.54, v + 0.34, 0.08, 0.075, z + 1.62, z + 2.22, '#aeb7c2', 8);
    info.heightZ = 2.28;
    return;
  }

  if (lot.archetype === 'agritech_silo') {
    info.isSolid = true;
    flatB.addGroundQuad(u + 0.06, v + 0.06, u + 0.94, v + 0.94, z + 0.016, '#92969c');
    b.addBox(u + 0.14, v + 0.2, u + 0.62, v + 0.78, z, z + 1.35, '#7e8694');
    b.addCylinder(u + 0.77, v + 0.3, 0.11, 0.11, z, z + 2.4, '#c7cdd6', 10);
    b.addCylinder(u + 0.77, v + 0.64, 0.11, 0.11, z, z + 2.2, '#b9c0ca', 10);
    info.heightZ = 2.45;
    return;
  }

  if (lot.role === 'farm_barn') {
    info.isSolid = true;
    const isRobotBarn = lot.archetype === 'robot_barn';
    b.addBox(u + 0.16, v + 0.2, u + 0.72, v + 0.76, z, z + 1.15, parched ? '#8f5246' : '#a83c32', { noTop: true });
    b.addGable(u + 0.13, v + 0.17, u + 0.75, v + 0.79, z + 1.15, 0.75, isRobotBarn ? '#2a8f71' : '#4b4c52', '#a83c32', 'u');
    b.facades?.clad('wood', u + 0.16, v + 0.2, u + 0.72, v + 0.76, z, z + 1.15, parched ? '#8f5246' : '#a83c32');
    b.facades?.shingles(u + 0.13, v + 0.17, u + 0.75, v + 0.79, z + 1.15, 0.75, isRobotBarn ? '#2a8f71' : '#4b4c52', 'u');
    b.facades?.shutter('west', u + 0.125, v + 0.405, v + 0.555, z + 1.29, 0.24, true);
    // Classic barn door with white X trim on south & west faces
    b.addBox(u + 0.29, v + 0.75, u + 0.58, v + 0.775, z, z + 0.84, '#943831');
    b.addBeam([u + 0.29, v + 0.78, z + 0.04], [u + 0.58, v + 0.78, z + 0.82], 0.014, '#ffe4be');
    b.addBeam([u + 0.58, v + 0.78, z + 0.04], [u + 0.29, v + 0.78, z + 0.82], 0.014, '#ffe4be');
    if (isRobotBarn) {
      b.addSlopedSolarPanel(u + 0.15, v + 0.19, u + 0.73, v + 0.77, z + 1.15, 0.75, 'u');
      b.addBox(u + 0.25, v + 0.8, u + 0.45, v + 0.93, z, z + 0.34, '#29b885');
    }
    // Cylindrical silo beside the barn
    b.addCylinder(u + 0.82, v + 0.3, 0.09, 0.09, z, z + 1.85, '#d5d2c8', 9);
    b.addCylinder(u + 0.82, v + 0.3, 0.095, 0.01, z + 1.85, z + 2.1, '#a9b0b8', 9);
    info.heightZ = 2.15;
    return;
  }

  if (lot.archetype === 'greenhouse' && !parched) {
    info.isSolid = true;
    glassB.addBox(u + 0.14, v + 0.18, u + 0.86, v + 0.82, z, z + 0.9, '#b6e2e8');
    // Structural frame posts so greenhouse stays raycastable
    b.addBox(u + 0.14, v + 0.18, u + 0.86, v + 0.82, z, z + 0.14, '#8aa8ad');
    b.addBox(u + 0.14, v + 0.18, u + 0.18, v + 0.22, z, z + 0.9, '#4e8a96');
    b.addBox(u + 0.82, v + 0.78, u + 0.86, v + 0.82, z, z + 0.9, '#4e8a96');
    info.heightZ = 0.95;
    return;
  }

  // Crop rows (raised 3D furrow strips in flatB so zero extra draw calls!)
  const rowCol = parched ? '#998258' : season === 'autumn' ? '#b38c34' : shadeHex(soilCol, 0.86);
  for (let i = 0; i < 4; i++) {
    const off = 0.14 + i * 0.2;
    flatB.addBox(u + 0.12, v + off, u + 0.88, v + off + 0.1, z + 0.012, z + (parched ? 0.04 : 0.12), rowCol);
  }

  // Protected river water rights: clean turquoise smart drip-irrigation header & moisture standpipe
  if (lot.irrigated && !parched) {
    flatB.addBox(u + 0.08, v + 0.12, u + 0.125, v + 0.88, z + 0.015, z + 0.065, '#35a3c4');
    for (let i = 0; i < 4; i++) {
      const off = 0.18 + i * 0.2;
      flatB.addGroundQuad(u + 0.125, v + off, u + 0.86, v + off + 0.028, z + 0.126, '#58c4de');
    }
    b.addCylinder(u + 0.105, v + 0.12, 0.022, 0.018, z + 0.02, z + 0.28, '#cfd8de', 6);
    b.addBox(u + 0.075, v + 0.09, u + 0.135, v + 0.15, z + 0.28, z + 0.33, '#28997a');
  }

  // Native wildflower pollinator strips woven along orchard & farm borders
  if (lot.wildflowers && !parched) {
    flatB.addGroundQuad(u + 0.05, v + 0.04, u + 0.95, v + 0.115, z + 0.024, '#5fa852');
    flatB.addGroundQuad(u + 0.05, v + 0.885, u + 0.95, v + 0.96, z + 0.024, '#5fa852');
    const petals = ['#f2c43d', '#e86f4c', '#a36de0', '#e35674'];
    for (let i = 0; i < 6; i++) {
      const fu = u + 0.1 + i * 0.15;
      const c1 = petals[(i + Math.floor(lot.seed * 10)) % petals.length];
      const c2 = petals[(i + 2 + Math.floor(lot.seed * 10)) % petals.length];
      flatB.addBox(fu, v + 0.055, fu + 0.055, v + 0.1, z + 0.024, z + 0.13, c1);
      flatB.addBox(fu + 0.03, v + 0.9, fu + 0.085, v + 0.945, z + 0.024, z + 0.13, c2);
    }
  } else if (lot.pollinatorHives && !parched && lot.seed > 0.35) {
    // Metered corporate micro-pollinator drone hives along farm edge
    b.addBox(u + 0.78, v + 0.05, u + 0.93, v + 0.16, z + 0.02, z + 0.34, '#323846');
    emB.addBox(u + 0.79, v + 0.045, u + 0.92, v + 0.165, z + 0.24, z + 0.3, '#9e54eb');
  }

  if (lot.agrivoltaics && !parched) {
    info.isSolid = false; // Open canopy, doesn't block sightlines at street level
    for (const [pu, pv] of [[0.2, 0.24], [0.8, 0.24], [0.2, 0.72], [0.8, 0.72]]) {
      b.addBox(u + pu - 0.015, v + pv - 0.015, u + pu + 0.015, v + pv + 0.015, z + 0.02, z + 0.36, '#6d7882');
    }
    b.addSolarPanel(u + 0.16, v + 0.18, u + 0.84, v + 0.42, z + 0.34);
    b.addSolarPanel(u + 0.16, v + 0.56, u + 0.84, v + 0.8, z + 0.34);
    info.heightZ = 0.48;
  }

  // Wooden split-rail farm fences on select rows
  if (v === 2 || v === 14 || v === 16) {
    for (let i = 0; i < 4; i++) {
      const a = u + 0.08 + i * 0.28;
      flatB.addBox(a - 0.015, v + 0.9, a + 0.015, v + 0.93, z, z + 0.42, '#915b36');
    }
    flatB.addBeam([u, v + 0.915, z + 0.32], [u + 1, v + 0.915, z + 0.32], 0.012, '#e6d09c');
  }
}
