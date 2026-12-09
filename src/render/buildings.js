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
const HOUSE_ROOFS = ['#944132', '#525b66', '#a85d34', '#4a554c', '#7a4d3b', '#634347'];
const AWNING_COLS = ['#cf543e', '#2f8c7a', '#d89b32', '#3c77b4'];

export function drawLot(ctx, P, tile, env) {
  const lot = tile.lot;
  if (!lot) return;

  const { u, v, elev: z } = tile;
  const { season, dusk, vitality } = env;

  switch (lot.role) {
    case 'residential':
      drawHouseLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'commercial':
      drawShopLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'tech_plateau':
      drawTechPlateauLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'coop_site':
      drawCoopSiteLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'depot':
      drawDepotLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'civic_square':
      drawCivicSquareLot(ctx, P, u, v, z, lot, season, dusk, vitality);
      break;
    case 'school':
      drawSchoolLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'clinic':
      drawClinicLot(ctx, P, u, v, z, lot, season, dusk);
      break;
    case 'farm_barn':
    case 'farm_field':
      drawFarmLot(ctx, P, u, v, z, lot, season);
      break;
    default:
      break;
  }
}

function drawHouseLot(ctx, P, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  const worn = lot.condition === 'worn';
  const vibrant = lot.condition === 'vibrant';

  // Yard pad
  const yardCol = boarded
    ? '#8e8468'
    : worn
      ? '#949872'
      : season === 'winter'
        ? '#cdd7db'
        : vibrant
          ? '#7ab65c'
          : '#84ad64';
  quad(ctx, P, u + 0.06, v + 0.06, u + 0.94, v + 0.94, yardCol, z + 0.01);

  // Sidewalk path
  quad(ctx, P, u + 0.43, v + 0.74, u + 0.57, v + 0.96, boarded ? '#8f8878' : '#d2cbb9', z + 0.02);

  let wall = HOUSE_WALLS[lot.slotIndex % HOUSE_WALLS.length];
  let roof = HOUSE_ROOFS[(lot.slotIndex + 2) % HOUSE_ROOFS.length];
  if (boarded) {
    wall = '#9f9687';
    roof = '#595550';
  } else if (worn) {
    wall = shade(wall, 0.88);
  }

  // Level 3 eco-townhouse / small apartment when town thrives
  if (lot.level >= 3 && !boarded) {
    const h = 2.75;
    groundShadow(ctx, P, u + 0.16, v + 0.16, u + 0.84, v + 0.82, z, h);
    box(ctx, P, u + 0.16, v + 0.16, u + 0.84, v + 0.82, z, z + h, lot.owner === 'coop' ? '#e7efe6' : wall);
    // Warm timber accent band
    box(ctx, P, u + 0.15, v + 0.15, u + 0.85, v + 0.83, z + h, z + h + 0.22, lot.owner === 'coop' ? '#3d8f72' : '#7b634e');
    drawWindowGrid(ctx, P, u + 0.16, v + 0.16, u + 0.84, v + 0.82, z + 0.15, z + h - 0.1, {
      floors: 3,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.25 ? 0.72 : 0.35,
      dusk,
      seed: lot.seed,
    });
    if (lot.solar) {
      drawSolarPanel(ctx, P, u + 0.24, v + 0.24, u + 0.76, v + 0.74, z + h + 0.22);
    } else {
      // Rooftop garden greenery
      quad(ctx, P, u + 0.26, v + 0.26, u + 0.74, v + 0.72, '#5ca856', z + h + 0.25);
    }
    return;
  }

  // Standard cottage / family house
  const h = lot.level >= 2 ? 1.55 : 1.15;
  const u0 = u + 0.18;
  const u1 = u + 0.82;
  const v0 = v + 0.2;
  const v1 = v + 0.76;

  groundShadow(ctx, P, u0, v0, u1, v1, z, h + 0.6);
  box(ctx, P, u0, v0, u1, v1, z, z + h, wall, { noTop: true });
  // Front door
  poly(
    ctx,
    P,
    [[u + 0.44, v1 + 0.008, z], [u + 0.56, v1 + 0.008, z], [u + 0.56, v1 + 0.008, z + 0.72], [u + 0.44, v1 + 0.008, z + 0.72]],
    boarded ? '#4a3d30' : '#6c4832'
  );

  drawWindowGrid(ctx, P, u0, v0, u1, v1, z + 0.15, z + h - 0.1, {
    floors: lot.level >= 2 ? 2 : 1,
    colsU: 2,
    colsV: 2,
    boarded,
    litChance: boarded ? 0 : worn ? 0.2 : dusk > 0.25 ? 0.78 : 0.35,
    dusk,
    seed: lot.seed,
  });

  // Chimney
  if (!boarded && lot.seed > 0.35) {
    box(ctx, P, u1 - 0.2, v0 + 0.08, u1 - 0.09, v0 + 0.19, z + h, z + h + 0.9, '#8c5a4a');
  }

  const axis = lot.slotIndex % 2 === 0 ? 'u' : 'v';
  gable(ctx, P, u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, z + h, 0.85, roof, wall, axis);

  // Gleaming sloped rooftop solar panels hugging the pitched roof
  if (lot.solar && !boarded) {
    drawSlopedSolarPanel(ctx, P, u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, z + h, 0.85, axis);
  }

  // Lush yard tree / flowers if vibrant, or tiny weed clumps if boarded
  if (lot.garden && !boarded) {
    drawTree(ctx, P, u + 0.86, v + 0.28, z, 0.58, season, false, lot.seed);
  }
  if (lot.owner === 'coop') {
    // Subtle emerald community land trust porch accent
    quad(ctx, P, u + 0.22, v + 0.77, u + 0.4, v + 0.88, '#3da67a', z + 0.03);
  }
}

