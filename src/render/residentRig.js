import { Group } from 'three';
import { Figure, mix } from './figure.js';
import { walkPhase } from './humanScale.js';
import { buildPortrait } from './portraits3d.js';
import { shadeHex } from './shared3d.js';

const sides = [-1, 1];
const cream = '#f1e1c7';
const gold = '#e7af63';
const denim = '#355579';
const indigo = '#253154';

function jacket(b, app) {
  const { prop, skin, accent } = app;
  const outfit = prop === 'trucker_cap' ? indigo : app.outfit;
  const shade = shadeHex(outfit, 0.73);
  const edge = shadeHex(outfit, 1.12);
  const uniform = ['nurse_cross', 'apron', 'straw_hat'].includes(prop);
  const tee = prop === 'book' ? accent : '#d5c6b5';
  const seam = mix(outfit, '#c58d5c', 0.19);
  // Compressed hem, soft folds at the waist, broader shoulders.
  b.garment(outfit, [
    [123, 0, 0], [124, 34, 23, 0, 0.6], [128, 36, 25, 0, 0.8], [131, 35, 24, 0, 0.7],
    [134, 37, 26], [140, 36, 25], [143, 35, 24, 0, 0.88], [146, 36, 25],
    [156, 35, 24], [178, 36, 25], [197, 40, 26], [210, 42, 24],
    [216, 41, 22], [222, 35, 19], [228, 16, 14], [228, 0, 0],
  ]);
  b.rim = 0.034;
  b.fiber = 0;
  // The throat connects below the shirt line and rises into the skull,
  // widening at the trapezius. Darker rings carry the jaw's contact shadow.
  b.profile(skin, [[208, 21, 17, 3, 0.48], [218, 19, 16.5, 4.5, 0.69],
    [224, 16.8, 15.7, 4.4, 0.84], [231, 15.1, 15, 5.6, 0.63],
    [239, 15, 15, 7, 0.35], [254, 17, 16, 9, 0.31]]);
  b.fiber = 0.93;
  // Sweater placket follows the rounds of the chest, with folded collar points.
  if (!uniform) {
    const opening = [[128, 4, 26], [143, 4, 26.5], [171, 5.5, 26], [196, 8, 27], [210, 11, 24.5],
      [216, 12, 23.3], [220, 14, 20.8], [224, 15, 18.8]];
    for (const [y, x, z] of opening) {
      b.point(-x, y, z, tee, 0.64);
      b.point(0, Math.min(y, 220), z + 2.45, tee, 0.91);
      b.point(x, y, z, tee, 0.64);
    }
    b.rows(3, opening.length, false);
    b.strand(shadeHex(tee, 0.84), [[-15, 224, 19], [-7, 220.6, 21.4], [0, 219.4, 23.4], [7, 220.6, 21.4], [15, 224, 19]], 1.82);
    // Open standing collar. Stop at the lapels, leaving the throat visible.
    const n = b.detail ? 26 : 14;
    const band = [[217, 28, 22, 0.54], [229, 23, 21, 0.83], [234, 22, 20, 1.16], [235, 21, 19, 0.95], [235, 18, 17, 0.68]];
    for (const [y, rx, rz, light] of band) {
      for (let j = 0; j <= n; j++) {
        const a = 0.91 + (Math.PI - 0.91) * 2 * j / n;
        b.point(rx * Math.sin(a), y, rz * Math.cos(a), outfit, light);
      }
    }
    b.rows(n + 1, band.length, false);
    for (const s of sides) {
      const rim = opening.map(([y, x, z]) => [x * s, y, z + 0.7]);
      b.strand(shade, rim, 1.65);
      if (b.detail) {
        b.strand(seam, rim.map(([x, y, z]) => [x + s * 1.4, y, z + 0.64]), 0.4);
        for (let j = 0; j < rim.length - 1; j++) {
          const [x, y, z] = rim[j], [xx, yy, zz] = rim[j + 1];
          for (let h = 0; h < yy - y; h += 2.7) {
            const t = h / (yy - y);
            b.oval(gold, x + t * (xx - x) - s, y + h, z + t * (zz - z) + 1.22, 0.8, 0.46, 0.64, 5);
          }
        }
      }
      const collar = [[s * 10, 210, 26], [s * 15.6, 234, 11], [s * 33, 218, 16], [s * 26, 204, 23]];
      b.panel(shadeHex(outfit, 0.93), collar);
      b.strand(shade, [collar[2], collar[3], collar[0]], 1.34);
      b.strand(edge, [collar[2], collar[3], collar[0]].map(([x, y, z]) => [x, y + 0.6, z + 1]), 0.65);
      b.strand(shade, [[s * 19, 232, 2], [s * 18, 232, 9], collar[1]], 1.2);
      if (b.detail) {
        b.strand(seam, [[s * 31, 219, 17], [s * 25, 206, 24], [s * 12, 212, 27]], 0.35);
      }
      b.strand(shade, [[s * 12, 137, 25], [s * 25, 153, 17]], 1.36);
      if (prop === 'laptop') {
        b.strand(accent, [[s * 12, 214, 25], [s * 15, 196, 28], [s * 14, 177, 27]], 0.91);
        b.oval(cream, s * 14, 177, 27, 1.3, 3, 1.3);
      } else if (prop === 'hardhat') {
        b.strand('#e5ef83', [[s * 21, 127, 21], [s * 21, 191, 22], [s * 23, 216, 17]], 3.5);
      } else {
        // Gusset, stitched flap, brass snap and welt.
        const pocket = [[s * 12, 191, 26], [s * 30, 191, 18], [s * 29, 167, 17], [s * 12, 166, 25]];
        b.panel(shadeHex(outfit, 0.96), pocket);
        b.strand(seam, pocket, 0.42);
        const flap = [[s * 12, 191, 27], [s * 30, 191, 19], [s * 30, 185, 19], [s * 21, 181, 25], [s * 12, 185, 27]];
        b.panel(edge, flap);
        b.strand(shade, flap.slice(2), 0.75);
        b.oval(gold, s * 21, 186, 24.8, 1.64, 1.64, 1.0);
      }
    }
    if (prop === 'laptop') b.oval(shade, 0, 219, -17, 36, 17, 19);
    return;
  }

  if (prop === 'nurse_cross') {
    b.fiber = 0;
    const neckline = [[203, 0, 28, 0.72], [212, 6, 25, 0.86], [220, 10, 21.7, 0.8], [228, 14, 14.4, 0.68]];
    for (const [y, x, z, k] of neckline) {
      b.point(-x, y, z, skin, k * 0.84);
      b.point(0, y, z + 2.5, skin, k);
      b.point(x, y, z, skin, k * 0.84);
    }
    b.rows(3, neckline.length, false);
    for (const s of sides) {
      const lapel = neckline.map(([y, x, z]) => [s * x, y, z + 1]);
      b.strand(shade, lapel, 1.9);
      b.strand(edge, lapel.map(([x, y, z]) => [x + s * 2, y - 0.6, z]), 1.5);
      b.strand('#283649', [[s * 14, 222, -4], [s * 16, 224, 17], [s * 22, 208, 24], [s * 20, 181, 26]], 1.5);
    }
    b.oval('#c1d3d3', 20, 181, 27, 5.1, 5.1, 1.6);
    b.oval('#456373', 20, 181, 28.4, 3.6, 3.6, 1);
    b.oval('#ffffff', -19, 177, 24, 10, 10, 3);
    b.strand(accent, [[-19, 171, 27], [-19, 183, 27]], 2.2);
    b.strand(accent, [[-25, 177, 27], [-13, 177, 27]], 2.2);
  } else {
    const bib = prop === 'straw_hat' ? denim : accent;
    b.profile(bib, [[107, 39, 28], [143, 38, 27], [150, 37, 26], [153, 35, 26]]);
    b.panel(bib, [[-29, 137, 25], [29, 137, 25], [22, 190, 29], [-22, 190, 29]]);
    b.strand(shadeHex(bib, 0.82), [[-15, 173, 29], [0, 170, 29], [15, 173, 29]], 1.2);
    for (const s of sides) {
      b.strand(bib, [[s * 18, 188, 29], [s * 18, 210, 23], [s * 19, 224, 13], [s * 19, 223, -16]], 3.5);
      b.oval(gold, s * 18, 188, 32, 2, 2, 1.1);
    }
  }
}

