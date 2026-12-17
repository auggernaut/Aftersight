import {
  box,
  drawSlopedSolarPanel,
  drawSolarPanel,
  drawTree,
  drawWindowGrid,
  gable,
  groundShadow,
  line3,
  poly,
  quad,
  shade,
} from './iso.js';

const HOUSE_WALLS = ['#efe4cf', '#f4efe2', '#e4d0b5', '#d5dde3', '#ead4bf', '#dfe6db'];
const HOUSE_ROOFS = ['#cf4f37', '#37637b', '#e47c39', '#225b62', '#ab4536', '#8f4751'];
const AWNING_COLS = ['#cf543e', '#2f8c7a', '#d89b32', '#3c77b4'];

export function getLotVerticalBounds(tile) {
  const lot = tile?.lot;
  if (!lot) return null;

  if (lot.phase === 'constructing' && lot.level > 0) {
    const isBig =
      lot.level >= 3 ||
      ['tech_plateau', 'coop_site', 'depot', 'energy_site', 'civic_square', 'clinic'].includes(lot.role) ||
      ['luxury_lofts', 'enterprise_tower', 'coop_market'].includes(lot.archetype);
    return isBig
      ? { minX: -40, maxX: 40, minY: -58, maxY: 38 }
      : { minX: -38, maxX: 38, minY: -38, maxY: 38 };
  }

  if (lot.condition === 'ruin' || lot.condition === 'vacant_weeds' || lot.phase === 'teardown') {
    return { minX: -36, maxX: 36, minY: -22, maxY: 36 };
  }

  if (lot.condition === 'empty' || lot.archetype === 'meadow') {
    if (lot.label && lot.label.includes('Platted')) {
      return { minX: -34, maxX: 34, minY: -12, maxY: 34 };
    }
    if (lot.seed > 0.64) {
      return { minX: -20, maxX: 20, minY: -24, maxY: 28 };
    }
    return null;
  }

  switch (lot.role) {
    case 'residential':
      if ((lot.level >= 3 || lot.archetype === 'eco_apt') && lot.condition !== 'boarded') {
        return { minX: -38, maxX: 38, minY: -44, maxY: 36 };
      }
      return { minX: -38, maxX: 38, minY: -42, maxY: 36 };
    case 'commercial':
      if (lot.archetype === 'enterprise_tower' || lot.archetype === 'luxury_lofts' || lot.level >= 4) {
        return { minX: -38, maxX: 38, minY: -70, maxY: 38 };
      }
      if (lot.level === 3) {
        return { minX: -38, maxX: 38, minY: -50, maxY: 38 };
      }
      return { minX: -38, maxX: 38, minY: -38, maxY: 38 };
    case 'tech_plateau':
      if (lot.level === 0) {
        return { minX: -26, maxX: 28, minY: -34, maxY: 34 };
      }
      return { minX: -40, maxX: 40, minY: -46, maxY: 40 };
    case 'energy_site':
      return { minX: -38, maxX: 38, minY: -36, maxY: 36 };
    case 'coop_site':
      return { minX: -38, maxX: 38, minY: -42, maxY: 38 };
    case 'depot':
      return { minX: -38, maxX: 38, minY: -36, maxY: 38 };
    case 'civic_square':
      if (lot.archetype === 'storage_units' || lot.archetype === 'corp_conference') {
        return { minX: -38, maxX: 38, minY: -38, maxY: 38 };
      }
      if (lot.slotIndex === 0) {
        return { minX: -38, maxX: 38, minY: -78, maxY: 38 };
      }
      if (lot.slotIndex === 3) {
        return lot.festival && lot.condition !== 'worn'
          ? { minX: -34, maxX: 34, minY: -18, maxY: 36 }
          : null;
      }
      return { minX: -34, maxX: 34, minY: -28, maxY: 36 };
    case 'school':
      return { minX: -38, maxX: 38, minY: -38, maxY: 38 };
    case 'clinic':
      if (lot.archetype === 'soccer_park') {
        return { minX: -12, maxX: 12, minY: -22, maxY: 36 };
      }
      return { minX: -38, maxX: 38, minY: -36, maxY: 38 };
    case 'wetland_bank':
      if (lot.archetype === 'wetland_park') {
        return { minX: -32, maxX: 30, minY: -26, maxY: 34 };
      }
      if (lot.archetype === 'bank') {
        return lot.seed > 0.5 ? { minX: -20, maxX: 20, minY: -24, maxY: 28 } : null;
      }
      return { minX: -38, maxX: 38, minY: -36, maxY: 38 };
    case 'farm_barn':
    case 'farm_field':
      if (lot.archetype === 'agritech_silo' || lot.role === 'farm_barn' || (lot.archetype === 'greenhouse' && lot.condition !== 'parched')) {
        return { minX: -38, maxX: 38, minY: -34, maxY: 38 };
      }
      if ((lot.agrivoltaics && lot.condition !== 'parched') || tile.v === 2 || tile.v === 14 || tile.v === 16) {
        return { minX: -38, maxX: 38, minY: -12, maxY: 38 };
      }
      return null;
    default:
      return null;
  }
}

export function drawLot(ctx, P, tile, env, ground = null) {
  const lot = tile.lot;
  if (!lot) return;

  const gCtx = ground ? ground.ctx : ctx;
  const gP = ground ? ground.P : P;
  const { u, v, elev: z } = tile;
  const { season, dusk, vitality } = env;

  // Active construction phase: excavation, rising walls, scaffolding & tower crane!
  if (lot.phase === 'constructing' && lot.level > 0) {
    const isBig =
      lot.level >= 3 ||
      ['tech_plateau', 'coop_site', 'depot', 'energy_site', 'civic_square', 'clinic'].includes(lot.role) ||
      ['luxury_lofts', 'enterprise_tower', 'coop_market'].includes(lot.archetype);
    drawConstructionSite(ctx, P, gCtx, gP, u, v, z, lot.buildProgress || 0.4, isBig, lot.owner);
    return;
  }

  // Teardown / demolished shell / overgrown vacant lot
  if (lot.condition === 'ruin' || lot.condition === 'vacant_weeds' || lot.phase === 'teardown') {
    drawDemolishedLot(ctx, P, gCtx, gP, u, v, z, lot.condition, lot.seed);
    return;
  }

  // Empty unbuilt meadow or surveyed platted lot
  if (lot.condition === 'empty' || lot.archetype === 'meadow') {
    drawEmptyMeadowLot(ctx, P, gCtx, gP, u, v, z, lot, season);
    return;
  }

  switch (lot.role) {
    case 'residential':
      drawHouseLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'commercial':
      drawShopLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'tech_plateau':
      drawTechPlateauLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'energy_site':
      drawEnergySiteLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'coop_site':
      drawCoopSiteLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'depot':
      drawDepotLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'civic_square':
      drawCivicSquareLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk, vitality);
      break;
    case 'school':
      drawSchoolLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'clinic':
      drawClinicLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk);
      break;
    case 'wetland_bank':
      drawWetlandBankLot(ctx, P, gCtx, gP, u, v, z, lot, season);
      break;
    case 'farm_barn':
    case 'farm_field':
      drawFarmLot(ctx, P, gCtx, gP, u, v, z, lot, season);
      break;
    default:
      break;
  }
}

function drawEmptyMeadowLot(ctx, P, gCtx, gP, u, v, z, lot, season) {
  // Subtle survey stakes if platted along an unlocked road, otherwise natural wildflowers / tree
  if (lot.label && lot.label.includes('Platted')) {
    if (gCtx) {
      quad(gCtx, gP, u + 0.14, v + 0.14, u + 0.86, v + 0.86, 'rgba(182, 152, 108, 0.35)', z + 0.01, 'rgba(145, 118, 78, 0.45)');
    }
    if (!ctx) return;
    const corners = [[0.18, 0.18], [0.82, 0.18], [0.82, 0.82], [0.18, 0.82]];
    for (const [cu, cv] of corners) {
      line3(ctx, P, [u + cu, v + cv, z], [u + cu, v + cv, z + 0.25], '#d97828', 1.5);
    }
  } else if (lot.seed > 0.64 && ctx) {
    drawTree(ctx, P, u + 0.5, v + 0.5, z, 0.64, season, lot.seed > 0.82, lot.seed);
  }
}

