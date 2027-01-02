import { Color, Group } from 'three';
import { Figure, mix } from './figure.js';
import { shadeHex } from './shared3d.js';

const sides = [-1, 1];
const tau = Math.PI * 2;
const bell = x => Math.exp(-x * x);

// Face sections measured up from the eye line. The jaw narrows into the
// neck while the muzzle comes forward. The same surface is sampled by the
// smile, brows, whiskers and eye sockets so features stay flush in profile.
function sculptFace(face, app, broad, beard) {
  const { skin, hair, prop } = app;
  const jaw = broad ? 1 : 0.88;
  const sections = [
    [-38, 0, 0, 12], [-37, 9, 11, 11], [-35, 14 * jaw, 17, 9],
    [-32, 19 * jaw, 21, 6], [-27, 24.5 * jaw, 25.5, 2.6], [-23, 26 * jaw, 26.6, 1.8],
    [-16, 28.2 * jaw, 27.8, 1.6], [-10, 29, 28.2, 1], [-6, 30, 28.9, 0], [2, 29.6, 29, 0],
    [11, 30.5, 29.5, 0], [19, 29, 28, -1], [26, 24, 23, -2],
    [32, 15, 15, -2], [35, 0, 0, -2],
  ];
  function section(y) {
    let i = 1;
    while (sections[i][0] < y) i++;
    const a = sections[i - 1], b = sections[i];
    const t = (y - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  }
  function contour(x, y) {
    const side = Math.abs(x);
    const cheek = 2.48 * bell((side - 14) / 8) * bell((y + 7.5) / 5.5);
    const chin = 1.75 * bell(x / 12) * bell((y + 29) / 4.5);
    const dimple = 0.87 * bell((side - 12) / 2.2) * bell((y + 15) / 3.6);
    const orbit = bell((side - 11) / 7) * (1.2 * bell((y - 6) / 3) - 1.6 * bell(y / 3.8));
    const nose = 4.4 * bell(x / 3.7) * bell((y + 2.9) / 8.7)
      + 7.4 * bell(x / 4.6) * bell((y + 8.1) / 3.8)
      + 3.8 * bell((side - 5.3) / 2.25) * bell((y + 9.5) / 2.4);
    return cheek + orbit + chin - dimple + (broad ? 1 : 0.74) * nose;
  }
  function zAt(x, y) {
    const [rx, rz, z] = section(y);
    return z + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + contour(x, y);
  }

  const { detail } = face;
  const n = detail ? 80 : 24;
  const m = detail ? 56 : 19;
  const skinTone = new Color(skin);
  const flush = new Color(skin).multiply(new Color('#e06348'));
  const beardTone = mix(skin, hair, 0.43);
  const pigment = new Color();
  for (let j = 0; j <= m; j++) {
    const y = -38 + j * 73 / m;
    const [rx, rz, z0] = section(y);
    for (let i = 0; i < n; i++) {
      // Denser topology around the features on the front of the head.
      const t = i / n * tau;
      const a = t - 0.55 * Math.sin(t);
      const x = rx * Math.sin(a), c = Math.cos(a);
      const z = z0 + rz * c + (c > 0 ? contour(x, y) : 0);
      const side = Math.abs(x);
      const cheek = 0.65 * bell((side - 17) / 8) * bell((y + 6.5) / 5.8);
      const nose = (broad ? 0.62 : 0.43) * bell(x / 7) * bell((y + 8.7) / 4.5);
      const noseShadow = 0.42 * bell(x / 6) * bell((y + 12.2) / 1.7)
        + 0.15 * bell((side - 5.2) / 1.7) * bell((y + 4.4) / 4);
      const lipShadow = 0.29 * bell(x / 8) * bell((y + 23.2) / 2.5)
        + 0.28 * bell((side - 12) / 2.3) * bell((y + 15) / 3.5);
      const jawShadow = 0.37 * bell((y + 38) / 7);
      const moustache = bell((y + 15.2) / 2.3) * bell(x / 10);
      const stubble = Math.min(1, Math.max(0, (-y - 14 + side * 0.38) / 6) + 0.64 * moustache);
      const browShadow = 0.34 * bell((side - 11) / 6.5) * bell((y - 2.8) / 4);
      const brimShadow = ['hardhat', 'straw_hat', 'trucker_cap'].includes(prop)
        ? 0.64 * Math.max(0, Math.min(1, (y + 5) / 20)) : 0;
      pigment.copy(skinTone).lerp(flush, c > 0 ? cheek + nose : 0);
      if (beard) pigment.lerp(beardTone, stubble);
      face.fiber = beard ? -stubble : 0;
      const contact = Math.max(0.19, 1 - brimShadow - browShadow - noseShadow - jawShadow - lipShadow);
      face.point(x, y, z, pigment, contact * (0.64 + 0.36 * c));
    }
  }
  face.rows(n, m + 1);
  face.fiber = 0;

  for (const s of sides) {
    face.oval(mix(skin, flush, 0.48), s * 30, -3.5, 0, 6.8, 10.2, 4.5);
    face.oval(mix(skin, '#662720', 0.54), s * 31.5, -3.5, 3.3, 3.45, 5.9, 1.4);
    face.oval(mix(skin, flush, 0.28), s * 30, -6, 4.3, 2.3, 3, 1.1);
    face.rim = 0.09;
    const nostril = mix(skin, '#4e180c', 0.93);
    const rim = mix(skin, flush, 0.58);
    const flare = [[s * 2.8, -11.7], [s * 3.8, -10.8], [s * 5.2, -10.5], [s * 6.4, -10.9]];
    face.strand(nostril, flare.map(([x, y], i) => [x, y, zAt(x, y) + 0.18, i === 0 || i === 3 ? 0.11 : 0.61]));
    face.strand(rim, flare.map(([x, y], i) => [x, y + 0.6, zAt(x, y + 0.6), i === 0 || i === 3 ? 0.09 : 0.5]));
    face.rim = 0.74;
    if (!broad && prop !== 'book') face.oval('#edb44c', s * 32, -10.4, 3.1, 1.55, 1.8, 1.25);
  }
  if (detail && prop === 'straw_hat') {
    let seed = 71;
    const random = () => ((seed = Math.imul(seed, 16807) >>> 0) / 4294967296);
    const tint = mix(skin, hair, 0.7);
    for (let i = 0; i < 32; i++) {
      const x = (random() - 0.5) * 44;
      const y = -5 - random() * 4;
      face.oval(tint, x, y, zAt(x, y) + 0.14, 0.42, 0.37, 0.2, 5);
    }
  }
  return zAt;
}

function expression(group, app, broad, zAt, detail, worried) {
  // Lids and brows sit in the shade of the brim, not the silhouette.
  const eyes = new Figure(detail, 0, 0.055);
  const brows = new Figure(detail, 0, 0.12);
  const lash = shadeHex(app.hair, 0.48);
  const iris = app.prop === 'straw_hat' ? '#536d48' : '#60381f';
  const gaze = new Figure(detail, 0, 0.03);
  for (const s of sides) {
    const x = 11.7 * s;
    const h = broad ? 3.24 : app.prop === 'book' ? 3.92 : 3.54;
    // Model both lids around the eyeball. The lashes meet the inner corner
    // of the eye and the top lid casts a shallow shadow on the iris.
    const w = 5.65;
    const n = detail ? 20 : 10;
    for (let j = 0; j <= 5; j++) {
      const q = j / 5;
      for (let i = 0; i <= n; i++) {
        const t = i / n * 2 - 1;
        const u = Math.sqrt(1 - t * t);
        const px = x + t * w;
        const py = u * h * (q * 1.93 - 0.84) + t * s * 0.55;
        const pz = Math.max(zAt(px, py) + 0.25, 26.8 - 1.2 * t * s + u * (1.47 + q * (1 - q) * 3.6));
        eyes.point(px, py, pz, '#f7e6d2', 0.98 - 0.29 * t * t - 0.4 * q ** 4);
      }
    }
    eyes.rows(n + 1, 6, false);

    const cx = x * 0.965;
    gaze.oval('#291312', cx, 0.34, 28.62, 3.05, 3.17, 0.99);
    gaze.oval(iris, cx, 0.18, 29.05, 2.61, 2.7, 0.71);
    gaze.oval('#150d12', cx, 0.46, 29.4, 1.94, 2.13, 0.6);
    gaze.oval('#fffdf0', cx - 0.94, 1.64, 29.98, 0.7, 0.71, 0.27, 8);
    gaze.oval('#f7be88', cx + 1.43, -1.37, 29.76, 0.32, 0.32, 0.16, 6);
    for (const dir of sides) {
      const arc = [], fold = [], crease = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * i / 14;
        const t = s * Math.cos(a), u = Math.sin(a);
        const px = x + t * w;
        const py = (dir === 1 ? 1.09 : -0.84) * h * u + t * s * 0.55;
        const z = Math.max(zAt(px, py), 26.8 - 1.2 * t * s + 1.47 * u);
        arc.push([px, py, z + 0.23, 0.12 + (dir === 1 ? 0.42 : 0.16) * u]);
        fold.push([px, py + dir * 0.84 * u, z - 0.36, 0.28 + 0.65 * u]);
        const cy = py + dir * u * 1.94;
        crease.push([px, cy, zAt(px, cy) + 0.15, 0.25 * u]);
      }
      eyes.strand(dir > 0 ? lash : mix(app.skin, lash, 0.42), arc);
      if (dir > 0) eyes.strand(mix(app.skin, '#8d3522', 0.28), fold);
      if (detail && dir > 0) eyes.strand(mix(app.skin, lash, 0.4), crease);
    }
    const brow = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const px = s * (5 + t * 14.5);
      const py = 9.25 + 2.05 * Math.sin(t * Math.PI) - 1.38 * t + s * 0.45 + (worried ? 2.4 * (1 - t) : 0);
      brow.push([px, py, zAt(px, py) + 0.8, (broad ? 2.35 : 1.38) * (i === 0 ? 0.58 : 1 - 0.97 * t ** 2.7)]);
    }
    brows.strand(shadeHex(app.hair, 0.64), brow);
    if (detail) brows.strand(app.hair, brow.map(([x, y, z, r]) => [x, y - 0.36 * r, z + 0.84 * r, 0.085 * r]));
  }

  const mouth = new Figure(detail, 0, 0.08);
  const width = broad ? 12.2 : 10.5;
  const lip = mix(app.skin, broad ? '#a8452b' : '#942437', broad ? 0.46 : 0.7);
  const bands = [
    [-4.6, lip], [-3.65, '#aa5645'], [-3.21, '#74352a'], [-2.55, '#773030'], [-2.3, '#250e11'],
    [0.39, '#250c0c'], [0.42, '#efdcc4'], [1.85, '#ffeede'], [1.89, '#572016'], [2.38, lip],
  ];
  for (const [level, color] of bands) {
    for (let i = 0; i <= 20; i++) {
      const t = i * 0.1 - 1;
      const x = width * t;
      const y = (worried ? -1.5 : 3.2) * t * t + level * (1 - t * t) + t * 0.82;
      const z = zAt(x, -18.5 + y * 0.88) + 0.91 + 0.35 * Math.abs(level);
      mouth.point(x, y, z, color, 1 - 0.46 * Math.abs(t) ** 3);
    }
  }
  mouth.rows(21, bands.length, false);
  const lids = eyes.mesh(group);
  return { eyes: lids, gaze: gaze.mesh(lids), brows: brows.mesh(group), mouth: mouth.mesh(group, 0, -18.5) };
}