function arm(parent, app, side, detail) {
  const { prop, skin, outfit, accent } = app;
  const color = prop === 'book' ? cream : prop === 'trucker_cap' ? indigo : outfit;
  const shade = shadeHex(color, 0.79);
  const upper = new Figure(detail, 0.84, 0.41);
  upper.garment(color, [
    [-57, 6, 7], [-54, 11, 12], [-49, 12, 13], [-43, 11, 12, 0, 0.8],
    [-38, 14, 15], [-31, 13.5, 15], [-10, 15.5, 17], [0, 15.2, 16.3], [7, 12.6, 13], [11, 7, 8], [12.5, 0, 0],
  ], true, side);
  const shoulder = upper.mesh(parent, side * 40, 211, 0);
  const lower = new Figure(detail, 0.84, 0.4);
  lower.garment(color, [
    [-43, 10, 10], [-38, 12, 12], [-35, 10, 11, 0, 0.75], [-32, 12, 13],
    [-22, 12, 13], [-16, 13, 14], [-12, 12, 13, 0, 0.78], [-8, 13, 14],
    [0, 12, 13], [8, 9, 9], [11, 0, 0],
  ], true);
  lower.rim = 0.17;
  lower.profile(shade, [[-50, 0, 0], [-49, 11, 11], [-47, 12, 12], [-39, 12, 12], [-37, 10, 10]], detail ? 28 : 8);
  if (detail) {
    for (let i = 0; i < 24; i++) {
      const x = 11.8 * Math.sin(i / 12 * Math.PI), z = 11.8 * Math.cos(i / 12 * Math.PI);
      lower.strand(color, [[x, -47, z], [x, -40, z]], 0.48, 4);
    }
  }
  lower.rim = 0.53;
  lower.fiber = 0;
  // Palm, four curved fingers and opposed thumb. Local thumb points forward.
  lower.oval(skin, 0, -55, 0, 7.6, 12, 9.55);
  lower.oval(shadeHex(skin, 0.94), -side * 3, -54, 4.5, 5.5, 8.6, 5.4);
  if (detail) {
    for (let i = 0; i < 4; i++) {
      const z = 6.5 - i * 4.2;
      const y = [-76, -76.5, -74.5, -71.5][i];
      lower.strand(skin, [[0, -58, z, 2.85], [0, -65, z, 2.44],
        [-side * 1.3, y + 4.5, z * 1.08, 2.33], [-side * 4, y + 1.4, z * 1.14, 2.24],
        [-side * 5.7, y, z * 1.13, 1.76], [-side * 6.9, y - 0.36, z * 1.13, 0.36]]);
    }
    lower.strand(skin, [[0, -53, 5, 4.8], [-side * 3, -54, 10, 4.3],
      [-side * 5, -58, 14, 3.2], [-side * 6, -63, 17, 2.8], [-side * 6, -65, 17.5, 1.7],
      [-side * 6, -65.6, 17.6, 0.2]]);
  } else {
    lower.oval(skin, 0, -65, 1, 5, 8, 7);
    lower.oval(skin, -side * 5, -57, 9, 4, 6, 4);
  }
  const carry = side === 1 && (prop === 'book' || prop === 'laptop');
  if (carry) {
    const cover = prop === 'book' ? accent : '#95aaae';
    lower.profile(cover, [[-63, 0, 0], [-62, 6, 27], [-15, 6, 27], [-14, 0, 0]], 8, 10);
    lower.profile(cream, [[-59, 5, 28], [-17, 5, 28]], 8, 10);
    lower.oval(accent, 16, -38, 0, 1, 5, 5);
  }
  const elbow = lower.mesh(shoulder, 0, -50, 0);
  elbow.rotation.order = 'XZY';
  return { shoulder, elbow, carry };
}