function drawConstructionSite(ctx, P, gCtx, gP, u, v, z, progress, isBig, owner) {
  // Graded dirt & gravel excavation pad
  if (gCtx) {
    quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#a88f6c', z + 0.01, '#7d684c');
    quad(gCtx, gP, u + 0.12, v + 0.12, u + 0.88, v + 0.88, '#8d8b84', z + 0.02);
  }
  if (!ctx) return;

  // Partial rising frame
  const targetH = isBig ? 2.3 : 1.45;
  const h = Math.max(0.38, targetH * progress);
  const wallCol = owner === 'coop' ? '#b7d4c6' : owner === 'keystone' ? '#6d7382' : '#c9b99f';
  box(ctx, P, u + 0.18, v + 0.18, u + 0.82, v + 0.8, z + 0.02, z + h, wallCol, { edge: 'rgba(50,40,30,0.45)' });

  // Steel / timber scaffolding poles & crossbars around the rising shell
  const scafH = h + 0.55;
  const posts = [
    [u + 0.13, v + 0.84],
    [u + 0.85, v + 0.84],
    [u + 0.85, v + 0.15],
  ];
  for (const [pu, pv] of posts) {
    line3(ctx, P, [pu, pv, z + 0.02], [pu, pv, z + scafH], '#6e5235', 1.4);
  }
  line3(ctx, P, [u + 0.13, v + 0.84, z + scafH * 0.5], [u + 0.85, v + 0.84, z + scafH * 0.5], '#966f46', 1.2);
  line3(ctx, P, [u + 0.13, v + 0.84, z + scafH * 0.92], [u + 0.85, v + 0.84, z + scafH * 0.92], '#966f46', 1.2);
  line3(ctx, P, [u + 0.85, v + 0.15, z + scafH * 0.5], [u + 0.85, v + 0.84, z + scafH * 0.5], '#805d38', 1.2);
  line3(ctx, P, [u + 0.85, v + 0.15, z + scafH * 0.92], [u + 0.85, v + 0.84, z + scafH * 0.92], '#805d38', 1.2);

  // Bright yellow tower crane for landmarks & multi-story builds
  if (isBig) {
    const mastU = u + 0.18;
    const mastV = v + 0.22;
    const craneH = z + scafH + 1.5;
    line3(ctx, P, [mastU, mastV, z + 0.02], [mastU, mastV, craneH], '#e8b32c', 2.4);
    // Jib boom extending diagonally across the site
    line3(ctx, P, [mastU - 0.25, mastV - 0.1, craneH - 0.15], [u + 0.95, v + 0.72, craneH - 0.15], '#f2c138', 2.1);
    // Counterweight
    box(ctx, P, mastU - 0.26, mastV - 0.16, mastU - 0.1, mastV - 0.02, craneH - 0.35, craneH - 0.05, '#595f6b');
    // Hanging cable
    line3(ctx, P, [u + 0.72, v + 0.56, craneH - 0.15], [u + 0.72, v + 0.56, z + h + 0.2], '#333', 0.9);
  }

  // Tiny orange safety cones at front edge
  const c1 = P(u + 0.2, v + 0.92, z + 0.08);
  const c2 = P(u + 0.76, v + 0.92, z + 0.08);
  ctx.fillStyle = '#f26a21';
  ctx.beginPath();
  ctx.arc(c1[0], c1[1], 2, 0, Math.PI * 2);
  ctx.arc(c2[0], c2[1], 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawDemolishedLot(ctx, P, gCtx, gP, u, v, z, condition, seed) {
  // Cracked concrete foundation pad
  if (gCtx) {
    quad(gCtx, gP, u + 0.08, v + 0.08, u + 0.92, v + 0.92, '#8d887b', z + 0.01, '#686357');
    line3(gCtx, gP, [u + 0.18, v + 0.3, z + 0.02], [u + 0.78, v + 0.74, z + 0.02], '#575248', 1);
  }
  if (!ctx) return;

  if (condition === 'ruin') {
    // Half-collapsed brick wall corner & scattered rubble blocks
    box(ctx, P, u + 0.2, v + 0.22, u + 0.65, v + 0.34, z + 0.01, z + 0.72, '#856e62');
    box(ctx, P, u + 0.2, v + 0.22, u + 0.32, v + 0.62, z + 0.01, z + 0.55, '#786257');
    box(ctx, P, u + 0.48, v + 0.56, u + 0.74, v + 0.74, z + 0.01, z + 0.24, '#9a9385');
    box(ctx, P, u + 0.36, v + 0.68, u + 0.52, v + 0.8, z + 0.01, z + 0.18, '#6f5c4e');
  }

  // Overgrown dry weeds & scrub bushes taking over the slab
  const clumps = [
    [u + 0.24, v + 0.78],
    [u + 0.76, v + 0.28],
    [u + 0.68, v + 0.76],
  ];
  for (let i = 0; i < clumps.length; i++) {
    if (i === 2 && seed < 0.4) continue;
    const p = P(clumps[i][0], clumps[i][1], z + 0.08);
    ctx.fillStyle = i % 2 === 0 ? '#6e7b49' : '#858550';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHouseLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  const worn = lot.condition === 'worn';
  const vibrant = lot.condition === 'vibrant';

  const yardCol = boarded
    ? '#8e8468'
    : worn
      ? '#949872'
      : season === 'winter'
        ? '#cdd7db'
        : vibrant
          ? '#7ab65c'
          : '#84ad64';
  if (gCtx) {
    quad(gCtx, gP, u + 0.06, v + 0.06, u + 0.94, v + 0.94, yardCol, z + 0.01);
    quad(gCtx, gP, u + 0.43, v + 0.74, u + 0.57, v + 0.96, boarded ? '#8f8878' : '#d2cbb9', z + 0.02);
  }

  // Gated Luxury Subdivision McMansion
  if (lot.archetype === 'mcmansion') {
    if (gCtx) {
      quad(gCtx, gP, u + 0.05, v + 0.05, u + 0.95, v + 0.95, '#b8b3a8', z + 0.01, '#6f6c66');
      groundShadow(gCtx, gP, u + 0.12, v + 0.14, u + 0.86, v + 0.72, z, 2.1);
      // Backyard blue swimming pool
      quad(gCtx, gP, u + 0.18, v + 0.76, u + 0.52, v + 0.91, '#59b9e3', z + 0.03, '#e8e3d8');
    }
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.86, v + 0.72, z, z + 1.85, '#eee5d4', { noTop: true });
    gable(ctx, P, u + 0.08, v + 0.1, u + 0.9, v + 0.76, z + 1.85, 0.7, '#585c66', '#eee5d4', 'u');
    drawWindowGrid(ctx, P, u + 0.12, v + 0.14, u + 0.86, v + 0.72, z + 0.2, z + 1.75, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.25 ? 0.55 : 0.25,
      dusk,
      seed: lot.seed,
    });
    return;
  }

  let wall = HOUSE_WALLS[lot.slotIndex % HOUSE_WALLS.length];
  let roof = HOUSE_ROOFS[(lot.slotIndex + 2) % HOUSE_ROOFS.length];
  if (boarded) {
    wall = '#9f9687';
    roof = '#595550';
  } else if (worn) {
    wall = shade(wall, 0.88);
  }

  // Level 3 eco-townhouse / neighborhood mid-rise
  if ((lot.level >= 3 || lot.archetype === 'eco_apt') && !boarded) {
    const h = 2.85;
    if (gCtx) groundShadow(gCtx, gP, u + 0.15, v + 0.15, u + 0.85, v + 0.82, z, h);
    if (!ctx) return;
    box(ctx, P, u + 0.15, v + 0.15, u + 0.85, v + 0.82, z, z + h, lot.owner === 'coop' ? '#e7efe6' : wall);
    box(ctx, P, u + 0.14, v + 0.14, u + 0.86, v + 0.83, z + h, z + h + 0.22, lot.owner === 'coop' ? '#2f9674' : '#7b634e');
    drawWindowGrid(ctx, P, u + 0.15, v + 0.15, u + 0.85, v + 0.82, z + 0.15, z + h - 0.1, {
      floors: 3,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.25 ? 0.76 : 0.35,
      dusk,
      seed: lot.seed,
    });
    if (lot.solar) {
      drawSolarPanel(ctx, P, u + 0.24, v + 0.24, u + 0.76, v + 0.74, z + h + 0.22);
    } else {
      quad(ctx, P, u + 0.25, v + 0.25, u + 0.75, v + 0.73, '#5ca856', z + h + 0.25);
    }
    return;
  }

  // Starter cottage (L1) or 2-story Duplex / Land Trust home (L2)
  const h = lot.level >= 2 ? 1.96 : 1.21;
  const u0 = lot.level >= 2 ? u + 0.15 : u + 0.22;
  const u1 = lot.level >= 2 ? u + 0.85 : u + 0.78;
  const v0 = lot.level >= 2 ? v + 0.18 : v + 0.24;
  const v1 = lot.level >= 2 ? v + 0.76 : v + 0.72;

  if (gCtx) {
    groundShadow(gCtx, gP, u0, v0, u1, v1, z, h + 0.6);
    if (lot.owner === 'coop' && !boarded) {
      quad(gCtx, gP, u + 0.22, v + 0.77, u + 0.42, v + 0.89, '#3da67a', z + 0.03);
    }
  }
  if (!ctx) return;
  box(ctx, P, u0, v0, u1, v1, z, z + h, wall, { noTop: true });

  poly(
    ctx,
    P,
    [[u + 0.44, v1 + 0.008, z], [u + 0.56, v1 + 0.008, z], [u + 0.56, v1 + 0.008, z + 0.68], [u + 0.44, v1 + 0.008, z + 0.68]],
    boarded ? '#4a3d30' : '#6c4832'
  );

  drawWindowGrid(ctx, P, u0, v0, u1, v1, z + 0.14, z + h - 0.1, {
    floors: lot.level >= 2 ? 2 : 1,
    colsU: lot.level >= 2 ? 3 : 2,
    colsV: 2,
    boarded,
    litChance: boarded ? 0 : worn ? 0.2 : dusk > 0.25 ? 0.8 : 0.35,
    dusk,
    seed: lot.seed,
  });

  const axis = lot.slotIndex % 2 === 0 ? 'u' : 'v';
  if (!boarded && lot.seed > 0.35) {
    if (axis === 'v') {
      box(ctx, P, u0 + 0.08, v1 - 0.2, u0 + 0.19, v1 - 0.09, z + h, z + h + 0.85, '#8c5a4a');
    } else {
      box(ctx, P, u1 - 0.2, v0 + 0.08, u1 - 0.09, v0 + 0.19, z + h, z + h + 0.85, '#8c5a4a');
    }
  }

  const roofColor = lot.owner === 'coop' && !boarded ? '#2d7d64' : roof;
  gable(ctx, P, u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, z + h, 0.82, roofColor, wall, axis);

  if (lot.solar && !boarded) {
    drawSlopedSolarPanel(ctx, P, u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, z + h, 0.82, axis);
  }

  if (!boarded) {
    // A sheltered porch with a painted lintel and two posts.
    box(ctx, P, u + 0.36, v1, u + 0.64, v1 + 0.13, z + 0.71, z + 0.81, roofColor);
    for (const x of [u + 0.39, u + 0.61]) {
      line3(ctx, P, [x, v1 + 0.11, z], [x, v1 + 0.11, z + 0.72], '#fff4d7', 1.2);
    }
  }

  if (lot.garden && !boarded) {
    drawTree(ctx, P, u + 0.86, v + 0.28, z, 0.56, season, false, lot.seed);
  }
}

function drawShopLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  const vibrant = lot.condition === 'vibrant';
  const worn = lot.condition === 'worn';

  if (gCtx) {
    quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, boarded ? '#99948b' : '#c9c3b6', z + 0.01);
  }

  // Decision Landmark: Investor Luxury Lofts or Enterprise Zone Tower
  if (lot.archetype === 'luxury_lofts' || lot.archetype === 'enterprise_tower') {
    const h = lot.archetype === 'enterprise_tower' ? 5.6 : 4.8;
    const col = lot.archetype === 'enterprise_tower' ? '#3d4c63' : '#536273';
    if (gCtx) groundShadow(gCtx, gP, u + 0.12, v + 0.12, u + 0.88, v + 0.86, z, h);
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.12, u + 0.88, v + 0.86, z, z + h, col);
    box(ctx, P, u + 0.16, v + 0.16, u + 0.84, v + 0.82, z + h, z + h + 0.35, '#2b3442');
    // Glowing corporate crown trim
    poly(
      ctx,
      P,
      [[u + 0.15, v + 0.87, z + h - 0.3], [u + 0.85, v + 0.87, z + h - 0.3], [u + 0.85, v + 0.87, z + h - 0.12], [u + 0.15, v + 0.87, z + h - 0.12]],
      lot.archetype === 'enterprise_tower' ? '#b05eff' : '#63b8e8'
    );
    drawWindowGrid(ctx, P, u + 0.12, v + 0.12, u + 0.88, v + 0.86, z + 0.3, z + h - 0.45, {
      floors: 5,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.2 ? 0.65 : 0.4,
      dusk,
      seed: lot.seed,
    });
    return;
  }

  // Decision Landmark: Main St. Neighborhood Supper Hall with warm outdoor tables & string lights
  if (lot.archetype === 'supper_hall') {
    if (gCtx) {
      quad(gCtx, gP, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#d9cdb8', z + 0.01);
      quad(gCtx, gP, u + 0.08, v + 0.56, u + 0.92, v + 0.94, '#e6d8be', z + 0.02);
      groundShadow(gCtx, gP, u + 0.1, v + 0.1, u + 0.9, v + 0.58, z, 2.0);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.58, z, z + 1.45, '#f2e4cc', { noTop: true });
    gable(ctx, P, u + 0.06, v + 0.06, u + 0.94, v + 0.62, z + 1.45, 0.72, '#c85a3a', '#f2e4cc', 'u');
    if (lot.solar) {
      drawSlopedSolarPanel(ctx, P, u + 0.1, v + 0.09, u + 0.9, v + 0.6, z + 1.45, 0.72, 'u');
    }
    // Warm sunlit / glowing kitchen bay window facing the dining courtyard
    poly(
      ctx,
      P,
      [[u + 0.2, v + 0.59, z + 0.18], [u + 0.8, v + 0.59, z + 0.18], [u + 0.8, v + 0.59, z + 1.05], [u + 0.2, v + 0.59, z + 1.05]],
      dusk > 0.18 ? '#ffcf66' : '#ffe4a3',
    );
    // Two long communal pine tables in the front courtyard
    box(ctx, P, u + 0.16, v + 0.68, u + 0.46, v + 0.86, z + 0.02, z + 0.28, '#b57b45');
    box(ctx, P, u + 0.54, v + 0.68, u + 0.84, v + 0.86, z + 0.02, z + 0.28, '#b57b45');
    // Warm amber string-light posts & glowing bulbs over the tables
    line3(ctx, P, [u + 0.12, v + 0.9, z + 0.02], [u + 0.12, v + 0.9, z + 1.05], '#5c4632', 1.2);
    line3(ctx, P, [u + 0.88, v + 0.9, z + 0.02], [u + 0.88, v + 0.9, z + 1.05], '#5c4632', 1.2);
    line3(ctx, P, [u + 0.12, v + 0.9, z + 1.0], [u + 0.88, v + 0.9, z + 1.0], '#80644a', 0.9);
    for (let i = 0; i < 4; i++) {
      const p = P(u + 0.23 + i * 0.18, v + 0.9, z + 0.96);
      ctx.fillStyle = dusk > 0.18 ? '#ffda66' : '#fff0b0';
      ctx.beginPath();
      ctx.arc(p[0], p[1], dusk > 0.18 ? 2.4 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Decision Landmark: Main St. Co-op Market Pavilion
  if (lot.archetype === 'coop_market') {
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#d9d1c1', z + 0.01);
      groundShadow(gCtx, gP, u + 0.1, v + 0.14, u + 0.9, v + 0.78, z, 2.2);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.16, u + 0.88, v + 0.74, z, z + 1.55, '#eadcc7', { noTop: true });
    gable(ctx, P, u + 0.08, v + 0.12, u + 0.92, v + 0.78, z + 1.55, 0.78, '#289473', '#eadcc7', 'u');
    drawSlopedSolarPanel(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.76, z + 1.55, 0.78, 'u');
    // Colorful open market stalls out front
    const stallCols = ['#e05c43', '#e6a832', '#3588b8'];
    for (let i = 0; i < 3; i++) {
      const su = u + 0.14 + i * 0.25;
      poly(ctx, P, [[su, v + 0.74, z + 0.85], [su + 0.21, v + 0.74, z + 0.85], [su + 0.21, v + 0.92, z + 0.62], [su, v + 0.92, z + 0.62]], stallCols[i]);
    }
    return;
  }

  // Decision Landmark: National Franchise Chain Strip
  if (lot.archetype === 'chain_strip') {
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.56, u + 0.96, v + 0.96, '#5c6068', z + 0.01); // asphalt parking lot
      groundShadow(gCtx, gP, u + 0.08, v + 0.1, u + 0.92, v + 0.58, z, 1.8);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.58, z, z + 1.65, '#dcd9d2');
    // Loud red/blue corporate fascia sign
    box(ctx, P, u + 0.06, v + 0.08, u + 0.94, v + 0.6, z + 1.35, z + 1.78, lot.slotIndex % 2 === 0 ? '#c93838' : '#2d5ea8');
    poly(ctx, P, [[u + 0.16, v + 0.59, z + 0.1], [u + 0.84, v + 0.59, z + 0.1], [u + 0.84, v + 0.59, z + 0.95], [u + 0.16, v + 0.59, z + 0.95]], '#8ec0db');
    return;
  }

  // Organic Main Street shop scaling from L1 corner shop -> L2 brick -> L3/L4 mid-rise
  const brick = boarded
    ? '#857d75'
    : lot.owner === 'coop'
      ? '#d8c4a6'
      : ['#b5654d', '#c4835a', '#d2b48c', '#a95c48'][lot.slotIndex % 4];

  const h = lot.level >= 4 ? 4.4 : lot.level === 3 ? 3.2 : lot.level === 2 ? 2.15 : 1.55;
  const u0 = u + 0.1;
  const u1 = u + 0.9;
  const v0 = v + 0.12;
  const v1 = v + 0.82;

  const hasSolar = Boolean(lot.solar && !boarded);
  const hasGreenRoof = Boolean(!hasSolar && lot.level >= 3 && vibrant && !boarded);
  const hasNewsroom = Boolean(lot.newsroom && !boarded);
  const roofMaxV = hasNewsroom ? v1 - 0.21 : v1 - 0.12;

  if (gCtx) groundShadow(gCtx, gP, u0, v0, u1, v1, z, h);
  if (!ctx) return;
  box(ctx, P, u0, v0, u1, v1, z, z + h, brick);
  box(ctx, P, u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, z + h, z + h + 0.2, '#f5d6a5');
  quad(ctx,P,u0+0.04,v0+0.04,u1-0.04,v1-0.04,'#78675a',z+h+0.21);
  if (!hasSolar && !hasGreenRoof) box(ctx,P,u0+0.09,v0+0.14,u0+0.3,v0+0.34,z+h+0.22,z+h+0.52,'#d4d1bd');

  const shopGlass = boarded ? '#5c5853' : dusk > 0.25 ? '#ffd67a' : '#85b3cb';
  poly(
    ctx,
    P,
    [[u0 + 0.08, v1 + 0.008, z + 0.08], [u1 - 0.08, v1 + 0.008, z + 0.08], [u1 - 0.08, v1 + 0.008, z + 0.82], [u0 + 0.08, v1 + 0.008, z + 0.82]],
    shopGlass
  );
  if (boarded) {
    line3(ctx, P, [u0 + 0.08, v1 + 0.012, z + 0.1], [u1 - 0.08, v1 + 0.012, z + 0.8], '#3b2c1e', 1.4);
    line3(ctx, P, [u1 - 0.08, v1 + 0.012, z + 0.1], [u0 + 0.08, v1 + 0.012, z + 0.8], '#3b2c1e', 1.4);
  } else {
    const awningCol = worn ? '#888078' : lot.owner === 'coop' ? '#2c9b78' : AWNING_COLS[lot.awning % AWNING_COLS.length];
    poly(
      ctx,
      P,
      [[u0 + 0.04, v1, z + 0.98], [u1 - 0.04, v1, z + 0.98], [u1 - 0.04, v1 + 0.14, z + 0.76], [u0 + 0.04, v1 + 0.14, z + 0.76]],
      awningCol
    );
    for (let i = 0; i < 4; i++) {
      const a = u0 + 0.09 + i * 0.18;
      poly(ctx, P, [[a,v1,z+0.99],[a+0.08,v1,z+0.99],[a+0.08,v1+0.14,z+0.77],[a,v1+0.14,z+0.77]], '#fff3d8');
    }
  }

  if (h > 1.8) {
    drawWindowGrid(ctx, P, u0, v0, u1, v1, z + 1.05, z + h - 0.15, {
      floors: Math.max(1, Math.round((h - 1.1) / 0.95)),
      colsU: 3,
      colsV: 2,
      boarded,
      litChance: boarded ? 0 : vibrant ? (dusk > 0.2 ? 0.82 : 0.45) : 0.3,
      dusk,
      seed: lot.seed,
    });
  }

  if (hasSolar) {
    drawSolarPanel(ctx, P, u0 + 0.12, v0 + 0.12, u1 - 0.12, roofMaxV, z + h + 0.22);
  } else if (hasGreenRoof) {
    quad(ctx, P, u0 + 0.14, v0 + 0.14, u1 - 0.14, hasNewsroom ? v1 - 0.21 : v1 - 0.14, '#59a653', z + h + 0.23);
  }

  if (vibrant && !boarded && lot.seed > 0.35) {
    const p = P(u + 0.3, v + 0.91, z + 0.35);
    ctx.fillStyle = '#e5684b';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (lot.newsroom && !boarded) {
    // Rooftop Cedar Valley Gazette reader-owned press marquee
    const signZ = z + h + 0.22;
    box(ctx, P, u0 + 0.14, v1 - 0.16, u1 - 0.14, v1 - 0.04, signZ, signZ + 0.48, '#f5efe0');
    poly(
      ctx,
      P,
      [[u0 + 0.18, v1 - 0.03, signZ + 0.1], [u1 - 0.18, v1 - 0.03, signZ + 0.1], [u1 - 0.18, v1 - 0.03, signZ + 0.38], [u0 + 0.18, v1 - 0.03, signZ + 0.38]],
      '#1e7a62'
    );
  }
}

function drawTechPlateauLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  if (lot.level === 0) {
    if (!ctx) return;
    drawTree(ctx, P, u + 0.35, v + 0.35, z, 0.78, season, true, lot.seed);
    drawTree(ctx, P, u + 0.72, v + 0.68, z, 0.72, season, true, lot.seed + 0.2);
    return;
  }

  const isShared = lot.owner === 'shared';
  const bodyCol = '#3b4250';
  const accentCol = isShared ? '#2fd19b' : '#b25cff';
  const h = lot.level >= 3 ? 2.45 : 1.85;

  if (gCtx) {
    quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#8a8d94', z + 0.01, '#585c63');
    groundShadow(gCtx, gP, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z, h);
  }
  if (!ctx) return;
  box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z, z + h, bodyCol);

  poly(
    ctx,
    P,
    [[u + 0.12, v + 0.89, z + h - 0.45], [u + 0.88, v + 0.89, z + h - 0.45], [u + 0.88, v + 0.89, z + h - 0.3], [u + 0.12, v + 0.89, z + h - 0.3]],
    accentCol
  );
  poly(
    ctx,
    P,
    [[u + 0.93, v + 0.15, z + h - 0.45], [u + 0.93, v + 0.84, z + h - 0.45], [u + 0.93, v + 0.84, z + h - 0.3], [u + 0.93, v + 0.15, z + h - 0.3]],
    shade(accentCol, 0.8)
  );

  if (lot.power === 'solar') {
    const solarMaxV = lot.cooling === 'river' || lot.cooling === 'closed' ? v + 0.46 : v + 0.8;
    drawSolarPanel(ctx, P, u + 0.15, v + 0.16, u + 0.85, solarMaxV, z + h);
  } else if (lot.power === 'gas') {
    box(ctx, P, u + 0.25, v + 0.24, u + 0.43, v + 0.42, z + h, z + h + 0.85, '#686b73');
    box(ctx, P, u + 0.56, v + 0.24, u + 0.74, v + 0.42, z + h, z + h + 0.95, '#686b73');
  }

  if (lot.cooling === 'river') {
    box(ctx, P, u + 0.2, v + 0.52, u + 0.52, v + 0.78, z + h, z + h + 0.7, '#cfd4dc');
  } else if (lot.cooling === 'closed') {
    box(ctx, P, u + 0.18, v + 0.56, u + 0.8, v + 0.74, z + h, z + h + 0.32, '#8fa6ba');
  }

  if (dusk > 0.25) {
    const p = P(u + 0.5, v + 0.9, z + h - 0.35);
    ctx.fillStyle = isShared ? 'rgba(47,209,155,0.22)' : 'rgba(178,92,255,0.24)';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vegetated earth acoustic berm + buffer trees along town-facing ridge edges
  if (lot.noiseCapped) {
    if (lot.slotIndex >= 3) {
      box(ctx, P, u + 0.04, v + 0.89, u + 0.96, v + 0.99, z, z + 0.44, '#5a944d');
      drawTree(ctx, P, u + 0.3, v + 0.94, z + 0.35, 0.46, season, true, lot.seed);
      drawTree(ctx, P, u + 0.72, v + 0.94, z + 0.35, 0.44, season, true, lot.seed + 0.3);
    }
    if (lot.slotIndex === 2 || lot.slotIndex === 5) {
      box(ctx, P, u + 0.9, v + 0.05, u + 0.99, v + 0.95, z, z + 0.44, '#5a944d');
    }
  }
}