function hairAndHats(b, { hair, prop, accent }) {
  b.rim = 0.76;
  const hat = ['trucker_cap', 'beanie', 'hardhat', 'straw_hat'].includes(prop);
  const highlight = shadeHex(hair, 1.095);
  const n = b.detail ? 36 : 16;
  // Back of the skull and smooth, swept hairline around the forehead.
  b.oval(hair, 0, 7, -12, 31, 29, 24, n);
  b.oval(hair, 0, 24, -1, 31, 16, 31, n);
  for (const s of sides) {
    b.strand(hair, [[s * 25, 23, 6, 7], [s * 28, 10, 8, 6.3], [s * 28, 2, 10, 4.4],
      [s * 28, -4, 10, 2.55], [s * 28.5, -5, 10, 1.4], [s * 28.7, -5.5, 10, 0.1]]);
    if (b.detail) {
      if (prop === 'trucker_cap' || prop === 'part') {
        // Short overlapping locks behind the ears, just below the cap band.
        for (let i = 0; i < 6; i++) {
          b.strand(i % 3 === 0 ? highlight : hair, [[s * (30 - i), 8, -10 - i * 2, 3.3],
            [s * (28.5 - i), -7, -10 - i * 2, 3.6], [s * (27 - i), -15, -11 - i * 2, 3],
            [s * (25 - i), -20 - i * 0.66, -12 - i * 2, 1.9], [s * (21.5 - i), -23 - i * 0.8, -11 - i * 2, 0.4]]);
        }
      }
      for (let i = 0; i < 5; i++) {
        b.strand(i % 2 ? highlight : hair, [[s * (18 + i), 22, 20, 1.4],
          [s * (25 + i), 15, 16, 2.3], [s * (31 + i * 0.5), 7, 7, 1], [s * 33, 5, 2, 0.25]]);
      }
    }
  }
  if (prop === 'trucker_cap') {
    b.fiber = 0.91;
    const dark = '#1a253d';
    const red = '#b02d26';
    const crown = [
      [13.5, 32], [14, 35.2], [16, 35.6], [21, 35.3], [25.5, 34.2], [29, 32.5],
      [33, 29.6], [36.5, 25.6], [39.4, 20.5], [41.3, 15], [42.5, 9], [43, 3], [43, 0],
    ];
    b.profile(red, crown.map(([y, r]) => [y, r, r, 0, y < 15 ? 0.6 : 1]), n);
    if (b.detail) {
      b.rim = 0.12;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.52;
        const line = crown.slice(1, -1).map(([y, r]) => [r * Math.sin(a), y, r * Math.cos(a)]);
        b.strand(shadeHex(red, 0.74), line, 0.48);
        b.strand(shadeHex(red, 1.06), line.map(([x, y, z]) => [x + 0.46 * Math.cos(a), y, z - 0.46 * Math.sin(a)]), 0.18);
      }
    }
    b.rim = 0.72;
    b.oval(red, 0, 43.2, 0, 2.7, 1.34, 2.7);
    // Visor camber and doubled piping along its free edge.
    const edge = [];
    for (let k = 0; k < 2; k++) {
      for (let j = 0; j <= 4; j++) {
        for (let i = 0; i <= 32; i++) {
          const t = i / 16 - 1;
          const x = 31.6 * t;
          const y = 17.3 - 7.8 * t * t - 0.15 * j - k * 1.9;
          const z = 30 - 16 * t * t + j * (6.9 - 5.3 * t * t);
          b.point(k ? x : -x, y, z, dark, k ? 0.63 : 1);
          if (!k && j === 4) edge.push([x, y - 1, z]);
        }
      }
      b.rows(33, 5, false);
    }
    b.strand(dark, edge, 1.16);
    if (b.detail) b.strand('#505571', edge.map(([x, y, z]) => [x, y + 0.67, z + 0.88]), 0.21);

    // Arched embroidered patch fitted to the cap's actual curved front.
    b.rim = 0.15;
    const patch = (x, y, offset) => {
      const i = crown.findIndex(([h]) => h >= y);
      const [h0, r0] = crown[i - 1], [h1, r1] = crown[i];
      const r = r0 + (r1 - r0) * (y - h0) / (h1 - h0);
      return [x, y, Math.sqrt(r * r - x * x) + offset];
    };
    const hem = [];
    for (let j = 0; j <= 6; j++) {
      for (let i = 0; i <= 20; i++) {
        const t = i / 10 - 1;
        const x = 10.4 * t;
        const y = 17.7 + j / 6 * (4.6 + 10.5 * Math.sqrt(1 - t * t));
        b.point(...patch(x, y, 0.36), '#f3c588');
        if (j === 6) hem.push(patch(x, y, 0.44));
      }
    }
    b.rows(21, 7, false);
    b.strand('#dda461', hem, 0.39);
    for (let i = 0; i <= 20; i++) {
      const x = i * 0.78 - 7.8;
      b.point(...patch(x, 20, 0.79), '#263b40');
    }
    for (let i = 0; i <= 20; i++) {
      const x = i * 0.78 - 7.8;
      const y = Math.max(20, 26 - Math.abs(x + 3.8) * 1.5, 28.8 - Math.abs(x - 1.2) * 1.36);
      b.point(...patch(x, y, 0.82), '#364a4d');
    }
    b.rows(21, 2, false);
  } else if (prop === 'straw_hat') {
    b.profile(accent, [[16, 0, 0], [16, 54, 53], [18, 56, 55], [20, 53, 52], [20, 35, 34], [36, 31, 31], [42, 25, 24], [42, 0, 0]], n);
    b.profile('#863f25', [[20, 36, 35], [28, 34, 34]], n);
    b.oval('#fff1bc', -23, 24, 27, 6, 6, 2);
    b.oval('#d27528', -23, 24, 29, 3, 3, 2);
  } else if (hat) {
    const hard = prop === 'hardhat';
    b.fiber = hard ? 0 : 1;
    b.profile(accent, [[14, 36, 36], [22, 36, 36], [34, 31, 30], [42, 20, 19], [45, 0, 0]], n);
    b.profile(shadeHex(accent, 0.87), [[13, 34, 33], [14, 37, 37], [hard ? 17 : 23, 36, 37], [hard ? 18 : 25, 35, 35]], n);
    if (hard) b.oval(accent, 0, 15.5, 12, 39, 3.4, 36, n);
    else b.oval(accent, 0, 46, -5, 7, 6, 7);
  } else if (prop === 'book' || prop === 'curls') {
    for (let i = 0; i < 17; i++) {
      const a = i * tau / 17;
      b.oval(i % 3 ? hair : shadeHex(hair, 1.05), 26 * Math.sin(a), 22 + Math.sin(a * 5) * 3.5,
        Math.cos(a) * 25, 9, 9.4, 9, b.detail ? 10 : 6);
    }
    b.oval(hair, 0, 34, 0, 25, 12, 24);
  } else {
    // Swept fringe, with a separate line of highlights on the crest.
    for (let i = 0; i < 5; i++) {
      const points = [[15, 25 + i * 2, 18, 5], [6, 22 + i * 2.6, 27 - i * 1.6, 6],
        [-8, 19 + i * 2.7, 27 - i * 0.7, 6], [-20, 16 + i * 2, 22, 5], [-28, 7, 13, 1]];
      b.strand(i === 2 ? highlight : hair, points);
    }
    if (prop === 'bun' || prop === 'nurse_cross' || prop === 'apron') {
      b.oval(hair, 0, 32, -27, 18, 17, 18);
      b.oval(prop === 'apron' ? accent : '#edbc66', 0, 25, -26, 19, 3.6, 19);
    } else if (prop === 'laptop') {
      for (const s of sides) {
        b.strand(hair, [[s * 26, 22, -3, 9], [s * 28, 2, -2, 9], [s * 29, -16, 0, 9], [s * 30, -29, 9, 7], [s * 21, -38, 15, 1.2]]);
      }
    }
  }
}

export function buildPortrait(parent, person, detail) {
  const app = person.appearance;
  const head = new Group();
  parent.add(head);
  head.position.y = 268;
  head.rotation.order = 'YXZ';
  head.scale.set(0.89, 0.965, 0.94);
  const broad = ['trucker_cap', 'hardhat', 'part', 'beanie'].includes(app.prop);
  const face = new Figure(detail);
  const zAt = sculptFace(face, app, broad, app.prop === 'trucker_cap' || app.prop === 'part');
  hairAndHats(face, app);
  face.mesh(head);
  const worried = person.status === 'struggling';
  return { head, ...expression(head, app, broad, zAt, detail, worried) };
}