function leg(parent, prop, side, detail) {
  const pants = prop === 'straw_hat' || prop === 'book' ? denim : '#2d394b';
  const leather = prop === 'straw_hat' || prop === 'trucker_cap' ? '#864b2b' : '#2f2b31';
  const upper = new Figure(detail, 0.84, 0.41);
  upper.profile(pants, [[-54, 0, 0], [-49, 12, 14], [-43, 13, 15], [-37, 13, 14, 0, 0.85],
    [-31, 14, 16], [-14, 16, 17], [-5, 16, 16], [3, 13, 12], [9, 9, 8]], detail ? 14 : 8);
  const hip = upper.mesh(parent, side * 17, 119);
  const lower = new Figure(detail, 0.84, 0.4);
  lower.profile(pants, [[-60, 12, 14], [-57, 14, 15], [-50, 14, 15], [-46, 12, 13, 0, 0.8],
    [-41, 14, 16], [-20, 13, 15, -2], [-5, 13, 15], [4, 12, 14], [11, 0, 0]], detail ? 14 : 8);
  lower.profile(shadeHex(pants, 1.13), [[-60, 14, 16], [-54, 15, 16]], detail ? 14 : 8);
  const knee = lower.mesh(hip, 0, -46);
  const boot = new Figure(detail);
  boot.profile('#1f2024', [[-15, 0, 0, 8], [-15, 14, 25, 8], [-10, 15, 25, 8], [-9, 14, 24, 8]], 12);
  boot.profile(leather, [[-10, 14, 24, 8], [-6, 14, 24, 8], [-1, 13, 23, 7], [3, 12, 17, 3], [9, 11, 13], [11, 0, 0]], 12);
  if (detail) for (let i = 0; i < 3; i++) {
    boot.strand('#e0c49c', [[-7, 5 - i * 3, 14 + i * 5], [0, 6 - i * 3, 15 + i * 5], [7, 5 - i * 3, 14 + i * 5]], 0.82);
  }
  const ankle = boot.mesh(knee, 0, -58);
  return { hip, knee, ankle };
}