function drawEnergySiteLot(ctx, P, gCtx, gP, u, v, z, lot) {
  if (lot.archetype === 'solar_field') {
    // Municipal Solar Microgrid Field + Megapack Battery Containers!
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#87b36a', z + 0.01);
      if (lot.slotIndex === 2) {
        quad(gCtx, gP, u + 0.08, v + 0.08, u + 0.92, v + 0.92, '#c5c9cc', z + 0.02);
      }
    }
    if (!ctx) return;
    if (lot.slotIndex === 2) {
      // Megapack battery bank (back container + bar before front container + bar)
      box(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.44, z + 0.02, z + 0.95, '#eef3f5');
      poly(ctx, P, [[u + 0.2, v + 0.45, z + 0.6], [u + 0.78, v + 0.45, z + 0.6], [u + 0.78, v + 0.45, z + 0.75], [u + 0.2, v + 0.45, z + 0.75]], '#2cc98d');
      box(ctx, P, u + 0.14, v + 0.54, u + 0.86, v + 0.8, z + 0.02, z + 0.95, '#eef3f5');
      poly(ctx, P, [[u + 0.2, v + 0.81, z + 0.6], [u + 0.78, v + 0.81, z + 0.6], [u + 0.78, v + 0.81, z + 0.75], [u + 0.2, v + 0.81, z + 0.75]], '#2cc98d');
    } else {
      // Dual angled solar array rows
      drawSolarPanel(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.46, z + 0.24);
      drawSolarPanel(ctx, P, u + 0.1, v + 0.54, u + 0.9, v + 0.88, z + 0.24);
    }
    return;
  }

  if (lot.archetype === 'diesel_yard') {
    // Emergency Diesel Generator Containers!
    if (gCtx) quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#757578', z + 0.01);
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.16, u + 0.86, v + 0.46, z, z + 0.95, '#d9a42b');
    box(ctx, P, u + 0.65, v + 0.22, u + 0.77, v + 0.34, z + 0.95, z + 1.85, '#3b3c40');
    box(ctx, P, u + 0.12, v + 0.54, u + 0.86, v + 0.84, z, z + 0.95, '#c79222');
    box(ctx, P, u + 0.65, v + 0.6, u + 0.77, v + 0.72, z + 0.95, z + 1.85, '#3b3c40');
    return;
  }

  if (lot.archetype === 'gas_peaker') {
    if (gCtx) quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#87888c', z + 0.01);
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, z + 1.35, '#7c818a');
    box(ctx, P, u + 0.58, v + 0.24, u + 0.76, v + 0.42, z + 1.35, z + 2.5, '#b84c3e');
  }
}

function drawCoopSiteLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  if (lot.archetype === 'bot_library') {
    // Town Bot Lending Shed: warm timber shed, emerald solar roof & shared bots charging out front
    if (gCtx) {
      quad(gCtx, gP, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#d4d0c2', z + 0.01);
      quad(gCtx, gP, u + 0.1, v + 0.64, u + 0.9, v + 0.93, '#b8c4bc', z + 0.02);
      groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.9, v + 0.66, z, 1.85);
      for (let i = 0; i < 3; i++) {
        const bu = u + 0.19 + i * 0.25;
        quad(gCtx, gP, bu - 0.02, v + 0.72, bu + 0.14, v + 0.88, '#2cc98d', z + 0.03);
      }
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.64, z, z + 1.38, '#e8dcc7', { noTop: true });
    gable(ctx, P, u + 0.06, v + 0.08, u + 0.94, v + 0.68, z + 1.38, 0.62, '#249470', '#e8dcc7', 'u');
    drawSlopedSolarPanel(ctx, P, u + 0.09, v + 0.1, u + 0.91, v + 0.66, z + 1.38, 0.62, 'u');
    // Three open tool/bot lending bays
    for (let i = 0; i < 3; i++) {
      const bu = u + 0.15 + i * 0.24;
      poly(
        ctx,
        P,
        [[bu, v + 0.65, z + 0.04], [bu + 0.19, v + 0.65, z + 0.04], [bu + 0.19, v + 0.65, z + 0.84], [bu, v + 0.65, z + 0.84]],
        dusk > 0.2 ? '#f7d883' : '#354952',
      );
    }
    // Shared yard & heavy-lift bots docked on charging pads out front
    const botCols = ['#29b885', '#e3a030', '#3d99c7'];
    for (let i = 0; i < 3; i++) {
      const bu = u + 0.19 + i * 0.25;
      box(ctx, P, bu, v + 0.74, bu + 0.12, v + 0.86, z + 0.03, z + 0.36, botCols[i]);
    }
    return;
  }

  if (lot.archetype === 'coop_commons' || lot.archetype === 'coop_annex') {
    const h = lot.archetype === 'coop_commons' ? (lot.level >= 3 ? 2.7 : 2.05) : 1.55;
    if (gCtx) {
      quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#d4d0c2', z + 0.01);
      groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z, h);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z, z + h, lot.archetype === 'coop_commons' ? '#ede6d8' : '#d6c4b0');
    box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z + h, z + h + 0.26, '#269e78');
    drawWindowGrid(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 0.2, z + h - 0.15, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.2 ? 0.9 : 0.6,
      dusk,
      seed: lot.seed,
    });
    if (lot.solar) {
      drawSolarPanel(ctx, P, u + 0.18, v + 0.2, u + 0.82, v + 0.78, z + h + 0.26);
    }
    return;
  }

  const boarded = lot.condition === 'boarded';
  if (gCtx) {
    quad(gCtx, gP, u + 0.05, v + 0.05, u + 0.95, v + 0.95, boarded ? '#8f8876' : '#aba495', z + 0.01);
    groundShadow(gCtx, gP, u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, 1.5);
  }
  if (!ctx) return;
  box(ctx, P, u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, z + 1.15, boarded ? '#7e6c63' : '#9c5b48', { noTop: true });
  gable(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.82, z + 1.15, 0.55, '#595550', '#9c5b48', 'u');
  if (boarded) {
    line3(ctx, P, [u + 0.3, v + 0.81, z + 0.1], [u + 0.7, v + 0.81, z + 0.85], '#3d2c1e', 1.4);
    line3(ctx, P, [u + 0.7, v + 0.81, z + 0.1], [u + 0.3, v + 0.81, z + 0.85], '#3d2c1e', 1.4);
  }
}