function drawShopLot(ctx, P, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  const vibrant = lot.condition === 'vibrant';
  const worn = lot.condition === 'worn';

  // Stone/concrete Main Street sidewalk pad
  quad(ctx, P, u + 0.02, v + 0.02, u + 0.98, v + 0.98, boarded ? '#99948b' : '#c9c3b6', z + 0.01);

  const brick = boarded
    ? '#857d75'
    : lot.owner === 'coop'
      ? '#d8c4a6'
      : ['#b5654d', '#c4835a', '#d2b48c', '#a95c48'][lot.slotIndex % 4];

  const h = lot.level >= 4 ? 4.4 : lot.level === 3 ? 3.2 : 1.95;
  const u0 = u + 0.1;
  const u1 = u + 0.9;
  const v0 = v + 0.12;
  const v1 = v + 0.82;

  groundShadow(ctx, P, u0, v0, u1, v1, z, h);
  box(ctx, P, u0, v0, u1, v1, z, z + h, brick);
  // Roof parapet trim
  box(ctx, P, u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, z + h, z + h + 0.2, shade(brick, 0.82));

  // Ground floor storefront glass or shuttered metal
  const shopGlass = boarded ? '#5c5853' : dusk > 0.25 ? '#ffd67a' : '#85b3cb';
  poly(
    ctx,
    P,
    [[u0 + 0.08, v1 + 0.008, z + 0.08], [u1 - 0.08, v1 + 0.008, z + 0.08], [u1 - 0.08, v1 + 0.008, z + 0.82], [u0 + 0.08, v1 + 0.008, z + 0.82]],
    shopGlass
  );
  if (boarded) {
    // Criss-crossed wooden boards / shutters
    line3(ctx, P, [u0 + 0.08, v1 + 0.012, z + 0.1], [u1 - 0.08, v1 + 0.012, z + 0.8], '#3b2c1e', 1.4);
    line3(ctx, P, [u1 - 0.08, v1 + 0.012, z + 0.1], [u0 + 0.08, v1 + 0.012, z + 0.8], '#3b2c1e', 1.4);
  } else {
    // Colorful storefront awning
    const awningCol = worn ? '#888078' : lot.owner === 'coop' ? '#2c9b78' : AWNING_COLS[lot.awning % AWNING_COLS.length];
    poly(
      ctx,
      P,
      [[u0 + 0.04, v1, z + 0.98], [u1 - 0.04, v1, z + 0.98], [u1 - 0.04, v1 + 0.14, z + 0.76], [u0 + 0.04, v1 + 0.14, z + 0.76]],
      awningCol
    );
  }

  // Upper floor windows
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

  if (lot.solar && !boarded) {
    drawSolarPanel(ctx, P, u0 + 0.12, v0 + 0.12, u1 - 0.12, v1 - 0.12, z + h + 0.22);
  } else if (lot.level >= 3 && vibrant) {
    quad(ctx, P, u0 + 0.14, v0 + 0.14, u1 - 0.14, v1 - 0.14, '#59a653', z + h + 0.23);
  }

  // Sidewalk café umbrellas when vibrant
  if (vibrant && !boarded && lot.seed > 0.35) {
    const p = P(u + 0.3, v + 0.91, z + 0.35);
    ctx.fillStyle = '#e5684b';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTechPlateauLot(ctx, P, u, v, z, lot, season, dusk) {
  if (lot.level === 0) {
    drawTree(ctx, P, u + 0.35, v + 0.35, z, 0.78, season, true, lot.seed);
    drawTree(ctx, P, u + 0.72, v + 0.68, z, 0.72, season, true, lot.seed + 0.2);
    return;
  }

  // Concrete fenced campus pad
  quad(ctx, P, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#8a8d94', z + 0.01, '#585c63');

  const isShared = lot.owner === 'shared';
  const bodyCol = '#3b4250';
  const accentCol = isShared ? '#2fd19b' : '#b25cff';
  const h = lot.level >= 3 ? 2.4 : 1.85;

  // Monolithic server hall
  box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z, z + h, bodyCol);

  // Glowing server LED strip along facade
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

  // Rooftop hardware depending on design decisions!
  if (lot.power === 'solar') {
    drawSolarPanel(ctx, P, u + 0.15, v + 0.18, u + 0.85, v + 0.8, z + h);
  } else if (lot.power === 'gas') {
    // Gas turbine exhaust stacks
    box(ctx, P, u + 0.56, v + 0.24, u + 0.74, v + 0.42, z + h, z + h + 0.95, '#686b73');
    box(ctx, P, u + 0.25, v + 0.24, u + 0.43, v + 0.42, z + h, z + h + 0.85, '#686b73');
  }

  if (lot.cooling === 'river') {
    // Evaporative cooling tower units
    box(ctx, P, u + 0.2, v + 0.52, u + 0.52, v + 0.78, z + h, z + h + 0.65, '#c4c8cf');
  } else if (lot.cooling === 'closed') {
    // Sleek dry-cooler fins
    box(ctx, P, u + 0.18, v + 0.56, u + 0.8, v + 0.74, z + h, z + h + 0.32, '#8fa6ba');
  }

  // Dusk glow halo on LED strip
  if (dusk > 0.25) {
    const p = P(u + 0.5, v + 0.9, z + h - 0.35);
    ctx.fillStyle = isShared ? 'rgba(47,209,155,0.22)' : 'rgba(178,92,255,0.24)';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCoopSiteLot(ctx, P, u, v, z, lot, season, dusk) {
  if (lot.owner === 'coop') {
    // Sunlit timber & glass Co-op Compute Commons
    quad(ctx, P, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#d4d0c2', z + 0.01);
    const h = lot.level >= 3 ? 2.6 : 1.95;
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z, z + h, '#e8e2d5');
    // Emerald co-op canopy band
    box(ctx, P, u + 0.08, v + 0.1, u + 0.92, v + 0.88, z + h, z + h + 0.26, '#289e78');
    drawWindowGrid(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 0.2, z + h - 0.15, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: dusk > 0.2 ? 0.9 : 0.55,
      dusk,
      seed: lot.seed,
    });
    if (lot.solar) {
      drawSolarPanel(ctx, P, u + 0.18, v + 0.2, u + 0.82, v + 0.78, z + h + 0.26);
    }
    return;
  }

  // Old brick rail shed (or boarded if town declines)
  const boarded = lot.condition === 'boarded';
  quad(ctx, P, u + 0.05, v + 0.05, u + 0.95, v + 0.95, boarded ? '#8f8876' : '#aba495', z + 0.01);
  box(ctx, P, u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, z + 1.15, boarded ? '#7e6c63' : '#9c5b48', { noTop: true });
  gable(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.82, z + 1.15, 0.55, '#595550', '#9c5b48', 'u');
  if (boarded) {
    line3(ctx, P, [u + 0.3, v + 0.81, z + 0.1], [u + 0.7, v + 0.81, z + 0.85], '#3d2c1e', 1.4);
    line3(ctx, P, [u + 0.7, v + 0.81, z + 0.1], [u + 0.3, v + 0.81, z + 0.85], '#3d2c1e', 1.4);
  }
}

function drawDepotLot(ctx, P, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  quad(ctx, P, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#9c9a92', z + 0.01);

  if (lot.owner === 'coop') {
    // Worker-owned Robot Co-op (warm amber & teal bays)
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.74, z, z + 1.6, '#d9d4c7');
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.76, z + 1.6, z + 1.85, '#2b9c7a');
    // Open bay doors with little teal bot
    poly(ctx, P, [[u + 0.22, v + 0.75, z], [u + 0.46, v + 0.75, z], [u + 0.46, v + 0.75, z + 0.9], [u + 0.22, v + 0.75, z + 0.9]], '#334047');
    poly(ctx, P, [[u + 0.56, v + 0.75, z], [u + 0.78, v + 0.75, z], [u + 0.78, v + 0.75, z + 0.9], [u + 0.56, v + 0.75, z + 0.9]], '#334047');
    // Parked friendly bot outside
    box(ctx, P, u + 0.36, v + 0.8, u + 0.52, v + 0.92, z, z + 0.36, '#e09d34');
    if (lot.solar) drawSolarPanel(ctx, P, u + 0.2, v + 0.2, u + 0.8, v + 0.68, z + 1.85);
    return;
  }

  if (lot.owner === 'keystone') {
    // Keystone corporate automation yard
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.76, z, z + 1.7, '#454a57');
    poly(ctx, P, [[u + 0.14, v + 0.77, z + 1.3], [u + 0.86, v + 0.77, z + 1.3], [u + 0.86, v + 0.77, z + 1.48], [u + 0.14, v + 0.77, z + 1.48]], '#a653f5');
    box(ctx, P, u + 0.58, v + 0.8, u + 0.74, v + 0.92, z, z + 0.36, '#8b4be0');
    return;
  }

  // Local machine shop or boarded warehouse
  box(ctx, P, u + 0.14, v + 0.18, u + 0.86, v + 0.78, z, z + 1.25, boarded ? '#7b756d' : '#a88f76');
  if (boarded) {
    line3(ctx, P, [u + 0.25, v + 0.79, z + 0.15], [u + 0.75, v + 0.79, z + 0.9], '#3c2c1f', 1.4);
  }
}

function drawCivicSquareLot(ctx, P, u, v, z, lot, season, dusk, vitality) {
  const vibrant = lot.condition === 'vibrant';
  const worn = lot.condition === 'worn';

  if (lot.slotIndex === 0) {
    // Town Hall / Commons Hall
    quad(ctx, P, u + 0.02, v + 0.02, u + 0.98, v + 0.98, '#d4cec0', z + 0.01);
    const h = vibrant ? 2.5 : 1.9;
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + h, vibrant ? '#f3ece0' : '#dad2c2');
    // Clock cupola / timber commons tower
    box(ctx, P, u + 0.36, v + 0.36, u + 0.64, v + 0.64, z + h, z + h + 0.95, vibrant ? '#2f8a74' : '#7b6c5a');
    drawWindowGrid(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z + 0.25, z + h - 0.15, {
      floors: 2,
      colsU: 3,
      colsV: 2,
      litChance: worn ? 0.15 : dusk > 0.2 ? 0.85 : 0.45,
      dusk,
      seed: lot.seed,
    });
    if (lot.solar) drawSolarPanel(ctx, P, u + 0.18, v + 0.18, u + 0.36, v + 0.76, z + h);
    return;
  }

  // Park / Fountain / Market square tiles
  quad(ctx, P, u + 0.02, v + 0.02, u + 0.98, v + 0.98, worn ? '#9aa07d' : '#7eb862', z + 0.01);
  quad(ctx, P, u + 0.18, v + 0.18, u + 0.82, v + 0.82, '#d8d2c3', z + 0.02);

  if (lot.slotIndex === 3) {
    // Central fountain
    quad(ctx, P, u + 0.32, v + 0.32, u + 0.68, v + 0.68, worn ? '#8e8a80' : '#58b3d6', z + 0.08, '#ece6d8');
  } else if (vibrant && vitality >= 62) {
    // Colorful market tents!
    const tentCol = lot.slotIndex === 1 ? '#d95d43' : '#e0a534';
    box(ctx, P, u + 0.25, v + 0.28, u + 0.72, v + 0.68, z + 0.02, z + 0.65, '#f2ede2', { noTop: true });
    gable(ctx, P, u + 0.22, v + 0.25, u + 0.75, v + 0.71, z + 0.65, 0.45, tentCol, '#f2ede2', 'u');
  } else {
    drawTree(ctx, P, u + 0.5, v + 0.5, z, 0.85, season, false, lot.seed);
  }
}