export function buildFigure(parent, person, detail) {
  const close = new Group();
  close.scale.setScalar(0.001);
  parent.add(close);
  const top = new Group();
  close.add(top);
  const torso = new Figure(detail, 0.92, 0.025);
  jacket(torso, person.appearance);
  torso.mesh(top);
  const seat = new Figure(detail, 0.76, 0.1);
  const pants = ['straw_hat', 'book'].includes(person.appearance.prop) ? denim : '#2d394b';
  seat.profile(pants, [[110, 0, 0], [114, 21, 14], [121, 31, 20], [129, 31, 19]], detail ? 16 : 8);
  seat.mesh(top);
  const portrait = buildPortrait(top, person, detail);
  const arms = sides.map(s => arm(top, person.appearance, s, detail));
  const legs = sides.map(s => leg(close, person.appearance.prop, s, detail));
  return { close, top, ...portrait, arms, legs };
}

// Feet advance at the simulation's pace. Solve the
// knee bend for each ankle target so the planted sole remains horizontal.
function placeFoot({ hip, knee, ankle }, reach, lift, drop) {
  const dy = 104 - drop - lift;
  const d = Math.min(104, Math.hypot(dy, reach));
  const bend = Math.acos(Math.min(1, (d * d - 46 ** 2 - 58 ** 2) / (2 * 46 * 58)));
  hip.rotation.x = -Math.atan2(reach, dy) - Math.atan2(58 * Math.sin(bend), 46 + 58 * Math.cos(bend));
  knee.rotation.x = bend;
  ankle.rotation.x = -hip.rotation.x - bend + lift * 0.015;
}

export function poseFigure(rig, walker, clock, index, focused, speechTime, dt) {
  const walking = !focused && walker.state === 'walking';
  const phase = walkPhase(walker);
  const active = focused && Number.isFinite(speechTime);
  const speak = active && speechTime >= 0 && speechTime < 4.2;
  const t = speak ? speechTime : 0;
  const gain = 1 - Math.exp(-dt * 15);
  rig.stride += (Number(walking) - rig.stride) * gain;
  rig.attention += (Number(focused) - rig.attention) * gain;
  const gesture = speak ? Math.sin(Math.PI * t / 4.2) * (0.84 + 0.16 * Math.sin(t * 4)) : 0;
  rig.gesture += (gesture - rig.gesture) * gain;
  const g = focused && !active ? 0.74 : rig.gesture;
  const breath = Math.sin(clock * 2.18 + index * 1.7);
  const beat = Math.cos(phase);
  const drop = (4 + 12 * Math.sin(phase) ** 2) * rig.stride;
  const swing = Math.sin(phase) * rig.stride;
  rig.close.position.y = -0.001 * drop;
  rig.top.position.y = breath * 0.98;
  rig.top.rotation.y = swing * 0.085 - rig.attention * (0.615 + breath * 0.027) + g * 0.024;
  rig.head.position.z = 5.4 + 5.7 * rig.attention;
  rig.head.rotation.x = -0.094 * rig.attention + (active ? 0.034 * Math.sin(clock * 3.8) + g * 0.047 * Math.sin(t * 6) : 0);
  rig.head.rotation.z = 0.194 * rig.attention + (active ? 0.049 * Math.sin(clock * 1.7) + 0.036 * g : 0);
  const blink = (clock + index * 0.73) % 4.3;
  rig.eyes.scale.y = blink < 0.15 ? Math.max(0.07, Math.abs(blink / 0.075 - 1)) : 1;
  rig.brows.position.y = breath * 0.34 + g * (1.4 + Math.sin(t * 5.4));
  const syllable = Math.abs(Math.sin(t * 13.5) * Math.cos(t * 3.1));
  rig.mouth.scale.y = speak ? 0.63 + 0.91 * syllable : 0.94;
  rig.mouth.scale.x = speak ? 1 - 0.18 * syllable : 1;
  for (let i = 0; i < 2; i++) {
    const s = sides[i];
    const { shoulder, elbow, carry } = rig.arms[i];
    const explain = i === 0 ? g : 0;
    shoulder.rotation.x = (carry ? 0.04 : -0.34 * s * swing) - 0.53 * explain + 0.055 * breath;
    shoulder.rotation.z = s * (0.13 + 0.37 * explain);
    elbow.rotation.x = carry ? -0.7 : -0.22 - 1.53 * explain - 0.1 * rig.stride;
    elbow.rotation.y = -1.46 * explain;
    elbow.rotation.z = -0.33 * explain - s * 0.047;
    const lift = Math.max(0, s * beat) * rig.stride * 18;
    placeFoot(rig.legs[i], -s * 54 * swing, lift, drop);
  }
}