function drawDepotLot(ctx, P, gCtx, gP, u, v, z, lot) {
  const boarded = lot.condition === 'boarded';
  if (gCtx) quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#9c9a92', z + 0.01);

  if (lot.archetype === 'robot_coop') {
    if (gCtx) groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.9, v + 0.76, z, 1.9);
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.74, z, z + 1.65, '#dfd9cb');
    box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.76, z + 1.65, z + 1.9, '#289c78');
    poly(ctx, P, [[u + 0.2, v + 0.75, z], [u + 0.45, v + 0.75, z], [u + 0.45, v + 0.75, z + 0.92], [u + 0.2, v + 0.75, z + 0.92]], '#313f47');
    poly(ctx, P, [[u + 0.55, v + 0.75, z], [u + 0.8, v + 0.75, z], [u + 0.8, v + 0.75, z + 0.92], [u + 0.55, v + 0.75, z + 0.92]], '#313f47');
    box(ctx, P, u + 0.34, v + 0.8, u + 0.52, v + 0.92, z, z + 0.38, '#e3a030');
    if (lot.solar) drawSolarPanel(ctx, P, u + 0.18, v + 0.18, u + 0.82, v + 0.68, z + 1.9);
    return;
  }

  if (lot.archetype === 'makers_guild') {
    // Warm sunlit brick workshop with clerestory sawtooth roof
    if (gCtx) groundShadow(gCtx, gP, u + 0.12, v + 0.14, u + 0.88, v + 0.8, z, 1.8);
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.8, z, z + 1.4, '#c27150', { noTop: true });
    gable(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.82, z + 1.4, 0.65, '#467a69', '#c27150', 'u');
    drawSlopedSolarPanel(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.8, z + 1.4, 0.65, 'u');
    return;
  }

  if (lot.archetype === 'lights_out_factory') {
    // Sealed windowless robotic contract factory behind a keycard fence
    if (gCtx) {
      quad(gCtx, gP, u + 0.05, v + 0.05, u + 0.95, v + 0.95, '#686d76', z + 0.01, '#464a52');
      groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.9, v + 0.8, z, 1.9);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.8, z, z + 1.8, '#4e5563');
    box(ctx, P, u + 0.16, v + 0.22, u + 0.44, v + 0.46, z + 1.8, z + 2.15, '#6c7482');
    poly(ctx, P, [[u + 0.14, v + 0.81, z + 1.38], [u + 0.86, v + 0.81, z + 1.38], [u + 0.86, v + 0.81, z + 1.5], [u + 0.14, v + 0.81, z + 1.5]], '#58b8e6');
    line3(ctx, P, [u + 0.08, v + 0.92, z + 0.22], [u + 0.92, v + 0.92, z + 0.22], '#9ca4b0', 1.2);
    return;
  }

  if (lot.archetype === 'corp_warehouse') {
    // Windowless grey automated logistics warehouse
    if (gCtx) groundShadow(gCtx, gP, u + 0.06, v + 0.08, u + 0.94, v + 0.86, z, 1.9);
    if (!ctx) return;
    box(ctx, P, u + 0.06, v + 0.08, u + 0.94, v + 0.86, z, z + 1.75, '#737882');
    poly(ctx, P, [[u + 0.14, v + 0.87, z], [u + 0.36, v + 0.87, z], [u + 0.36, v + 0.87, z + 0.72], [u + 0.14, v + 0.87, z + 0.72]], '#383c42');
    poly(ctx, P, [[u + 0.62, v + 0.87, z], [u + 0.84, v + 0.87, z], [u + 0.84, v + 0.87, z + 0.72], [u + 0.62, v + 0.87, z + 0.72]], '#383c42');
    return;
  }

  if (lot.archetype === 'robot_corp') {
    if (gCtx) groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.9, v + 0.76, z, 1.8);
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.76, z, z + 1.7, '#454a57');
    poly(ctx, P, [[u + 0.14, v + 0.77, z + 1.3], [u + 0.86, v + 0.77, z + 1.3], [u + 0.86, v + 0.77, z + 1.48], [u + 0.14, v + 0.77, z + 1.48]], '#a653f5');
    box(ctx, P, u + 0.58, v + 0.8, u + 0.74, v + 0.92, z, z + 0.36, '#8b4be0');
    return;
  }

  if (!ctx) return;
  box(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.78, z, z + 1.25, boarded ? '#7b756d' : '#a88f76');
  gable(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.82, z + 1.25, 0.65, '#416076', '#dba56a');
  for (const a of [u + 0.22, u + 0.56]) {
    poly(ctx, P, [[a,v+0.79,z],[a+0.22,v+0.79,z],[a+0.22,v+0.79,z+0.92],[a,v+0.79,z+0.92]], '#354452', '#f4d288');
  }
  if (boarded) {
    line3(ctx, P, [u + 0.25, v + 0.79, z + 0.15], [u + 0.75, v + 0.79, z + 0.9], '#3c2c1f', 1.4);
  }
}

function drawCivicSquareLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk, vitality) {
  const vibrant = lot.condition === 'vibrant';
  const worn = lot.condition === 'worn';

  // Decision Landmark: Ugly Self-Storage Units right on the square!
  if (lot.archetype === 'storage_units') {
    if (gCtx) quad(gCtx, gP, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#8d8c87', z + 0.01);
    if (!ctx) return;
    box(ctx, P, u + 0.08, v + 0.12, u + 0.92, v + 0.48, z, z + 1.05, '#d6ccb8');
    // Back row orange roll-up garage doors (drawn before front building)
    for (let i = 0; i < 3; i++) {
      const du = u + 0.14 + i * 0.26;
      poly(ctx, P, [[du, v + 0.49, z + 0.05], [du + 0.19, v + 0.49, z + 0.05], [du + 0.19, v + 0.49, z + 0.75], [du, v + 0.49, z + 0.75]], '#d6742b');
    }
    box(ctx, P, u + 0.08, v + 0.56, u + 0.92, v + 0.9, z, z + 1.05, '#d6ccb8');
    for (let i = 0; i < 3; i++) {
      const du = u + 0.14 + i * 0.26;
      poly(ctx, P, [[du, v + 0.91, z + 0.05], [du + 0.19, v + 0.91, z + 0.05], [du + 0.19, v + 0.91, z + 0.75], [du, v + 0.91, z + 0.75]], '#d6742b');
    }
    return;
  }

  // Decision Landmark: Corporate Glass Conference Center
  if (lot.archetype === 'corp_conference') {
    if (gCtx) {
      quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#b8bdc4', z + 0.01);
      groundShadow(gCtx, gP, u + 0.1, v + 0.1, u + 0.9, v + 0.88, z, 2.7);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.88, z, z + 2.6, '#62839e');
    drawWindowGrid(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.88, z + 0.2, z + 2.4, {
      floors: 3,
      colsU: 3,
      colsV: 3,
      litChance: 0.5,
      dusk,
      seed: lot.seed,
    });
    return;
  }

  if (lot.slotIndex === 0) {
    const h = lot.archetype === 'commons_hall' ? 2.65 : vibrant ? 2.3 : 1.75;
    if (gCtx) {
      quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#d4cec0', z + 0.01);
      groundShadow(gCtx, gP, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, h);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + h, lot.archetype === 'commons_hall' ? '#f5efe2' : '#dad2c2');
    // The square's copper clock tower is visible above the shop roofs.
    const roof = lot.archetype === 'commons_hall' ? '#178168' : '#235667';
    const floor = z + h;
    drawWindowGrid(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 0.25, z + h - 0.15, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: worn ? 0.15 : dusk > 0.2 ? 0.85 : 0.45,
      dusk,
      seed: lot.seed,
    });
    box(ctx, P, u+0.09,v+0.11,u+0.91,v+0.87,floor,floor+0.22,roof);
    if (lot.solar) {
      drawSolarPanel(ctx, P, u + 0.12, v + 0.14, u + 0.27, v + 0.84, floor + 0.22);
      drawSolarPanel(ctx, P, u + 0.31, v + 0.14, u + 0.86, v + 0.27, floor + 0.22);
    }
    box(ctx, P, u+0.30,v+0.29,u+0.70,v+0.69,floor+0.22,floor+2.25,'#f6dcaa');
    box(ctx, P, u+0.26,v+0.25,u+0.74,v+0.73,floor+2.15,floor+2.4,roof);
    for (const [a,b,dir] of [[0.50,0.70,1],[0.71,0.49,-1]]) {
      ctx.save();
      ctx.translate(...P(u+a,v+b,floor+1.36));
      ctx.transform(1,dir*0.5,0,1,0,0);
      ctx.fillStyle = dusk > 0.2 ? '#ffdb70' : '#fff9e2';
      ctx.strokeStyle = '#28424d';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0,0,4.9,0,2*Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2.7,-1.2);
      ctx.lineTo(0,0);
      ctx.lineTo(1,-3.4);
      ctx.stroke();
      ctx.restore();
    }
    const tip = [u+0.50,v+0.49,floor+4.04];
    const corner = [u+0.74,v+0.73,floor+2.4];
    poly(ctx,P,[[u+0.26,v+0.73,floor+2.4],corner,tip],'#3b9690');
    poly(ctx,P,[[u+0.74,v+0.25,floor+2.4],corner,tip],roof);
    line3(ctx,P,tip,[u+0.5,v+0.49,floor+5.15],'#825332',1.4);
    poly(ctx,P,[[u+0.5,v+0.49,floor+5.15],[u+0.85,v+0.49,floor+5.1],[u+0.5,v+0.49,floor+4.48]],'#fc653a');
    return;
  }

  if (gCtx) {
    quad(gCtx, gP, u + 0.02, v + 0.02, u + 0.98, v + 0.98, worn ? '#9aa07d' : '#7eb862', z + 0.01);
    quad(gCtx, gP, u + 0.18, v + 0.18, u + 0.82, v + 0.82, '#d8d2c3', z + 0.02);
    if (lot.slotIndex === 3) {
      quad(gCtx, gP, u + 0.32, v + 0.32, u + 0.68, v + 0.68, worn ? '#8e8a80' : '#58b3d6', z + 0.08, '#ece6d8');
    }
  }
  if (!ctx) return;

  if (lot.slotIndex !== 3) {
    if ((vibrant && vitality >= 62) || lot.archetype === 'commons_hall') {
      const tentCol = lot.slotIndex === 1 ? '#d95d43' : '#e0a534';
      box(ctx, P, u + 0.25, v + 0.28, u + 0.72, v + 0.68, z + 0.02, z + 0.65, '#f2ede2', { noTop: true });
      gable(ctx, P, u + 0.22, v + 0.25, u + 0.75, v + 0.71, z + 0.65, 0.45, tentCol, '#f2ede2', 'u');
    } else {
      drawTree(ctx, P, u + 0.5, v + 0.5, z, 0.82, season, false, lot.seed);
    }
  }

  if (lot.festival && !worn) {
    // Festive Commons Charter / Post-Labor lantern garland & banner posts across Town Square
    line3(ctx, P, [u + 0.14, v + 0.14, z], [u + 0.14, v + 0.14, z + 1.1], '#5e4c3a', 1.2);
    line3(ctx, P, [u + 0.86, v + 0.86, z], [u + 0.86, v + 0.86, z + 1.1], '#5e4c3a', 1.2);
    line3(ctx, P, [u + 0.14, v + 0.14, z + 1.05], [u + 0.86, v + 0.86, z + 1.05], '#f2c14e', 1.1);
    const cols = ['#28a87e', '#f2b844', '#e8684a'];
    for (let i = 0; i < 3; i++) {
      const f = 0.28 + i * 0.22;
      const p = P(u + f, v + f, z + 0.98);
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.arc(p[0], p[1], 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSchoolLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  if (lot.archetype === 'youth_guild') {
    // Warm cedar & brick Youth Craft & Robotics Wing with solar roof and courtyard
    if (gCtx) {
      quad(gCtx, gP, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#89b86c', z + 0.01);
      quad(gCtx, gP, u + 0.1, v + 0.62, u + 0.9, v + 0.94, '#d9cfbc', z + 0.02);
      groundShadow(gCtx, gP, u + 0.12, v + 0.12, u + 0.88, v + 0.72, z, 2.1);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.12, u + 0.88, v + 0.72, z, z + 1.45, '#e6d3b8', { noTop: true });
    gable(ctx, P, u + 0.08, v + 0.08, u + 0.92, v + 0.76, z + 1.45, 0.7, '#2c8a72', '#e6d3b8', 'u');
    drawSlopedSolarPanel(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.74, z + 1.45, 0.7, 'u');
    poly(
      ctx,
      P,
      [[u + 0.2, v + 0.73, z + 0.18], [u + 0.8, v + 0.73, z + 0.18], [u + 0.8, v + 0.73, z + 1.15], [u + 0.2, v + 0.73, z + 1.15]],
      dusk > 0.2 ? '#ffd97d' : '#96d0de'
    );
    // Tiny youth robotics workbench & bot in courtyard
    box(ctx, P, u + 0.26, v + 0.78, u + 0.5, v + 0.89, z + 0.02, z + 0.34, '#e39d34');
    return;
  }

  const h = lot.level >= 3 ? 2.3 : 1.75;
  if (gCtx) {
    quad(gCtx, gP, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#c7c2b3', z + 0.01);
    groundShadow(gCtx, gP, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, h);
  }
  if (!ctx) return;
  box(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + h, lot.archetype === 'school_open_ai' ? '#cf7355' : '#b86850');
  drawWindowGrid(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z + 0.2, z + h - 0.15, {
    floors: 2,
    colsU: 3,
    colsV: 2,
    litChance: dusk > 0.25 ? 0.65 : 0.4,
    dusk,
    seed: lot.seed,
  });
  if (lot.archetype === 'school_open_ai') {
    box(ctx, P, u + 0.2, v + 0.24, u + 0.8, v + 0.72, z + h, z + h + 0.38, '#55b0b8');
    if (lot.solar) drawSolarPanel(ctx, P, u + 0.24, v + 0.28, u + 0.76, v + 0.68, z + h + 0.38);
  } else if (lot.archetype === 'school_helix') {
    box(ctx, P, u + 0.22, v + 0.24, u + 0.78, v + 0.72, z + h, z + h + 0.3, '#8f59d9');
    if (lot.solar) drawSolarPanel(ctx, P, u + 0.26, v + 0.28, u + 0.74, v + 0.68, z + h + 0.3);
  } else if (lot.solar) {
    drawSolarPanel(ctx, P, u + 0.16, v + 0.2, u + 0.84, v + 0.74, z + h);
  }
}

function drawClinicLot(ctx, P, gCtx, gP, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';

  if (lot.archetype === 'soccer_park') {
    // Floodlit Youth Soccer Pitch & Park!
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#4da852', z + 0.01, '#eef5ee');
      line3(gCtx, gP, [u + 0.5, v + 0.08, z + 0.03], [u + 0.5, v + 0.92, z + 0.03], 'rgba(255,255,255,0.85)', 1.2);
    }
    if (!ctx) return;
    // Floodlight poles
    line3(ctx, P, [u + 0.1, v + 0.1, z], [u + 0.1, v + 0.1, z + 1.5], '#47505c', 1.4);
    line3(ctx, P, [u + 0.9, v + 0.9, z], [u + 0.9, v + 0.9, z + 1.5], '#47505c', 1.4);
    return;
  }

  if (lot.archetype === 'pharmacy_coop') {
    // Open Compounding Pharmacy Co-op: crisp white-and-teal apothecary hall with rooftop green cross & herb planters
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#84b96c', z + 0.01);
      quad(gCtx, gP, u + 0.09, v + 0.09, u + 0.91, v + 0.91, '#dfd9cb', z + 0.02);
      groundShadow(gCtx, gP, u + 0.14, v + 0.14, u + 0.86, v + 0.76, z, 1.9);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.14, u + 0.86, v + 0.76, z, z + 1.65, '#f5f7f3');
    box(ctx, P, u + 0.11, v + 0.11, u + 0.89, v + 0.79, z + 1.65, z + 1.88, '#239472');
    // Rooftop emerald apothecary cross on cream medallion
    quad(ctx, P, u + 0.3, v + 0.26, u + 0.7, v + 0.64, '#fffbef', z + 1.9);
    quad(ctx, P, u + 0.45, v + 0.32, u + 0.55, v + 0.58, '#1f9d73', z + 1.92);
    quad(ctx, P, u + 0.36, v + 0.4, u + 0.64, v + 0.5, '#1f9d73', z + 1.92);
    // Sunlit glass compounding bay
    poly(
      ctx,
      P,
      [[u + 0.22, v + 0.77, z + 0.18], [u + 0.78, v + 0.77, z + 0.18], [u + 0.78, v + 0.77, z + 1.25], [u + 0.22, v + 0.77, z + 1.25]],
      dusk > 0.2 ? '#ffe08a' : '#96d7de',
    );
    // Raised medicinal herb planter boxes out front
    box(ctx, P, u + 0.16, v + 0.82, u + 0.44, v + 0.92, z + 0.02, z + 0.24, '#8f6948', { top: '#479c59' });
    box(ctx, P, u + 0.56, v + 0.82, u + 0.84, v + 0.92, z + 0.02, z + 0.24, '#8f6948', { top: '#479c59' });
    return;
  }

  if (lot.archetype === 'care_pavilion') {
    // Sunlit Preventive Care & Rehab Pavilion with garden terrace and glass atrium
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#84b96c', z + 0.01);
      quad(gCtx, gP, u + 0.1, v + 0.1, u + 0.9, v + 0.9, '#dfd8c8', z + 0.02);
      groundShadow(gCtx, gP, u + 0.14, v + 0.14, u + 0.86, v + 0.8, z, 2.2);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.14, u + 0.86, v + 0.8, z, z + 1.85, '#f3f5ef');
    box(ctx, P, u + 0.12, v + 0.12, u + 0.88, v + 0.82, z + 1.85, z + 2.08, '#28997c');
    quad(ctx, P, u + 0.2, v + 0.2, u + 0.8, v + 0.74, '#62b368', z + 2.1);
    if (lot.pharmacyAnnex) {
      quad(ctx, P, u + 0.36, v + 0.3, u + 0.64, v + 0.58, '#fffbef', z + 2.12);
      quad(ctx, P, u + 0.46, v + 0.34, u + 0.54, v + 0.54, '#1f9d73', z + 2.14);
      quad(ctx, P, u + 0.4, v + 0.4, u + 0.6, v + 0.48, '#1f9d73', z + 2.14);
      box(ctx, P, u + 0.18, v + 0.83, u + 0.52, v + 0.92, z + 0.02, z + 0.22, '#8f6948', { top: '#479c59' });
    }
    poly(
      ctx,
      P,
      [[u + 0.22, v + 0.81, z + 0.22], [u + 0.78, v + 0.81, z + 0.22], [u + 0.78, v + 0.81, z + 1.52], [u + 0.22, v + 0.81, z + 1.52]],
      dusk > 0.2 ? '#ffe08a' : '#8ed1d9'
    );
    drawTree(ctx, P, u + 0.82, v + 0.86, z, 0.45, season, false, lot.seed);
    return;
  }

  if (gCtx) quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#cbc6b8', z + 0.01);

  if (lot.archetype === 'hybrid_clinic') {
    if (gCtx) groundShadow(gCtx, gP, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, 2.3);
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.1, '#f4f6f4');
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 2.1, z + 2.32, '#2d9e7b');
    quad(ctx, P, u + 0.44, v + 0.3, u + 0.56, v + 0.7, '#d9534f', z + 2.35);
    quad(ctx, P, u + 0.3, v + 0.44, u + 0.7, v + 0.56, '#d9534f', z + 2.35);
    drawWindowGrid(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 0.2, z + 1.9, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: 0.8,
      dusk,
      seed: lot.seed,
    });
    return;
  }

  if (!ctx) return;

  if (lot.archetype === 'ai_kiosk') {
    box(ctx, P, u + 0.18, v + 0.18, u + 0.82, v + 0.82, z, z + 1.55, '#dde3ec');
    poly(ctx, P, [[u + 0.2, v + 0.83, z + 0.9], [u + 0.8, v + 0.83, z + 0.9], [u + 0.8, v + 0.83, z + 1.18], [u + 0.2, v + 0.83, z + 1.18]], '#9f52eb');
    return;
  }

  box(ctx, P, u + 0.2, v + 0.22, u + 0.8, v + 0.78, z, z + 1.2, boarded ? '#8f8980' : '#ebe6db');
  if (!boarded) {
    drawWindowGrid(ctx, P, u+0.2, v+0.22, u+0.8, v+0.78, z+0.1, z+1.1, {floors:1, colsU:3, dusk});
    box(ctx, P, u+0.16,v+0.18,u+0.84,v+0.82,z+1.2,z+1.41,'#328595');
    quad(ctx, P, u+0.28,v+0.44,u+0.72,v+0.56,'#fffcdd',z+1.43);
    quad(ctx, P, u+0.44,v+0.28,u+0.56,v+0.72,'#fffcdd',z+1.43);
  }
  if (boarded) {
    line3(ctx, P, [u + 0.3, v + 0.79, z + 0.15], [u + 0.7, v + 0.79, z + 0.85], '#3d2c1e', 1.3);
  }
}