function drawSchoolLot(ctx, P, u, v, z, lot, season, dusk) {
  quad(ctx, P, u + 0.03, v + 0.03, u + 0.97, v + 0.97, '#c7c2b3', z + 0.01);
  const h = lot.level >= 3 ? 2.3 : 1.75;
  box(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z, z + h, lot.level >= 3 ? '#cf7355' : '#b86850');
  drawWindowGrid(ctx, P, u + 0.1, v + 0.14, u + 0.9, v + 0.84, z + 0.2, z + h - 0.15, {
    floors: 2,
    colsU: 3,
    colsV: 2,
    litChance: dusk > 0.25 ? 0.65 : 0.4,
    dusk,
    seed: lot.seed,
  });
  if (lot.level >= 3) {
    // Modern open-AI skylight wing
    box(ctx, P, u + 0.2, v + 0.24, u + 0.8, v + 0.72, z + h, z + h + 0.35, '#59a6c4');
  }
  if (lot.solar) drawSolarPanel(ctx, P, u + 0.16, v + 0.2, u + 0.84, v + 0.74, z + h + (lot.level >= 3 ? 0.36 : 0.02));
}

function drawClinicLot(ctx, P, u, v, z, lot, season, dusk) {
  const boarded = lot.condition === 'boarded';
  quad(ctx, P, u + 0.04, v + 0.04, u + 0.96, v + 0.96, '#cbc6b8', z + 0.01);

  if (lot.owner === 'coop') {
    // Bright Healing Clinic
    box(ctx, P, u + 0.12, v + 0.14, u + 0.88, v + 0.84, z, z + 2.1, '#f4f6f4');
    box(ctx, P, u + 0.1, v + 0.12, u + 0.9, v + 0.86, z + 2.1, z + 2.32, '#2d9e7b');
    // Red/coral medical cross on roof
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

  if (lot.owner === 'keystone') {
    // Sleek AI-only kiosk pod
    box(ctx, P, u + 0.2, v + 0.2, u + 0.8, v + 0.8, z, z + 1.5, '#dde3ec');
    poly(ctx, P, [[u + 0.22, v + 0.81, z + 0.9], [u + 0.78, v + 0.81, z + 0.9], [u + 0.78, v + 0.81, z + 1.15], [u + 0.22, v + 0.81, z + 1.15]], '#9f52eb');
    return;
  }

  box(ctx, P, u + 0.2, v + 0.22, u + 0.8, v + 0.78, z, z + 1.25, boarded ? '#8f8980' : '#ebe6db');
  if (boarded) {
    line3(ctx, P, [u + 0.3, v + 0.79, z + 0.15], [u + 0.7, v + 0.79, z + 0.85], '#3d2c1e', 1.3);
  }
}

function drawFarmLot(ctx, P, u, v, z, lot, season) {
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
          : '#87b556';

  quad(ctx, P, u + 0.04, v + 0.04, u + 0.96, v + 0.96, soilCol, z + 0.01);

  if (lot.role === 'farm_barn') {
    // Classic red wooden barn + silo
    box(ctx, P, u + 0.18, v + 0.22, u + 0.72, v + 0.76, z, z + 1.1, parched ? '#8f5246' : '#a83c32', { noTop: true });
    gable(ctx, P, u + 0.15, v + 0.19, u + 0.75, v + 0.79, z + 1.1, 0.75, '#4b4c52', '#a83c32', 'u');
    box(ctx, P, u + 0.74, v + 0.22, u + 0.9, v + 0.38, z, z + 1.95, '#d5d2c8');
    return;
  }

  if (lot.greenhouse && !parched) {
    // Gleaming glass agri-coop greenhouse
    box(ctx, P, u + 0.16, v + 0.2, u + 0.84, v + 0.8, z, z + 0.85, '#b6e2e8', {
      south: 'rgba(176,229,235,0.85)',
      east: 'rgba(130,196,208,0.85)',
      top: 'rgba(218,246,250,0.9)',
      edge: '#4e8a96',
    });
    return;
  }

  // Furrowed crop stripes
  const stripeCol = parched ? '#998258' : season === 'autumn' ? '#ad8632' : shade(soilCol, 0.85);
  for (let i = 0; i < 4; i++) {
    const off = 0.16 + i * 0.2;
    line3(ctx, P, [u + 0.12, v + off, z + 0.03], [u + 0.88, v + off, z + 0.03], stripeCol, 1.3);
  }
}