function drawWetlandBankLot(ctx, P, gCtx, gP, u, v, z, lot, season) {
  if (lot.archetype === 'music_theater') {
    // Human-Stage Music & Theater Loft by the Cedar River
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#7cb86c', z + 0.01);
      quad(gCtx, gP, u + 0.1, v + 0.1, u + 0.9, v + 0.9, '#e0d3be', z + 0.02);
      groundShadow(gCtx, gP, u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, 2.3);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.16, u + 0.86, v + 0.8, z, z + 1.65, '#f2e2c8', { noTop: true });
    gable(ctx, P, u + 0.09, v + 0.12, u + 0.91, v + 0.84, z + 1.65, 0.85, '#c4553d', '#f2e2c8', 'v');
    drawSlopedSolarPanel(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.82, z + 1.65, 0.85, 'v');
    // Glowing warm stage entrance
    poly(
      ctx,
      P,
      [[u + 0.24, v + 0.81, z + 0.14], [u + 0.76, v + 0.81, z + 0.14], [u + 0.76, v + 0.81, z + 1.28], [u + 0.24, v + 0.81, z + 1.28]],
      '#ffd578'
    );
    return;
  }

  if (lot.archetype === 'hologram_arena') {
    // Commercial Touring Hologram Venue — dark sleek cube with magenta & cyan bands
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#656975', z + 0.01);
      groundShadow(gCtx, gP, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, 2.4);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.15, '#303445');
    poly(ctx, P, [[u + 0.14, v + 0.85, z + 1.45], [u + 0.86, v + 0.85, z + 1.45], [u + 0.86, v + 0.85, z + 1.68], [u + 0.14, v + 0.85, z + 1.68]], '#d652f0');
    poly(ctx, P, [[u + 0.14, v + 0.85, z + 1.78], [u + 0.86, v + 0.85, z + 1.78], [u + 0.86, v + 0.85, z + 1.94], [u + 0.14, v + 0.85, z + 1.94]], '#4ee6f5');
    return;
  }

  if (lot.archetype === 'private_spa') {
    // Walled Private Riverfront Longevity Spa with private turquoise pool
    if (gCtx) {
      quad(gCtx, gP, u + 0.05, v + 0.05, u + 0.95, v + 0.95, '#d6d1c6', z + 0.01, '#8c877c');
      groundShadow(gCtx, gP, u + 0.14, v + 0.12, u + 0.86, v + 0.58, z, 1.8);
      quad(gCtx, gP, u + 0.2, v + 0.66, u + 0.8, v + 0.88, '#4bc7e0', z + 0.04, '#f0ece2');
    }
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.12, u + 0.86, v + 0.58, z, z + 1.55, '#f6f3ec');
    box(ctx, P, u + 0.12, v + 0.1, u + 0.88, v + 0.6, z + 1.55, z + 1.72, '#8b99a8');
    return;
  }

  if (lot.archetype === 'climate_river_hall') {
    // River-Cooled University Climate Compute Hall: slate racks, cooling towers & intake pipes to Cedar River
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#899099', z + 0.01, '#5d646e');
      groundShadow(gCtx, gP, u + 0.1, v + 0.12, u + 0.86, v + 0.82, z, 2.1);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.84, v + 0.82, z, z + 1.75, '#425263');
    // Cooling condenser box on roof
    box(ctx, P, u + 0.2, v + 0.24, u + 0.56, v + 0.62, z + 1.75, z + 2.35, '#cfd6de');
    // Glowing blue weather-compute status stripe
    poly(
      ctx,
      P,
      [[u + 0.14, v + 0.83, z + 1.18], [u + 0.8, v + 0.83, z + 1.18], [u + 0.8, v + 0.83, z + 1.38], [u + 0.14, v + 0.83, z + 1.38]],
      '#58c8f0',
    );
    // River-water cooling intake & warm discharge pipes angling east into Cedar River
    line3(ctx, P, [u + 0.84, v + 0.34, z + 0.35], [u + 1.04, v + 0.34, z - 0.15], '#9ea8b4', 2.4);
    line3(ctx, P, [u + 0.84, v + 0.6, z + 0.35], [u + 1.04, v + 0.6, z - 0.15], '#7a8a9c', 2.4);
    return;
  }

  if (lot.archetype === 'arts_conservatory' || lot.archetype === 'science_lab') {
    const isScience = lot.archetype === 'science_lab';
    if (gCtx) {
      quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#76b56d', z + 0.01);
      quad(gCtx, gP, u + 0.1, v + 0.1, u + 0.9, v + 0.9, '#ddd5c5', z + 0.02);
      groundShadow(gCtx, gP, u + 0.14, v + 0.16, u + 0.86, v + 0.82, z, 2.2);
    }
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.16, u + 0.86, v + 0.82, z, z + 1.55, isScience ? '#e6eff2' : '#f2e6d3', { noTop: true });
    gable(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 1.55, 0.72, isScience ? '#2b889c' : '#c96545', '#f2e6d3', 'u');
    drawSlopedSolarPanel(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 1.55, 0.72, 'u');
    // Sunlit glass atrium window overlooking the river
    poly(
      ctx,
      P,
      [[u + 0.24, v + 0.83, z + 0.18], [u + 0.76, v + 0.83, z + 0.18], [u + 0.76, v + 0.83, z + 1.2], [u + 0.24, v + 0.83, z + 1.2]],
      isScience ? '#7dd4df' : '#ffd88a'
    );
    if (lot.climateSolar) {
      // Elevated solar carport cleanly in front of the dry closed-loop climate lab
      line3(ctx, P, [u + 0.12, v + 0.91, z + 0.02], [u + 0.12, v + 0.91, z + 0.44], '#61707a', 1.2);
      line3(ctx, P, [u + 0.46, v + 0.91, z + 0.02], [u + 0.46, v + 0.91, z + 0.44], '#61707a', 1.2);
      drawSolarPanel(ctx, P, u + 0.08, v + 0.85, u + 0.5, v + 0.97, z + 0.44);
    }
    return;
  }

  if (lot.archetype === 'wetland_park') {
    // Lush willow marsh + wooden boardwalk trail along Cedar River
    if (gCtx) {
      quad(gCtx, gP, u + 0.05, v + 0.05, u + 0.95, v + 0.95, '#60a862', z + 0.01);
      quad(gCtx, gP, u + 0.42, v + 0.02, u + 0.62, v + 0.98, '#b58d5b', z + 0.04, '#87653e');
    }
    if (!ctx) return;
    drawTree(ctx, P, u + 0.24, v + 0.4, z, 0.7, season, false, lot.seed);
    drawTree(ctx, P, u + 0.8, v + 0.7, z, 0.62, season, false, lot.seed + 0.2);
  } else if (lot.seed > 0.5 && ctx) {
    drawTree(ctx, P, u + 0.5, v + 0.5, z, 0.6, season, false, lot.seed);
  }
}

function drawFarmLot(ctx, P, gCtx, gP, u, v, z, lot, season) {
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

  if (gCtx) quad(gCtx, gP, u + 0.04, v + 0.04, u + 0.96, v + 0.96, soilCol, z + 0.01);

  if (lot.archetype === 'agritech_silo') {
    // Industrial steel agritech grain silos + flat corporate depot
    if (gCtx) quad(gCtx, gP, u + 0.06, v + 0.06, u + 0.94, v + 0.94, '#92969c', z + 0.01);
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.2, u + 0.62, v + 0.78, z, z + 1.35, '#7e8694');
    box(ctx, P, u + 0.66, v + 0.18, u + 0.88, v + 0.42, z, z + 2.4, '#c7cdd6');
    box(ctx, P, u + 0.66, v + 0.52, u + 0.88, v + 0.76, z, z + 2.2, '#b9c0ca');
    return;
  }

  if (lot.role === 'farm_barn') {
    if (!ctx) return;
    const isRobotBarn = lot.archetype === 'robot_barn';
    box(ctx, P, u + 0.16, v + 0.2, u + 0.72, v + 0.76, z, z + 1.15, parched ? '#8f5246' : '#a83c32', { noTop: true });
    gable(ctx, P, u + 0.13, v + 0.17, u + 0.75, v + 0.79, z + 1.15, 0.75, isRobotBarn ? '#2a8f71' : '#4b4c52', '#a83c32', 'u');
    const front = v + 0.77;
    poly(ctx, P, [[u+0.29,front,z],[u+0.58,front,z],[u+0.58,front,z+0.84],[u+0.29,front,z+0.84]], '#943831', '#ffe4be', 1.4);
    line3(ctx, P, [u+0.29,front,z],[u+0.58,front,z+0.84],'#ffe4be',1.2);
    line3(ctx, P, [u+0.58,front,z],[u+0.29,front,z+0.84],'#ffe4be',1.2);
    if (isRobotBarn) {
      drawSlopedSolarPanel(ctx, P, u + 0.15, v + 0.19, u + 0.73, v + 0.77, z + 1.15, 0.75, 'u');
      // Friendly teal farm bot parked beside barn
      box(ctx, P, u + 0.25, v + 0.8, u + 0.45, v + 0.93, z, z + 0.34, '#29b885');
    }
    box(ctx, P, u + 0.74, v + 0.22, u + 0.9, v + 0.38, z, z + 1.95, '#d5d2c8');
    return;
  }

  if (lot.archetype === 'greenhouse' && !parched) {
    if (!ctx) return;
    box(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.82, z, z + 0.9, '#b6e2e8', {
      south: 'rgba(176,229,235,0.85)',
      east: 'rgba(130,196,208,0.85)',
      top: 'rgba(218,246,250,0.9)',
      edge: '#4e8a96',
    });
    return;
  }

  if (gCtx) {
    const stripeCol = parched ? '#998258' : season === 'autumn' ? '#ad8632' : shade(soilCol, 0.85);
    for (let i = 0; i < 4; i++) {
      const off = 0.16 + i * 0.2;
      line3(gCtx, gP, [u + 0.12, v + off, z + 0.03], [u + 0.88, v + off, z + 0.03], stripeCol, 2.7);
      line3(gCtx, gP, [u + 0.12, v + off, z + 0.12], [u + 0.88, v + off, z + 0.12], shade(soilCol, 1.3), 1);
    }
  }
  if (!ctx) return;
  if (lot.agrivoltaics && !parched) {
    // Elevated agrivoltaic solar canopies shading crop rows below
    for (const [pu, pv] of [[0.2, 0.24], [0.8, 0.24], [0.2, 0.72], [0.8, 0.72]]) {
      line3(ctx, P, [u + pu, v + pv, z + 0.02], [u + pu, v + pv, z + 0.34], '#6d7882', 1.1);
    }
    drawSolarPanel(ctx, P, u + 0.16, v + 0.18, u + 0.84, v + 0.42, z + 0.34);
    drawSolarPanel(ctx, P, u + 0.16, v + 0.56, u + 0.84, v + 0.8, z + 0.34);
  }
  if (v === 2 || v === 14 || v === 16) {
    for (let i = 0; i < 4; i++) {
      const a = u + 0.08 + i * 0.28;
      line3(ctx,P,[a,v+0.92,z],[a,v+0.92,z+0.56],'#915b36',1.8);
    }
    line3(ctx,P,[u,v+0.92,z+0.4],[u+1,v+0.92,z+0.4],'#ffecb7',1.4);
  }
}
