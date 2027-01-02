// Architectural paintwork for the miniature town. One mipmapped canvas shared
// by every block. The geometry batches change when the town evolves.
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DataTexture, Float32BufferAttribute, Mesh,
  LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial, MeshLambertMaterial,
  RepeatWrapping, ShaderMaterial, SRGBColorSpace,
} from 'three';
import { Z_SCALE, toLinearRGB } from './shared3d.js';
import { paintShopArt } from './shopArt.js';
import { art } from './art.js';

const WIDTH = 1024;
const HEIGHT = 2048;
const TRIM = '#fff1d6';
const INK = '#203740';

function rect(ctx, fill, x, y, width, height) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
}

function wash(ctx, height, stops) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
}

// Extract only the relief from a painted material. Normalize its midtones so
// the roof and wall colors still come from the lot owner's palette.
function paintedRelief(ctx, type) {
  const sheet = art.materials;
  if (!sheet) return false;
  const roof = type === 'roof';
  const edge = 7; // Exclude the seam between adjacent materials.
  const w = sheet.naturalWidth / 2;
  const h = sheet.naturalHeight / 2;
  const swatch = document.createElement('canvas');
  swatch.width = swatch.height = 256;
  const c = swatch.getContext('2d', { willReadFrequently: true });
  c.filter = 'grayscale(100%)';
  c.drawImage(sheet, (roof ? w : 0) + edge, edge, w - 2 * edge, h - 2 * edge, 0, 0, 256, 256);
  const image = c.getImageData(0, 0, 256, 256);
  const bytes = image.data;
  let mean = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    // Grayscale fallback for mobile browsers without canvas filters.
    const value = bytes[i] * 0.299 + bytes[i + 1] * 0.587 + bytes[i + 2] * 0.114;
    bytes[i] = bytes[i + 1] = bytes[i + 2] = value;
    mean += value;
  }
  mean /= bytes.length / 4;
  const target = roof ? 213 : 205;
  const gain = Math.min(1.52, target / Math.max(1, mean));
  for (let i = 0; i < bytes.length; i += 4) {
    const luminance = target + (bytes[i] - mean) * gain;
    bytes[i] = bytes[i + 1] = bytes[i + 2] = luminance;
  }
  c.putImageData(image, 0, 0);
  // Mirror every other tile to avoid a hard seam at the material repeat.
  for (let column = 0; column < 2; column++) {
    ctx.save();
    const span = roof ? 256 : 128;
    ctx.translate(column * span * 2, 0);
    if (column) ctx.scale(-1, 1);
    ctx.drawImage(swatch, 0, 0, span, span);
    if (!roof) {
      ctx.translate(0, 256);
      ctx.scale(1, -1);
      ctx.drawImage(swatch, 0, 0, span, span);
    }
    ctx.restore();
  }
  return true;
}

// Neutral relief maps. Tint with the lot's actual wall color at build time.
function masonry(ctx, type) {
  rect(ctx, '#fff', 0, 0, 256, 256);
  if (type === 'brick' && paintedRelief(ctx, type)) {
    rect(ctx, wash(ctx, 256, [[0, '#2b161448'], [0.11, '#2b161400'], [0.85, '#36221a00'], [1, '#36221a46']]), 0, 0, 256, 256);
    return;
  }
  const courses = type === 'brick' ? 31 : type === 'stone' ? 10 : 16;
  const height = 256 / courses;
  const width = type === 'brick' ? 24 : 64;
  for (let i = 0; i < courses; i++) {
    if (type === 'metal') {
      rect(ctx, '#d4d7db', i * height, 0, 3, 256);
    } else if (type === 'wood') {
      rect(ctx, '#dad8d3', 0, i * height, 256, 1.6);
      rect(ctx, '#f3f2ef', 0, i * height + 2, 256, 3);
    } else {
      const y = i * height;
      for (let x = -width * (i % 2) / 2; x < 256; x += width) {
        const variation = 0.5 + Math.sin(i * 45 + x) * 0.5;
        const tint = type === 'brick' ? 0.12 + variation * 0.16 : 0.04 + variation * 0.09;
        rect(ctx, '#faf4ea', x, y, width, height);
        rect(ctx, 'rgba(46,16,18,' + tint + ')', x, y, width - 1, height - 1);
        rect(ctx, '#ffffff42', x + 1, y, width - 3, 0.9);
        rect(ctx, '#47222534', x, y + height - 1.7, width - 1, 0.9);
        rect(ctx, '#47283120', x + width - 1.8, y, 0.8, height - 1);
      }
    }
  }
  // Chipped paint and kiln marks are drawn only when the atlas is built.
  if (type !== 'metal') {
    let seed = 43;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 3200; i++) {
      rect(ctx, i % 2 ? '#fffaf335' : '#361d2a25', random() * 256, random() * 256, random() * 2.3, 1.2);
    }
  }
  rect(ctx, wash(ctx, 256, [[0, '#2b28344d'], [0.14, '#3c364100'], [0.76, '#312b3600'], [1, '#261f344d']]), 0, 0, 256, 256);
  if (type !== 'brick') for (const x of [0, 248]) rect(ctx, '#ffffffba', x, 0, 8, 256);
}

function glass(ctx, w, mode) {
  const colors = {
    sky: ['#477093', '#a3d4da', '#598998', '#2e5060'],
    shade: ['#243e58', '#608ca4', '#37596b', '#213342'],
    night: ['#1b243a', '#43516b', '#313c54', '#172033'],
    glow: ['#7e3628', '#f9aa52', '#ffd67d', '#c2612c'],
  }[mode];
  rect(ctx, wash(ctx, 128, [[0, colors[0]], [0.44, colors[1]], [0.66, colors[2]], [1, colors[3]]]), 0, 0, w, 128);
  for (const [x, dw] of [[0.56, 0.18], [0.78, 0.05]]) {
    ctx.fillStyle = '#fffcef30';
    ctx.beginPath();
    ctx.moveTo(w * x, 0);
    ctx.lineTo(w * (x + dw), 0);
    ctx.lineTo(w * (x + dw - 0.5), 128);
    ctx.lineTo(w * (x - 0.5), 128);
    ctx.fill();
  }
}

function windowPane(ctx, mode, curtains) {
  glass(ctx, 128, mode);
  const lit = mode === 'glow';
  if (lit && curtains) {
    for (const [x, y] of [[51, 44], [84, 82]]) {
      rect(ctx, '#78462f', x - 1, 0, 2, y);
      const light = ctx.createRadialGradient(x, y, 3, x, y, 38);
      light.addColorStop(0, '#fffbe6');
      light.addColorStop(0.24, '#ffe590');
      light.addColorStop(1, '#ffa04200');
      rect(ctx, light, x - 38, y - 38, 76, 76);
      ctx.fillStyle = '#ffedaa';
      ctx.beginPath();
      ctx.arc(x, y, 10, Math.PI, Math.PI * 2);
      ctx.fill();
      rect(ctx, '#fff9d0', x - 11, y, 22, 3);
    }
  }
  if (curtains) {
    for (const side of [0, 1]) {
      ctx.save();
      if (side) { ctx.translate(128, 0); ctx.scale(-1, 1); }
      for (let fold = 3; fold >= 0; fold--) {
        const x = fold * 10;
        ctx.beginPath();
        ctx.moveTo(x + 4, 0);
        ctx.lineTo(x + 12, 0);
        ctx.quadraticCurveTo(x + 8, 42, x * 0.49 + 9, 80);
        ctx.lineTo(x * 0.7 + 11, 128);
        ctx.lineTo(x * 0.7, 128);
        ctx.lineTo(x * 0.49, 80);
        const silk = ctx.createLinearGradient(x, 2, x + 11, 4);
        silk.addColorStop(0, lit ? '#945332' : '#93929980');
        silk.addColorStop(0.54, lit ? '#ffdfa3' : '#efede3bd');
        silk.addColorStop(1, lit ? '#db8e53' : '#bab3a784');
        ctx.fillStyle = silk;
        ctx.fill();
      }
      rect(ctx, '#a7774b', 3, 78, 20, 4);
      ctx.restore();
    }
  }
  // Deep reveal, window sash, muntins and projecting sill.
  ctx.strokeStyle = '#192c3b9c';
  ctx.lineWidth = 21;
  ctx.strokeRect(0, 0, 128, 128);
  ctx.strokeStyle = '#f9e9c9';
  ctx.lineWidth = 12;
  ctx.strokeRect(0, 0, 128, 128);
  const sash = curtains ? '#302f31' : TRIM;
  rect(ctx, sash, 62, 5, 4, 114);
  rect(ctx, sash, 6, 55, 116, 4);
  rect(ctx, '#e2c8a4', 0, 117, 128, 5);
  rect(ctx, '#8f7b68', 0, 122, 128, 6);
}

function entrance(ctx, color) {
  rect(ctx, TRIM, 0, 0, 128, 128);
  rect(ctx, INK, 7, 4, 114, 124);
  rect(ctx, color, 11, 7, 106, 121);
  rect(ctx, '#14263188', 21, 15, 86, 44);
  rect(ctx, '#8baebb', 26, 18, 76, 37);
  rect(ctx, color, 62, 16, 4, 42);
  rect(ctx, color, 25, 35, 78, 2);
  for (const x of [23, 68]) {
    rect(ctx, '#12212b64', x, 71, 37, 46);
    rect(ctx, color, x + 3, 73, 31, 42);
  }
  rect(ctx, '#e4a746', 95, 62, 16, 4);
  rect(ctx, '#ffe3a1', 104, 61, 8, 6);
}

// The display lights stay on after sunset. Merchandise sits behind the glass.
function display(ctx, lit, kind) {
  glass(ctx, 256, lit ? 'glow' : 'shade');
  // Stock shelves recede behind the featured objects in the display.
  const stock = ['#844c37', '#d98744', '#336f69', '#c79a62', '#b25737'];
  for (const x of [45, 211]) {
    rect(ctx, lit ? '#8f4727' : '#334555', x - 41, 12, 83, 116);
    for (const y of [33, 59, 84]) {
      for (let i = 0; i < 11; i++) {
        const left = x - 38 + i * 7;
        const h = 9 + (i * 13 + y + x) % 9;
        const fill = stock[(i + y + x) % stock.length];
        rect(ctx, fill, left, y - h, 6, h);
        if (kind !== 'books') rect(ctx, fill, left + 1, y - h - 3, 4, 3);
        rect(ctx, '#f7dbaf', left + 1, y - h + 3, 4, kind === 'books' ? 1 : 4);
      }
      rect(ctx, '#492823', x - 40, y, 80, 5);
      rect(ctx, '#e29e5e', x - 40, y, 80, 1);
    }
    rect(ctx, lit ? '#f994293b' : '#4978906c', x - 41, 12, 83, 116);
    rect(ctx, INK, x - 1, 0, 2, 43);
    const light = ctx.createRadialGradient(x, 46, 2, x, 46, 40);
    light.addColorStop(0, '#fff9d6');
    light.addColorStop(0.3, lit ? '#ffcc70cd' : '#ffcf7379');
    light.addColorStop(1, '#ff9a2300');
    rect(ctx, light, x - 40, 6, 80, 80);
    ctx.fillStyle = lit ? '#fff6b9' : '#f0c172';
    ctx.beginPath();
    ctx.arc(x, 46, 10, Math.PI, 2 * Math.PI);
    ctx.fill();
    rect(ctx, '#fffacd', x - 11, 46, 22, 2);
    if (kind === 'bikes') {
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      for (const offset of [-19, 19]) {
        ctx.beginPath();
        ctx.arc(x + offset, 87, 11, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.strokeStyle = x < 100 ? '#ffb338' : '#ef7953';
      for (const [a, b] of [[19, 87], [11, 64], [17, 63], [11, 64], [14, 71], [-3, 87], [-19, 87], [-8, 71], [14, 71], [-8, 71], [-3, 87], [-10, 66], [-15, 66]]) {
        ctx.lineTo(x + a, b);
      }
      ctx.stroke();
    } else if (kind === 'cafe') {
      for (const a of [x - 20, x, x + 20]) {
        ctx.strokeStyle = TRIM;
        ctx.beginPath();
        ctx.lineWidth = 2;
        ctx.arc(a + 5, 92, 4, 0, Math.PI * 2);
        ctx.stroke();
        rect(ctx, TRIM, a - 6, 87, 12, 11);
        rect(ctx, '#754833', a - 5, 87, 10, 2);
      }
      for (const a of [x - 26, x + 10]) rect(ctx, '#bb553e', a, 108, 16, 20);
    } else if (kind === 'grocer') {
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 7 - row; i++) {
          ctx.fillStyle = ['#d85532', '#ffaf26', '#8fae47'][(i + row) % 3];
          ctx.beginPath();
          ctx.arc(x + (i - 3) * 9 + row * 4, 94 - row * 8, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rect(ctx, '#b57b48', x - 32, 92, 64, 7);
    } else {
      for (let i = 0; i < 6; i++) {
        const high = 8 + (i * 11 % 13);
        rect(ctx, ['#b85939', '#d99b46', '#477961'][i % 3], x - 26 + 9 * i, 99 - high, 8, high);
      }
    }
    rect(ctx, '#3b2726', x - 42, 99, 84, 6);
    rect(ctx, '#f5bc82', x - 42, 99, 84, 2);
    rect(ctx, '#28413d', x - 42, 105, 84, 23);
    rect(ctx, '#486660', x - 37, 109, 74, 15);
    rect(ctx, '#2d504a', x - 36, 110, 72, 13);
    rect(ctx, '#f6ffff16', x + 6, 14, 11, 91);
    rect(ctx, '#f6ffff24', x + 21, 14, 2, 91);
  }
  for (const x of [0, 83, 168, 251]) rect(ctx, '#563d2f', x, 0, 5, 128);
  entranceOnGlass(ctx, lit);
  rect(ctx, '#60412d', 0, 20, 256, 5);
  rect(ctx, '#f0cb88', 0, 24, 256, 1);
}

function entranceOnGlass(ctx, lit) {
  rect(ctx, INK, 96, 26, 64, 102);
  rect(ctx, wash(ctx, 115, lit ? [[0, '#99372a'], [0.65, '#ffda92'], [1, '#914724']] :
    [[0, '#3e5d68'], [0.65, '#84afb1'], [1, '#32515c']]), 101, 31, 54, 78);
  rect(ctx, '#fffff032', 107, 31, 7, 78);
  rect(ctx, '#fff8d349', 116, 31, 2, 78);
  rect(ctx, '#855637', 100, 108, 56, 2);
  rect(ctx, '#ffd680', 145, 76, 5, 17);
  rect(ctx, '#162e37', 110, 48, 36, 16);
  ctx.fillStyle = TRIM;
  ctx.textAlign = 'center';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('OPEN', 128, 60);
}

// One tile of fine grit, weathering and flecks in the paint. The mip chain
// filters out all three as the buildings shrink down to map size.
function plasterGrain() {
  const n = 256;
  const pixels = new Uint8Array(n * n * 4);
  let seed = 7987;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const noise = Float32Array.from({ length: n * n }, random);
  function smooth(x, y, scale) {
    const u = x / scale, v = y / scale;
    const i = Math.floor(u), j = Math.floor(v);
    const fx = u - i, fy = v - j;
    const w = n / scale;
    const row = k => noise[k * w + i] * (1 - fx) + noise[k * w + (i + 1) % w] * fx;
    return row(j) * (1 - fy) + row((j + 1) % w) * fy;
  }
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      pixels[i++] = random() * 255;
      pixels[i++] = smooth(x, y, 4) * 255;
      pixels[i++] = smooth(x, y, 16) * 255;
      pixels[i++] = 255;
    }
  }
  const texture = new DataTexture(pixels, n, n);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapT = texture.wrapS = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

// The opaque trim and the cladding share their grain in world space, so
// cornices, brackets, and window reveals have the same scale of wear.
function architecturalFinish(material, grain) {
  material.customProgramCacheKey = () => 'cedar-architecture';
  material.onBeforeCompile = shader => {
    shader.uniforms.plaster = { value: grain };
    shader.vertexShader = 'varying vec2 wearUV;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      wearUV = (abs(normal.y) > 0.7 ? position.xz : vec2(position.x + position.z, position.y)) * 2.45;
    `);
    shader.fragmentShader = 'varying vec2 wearUV; uniform sampler2D plaster;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 tooth = texture2D(plaster, wearUV).rgb - 0.5;
      float relief = 1.0 + dot(tooth, vec3(0.39, 0.28, 0.15));
      // Warm indirect bounce in the shadowed faces of light stone and timber.
      vec3 bounce = vec3(0.122, 0.084, 0.050);
      #ifdef USE_MAP
        if (vMapUv.y > 0.875 && vMapUv.x > 0.25 && vMapUv.x < 0.5) {
          // Light mortar is distinct from the fired clay. Keep it neutral
          // even when the owner changes the color of a brick building.
          float lime = smoothstep(0.68, 0.95, sampledDiffuseColor.r);
          outgoingLight += lime * vec3(0.102, 0.092, 0.070);
          bounce += vec3(0.196, 0.153, 0.112);
        }
        if (vMapUv.y < 0.051 && vMapUv.x > 0.36) {
          // The fabric catches the warmth from the display directly below.
          bounce += vec3(0.142, 0.109, 0.057);
        }
      #endif
      outgoingLight = (outgoingLight + bounce * diffuseColor.rgb) * relief;
      #include <opaque_fragment>
    `);
  };
  return material;
}

// A single material for Blender architecture. The reserved glass swatches
// catch moving sky reflections. Only some panes warm up in the evening.
function buildingFinish(grain, atlas, dusk) {
  const material = architecturalFinish(new MeshLambertMaterial({ vertexColors: true }), grain);
  const base = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'cedar-buildings';
  material.onBeforeCompile = shader => {
    base(shader);
    shader.uniforms.evening = dusk;
    shader.uniforms.clay = { value: atlas };
    shader.vertexShader = 'attribute float finish; varying vec3 detail; varying float surface;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        detail = vec3(position.x + position.z, position.y, modelMatrix[3].x + 4.0 * modelMatrix[3].z);
        surface = finish;
      `);
    shader.fragmentShader = 'uniform float evening; uniform sampler2D clay; varying vec3 detail; varying float surface;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        if (surface > 2.5) {
          outgoingLight += vec3(1.0, .58, .2) * (.42 + evening);
        } else if (surface > 1.5) {
          // Sample the existing painted brick tile without spilling over
          // its edges, even where mip levels change across a corner.
          vec2 wall = detail.xy * vec2(1.25, 1.65);
          vec2 span = vec2(.244, .122);
          vec3 clayColor = textureGrad(clay, vec2(.253,.878) + span * fract(wall),
            dFdx(wall) * span, dFdy(wall) * span).rgb;
          outgoingLight *= .49 + .79 * clayColor;
          outgoingLight += .083 * smoothstep(.75, .98, clayColor.r);
        } else if (surface > .5) {
          vec3 eye = normalize(vViewPosition);
          vec3 reflected = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
          float sky = smoothstep(-.37, .26, reflected.y);
          float streak = fract(detail.x * 3.2 - detail.y * 1.72 + reflected.x * .45);
          float shine = smoothstep(.88, .95, streak) * (1. - smoothstep(.95, 1., streak));
          outgoingLight += vec3(.21, .32, .41) * (.07 + .42 * sky + .30 * shine) * (1. - evening);
          // Snap the interpolated lot seed before hashing. Interpolation
          // noise is visible as flickering dark pixels in the lit glass.
          float lot = floor(2. * detail.z + .5);
          float room = fract(sin(floor(detail.y * 2.7) * 28. + lot * 6.55) * 572.06);
          float glow = smoothstep(.12, .45, room) * evening;
          outgoingLight = mix(outgoingLight, vec3(1.35, .54, .135) +
            diffuseColor.rgb * vec3(.76, .67, .32), glow);
        }
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Real depth-tested light pools on the wall behind each frame and across
// the pavement. All the windows, pendants and neon share one draw call.
function poolsMaterial() {
  return new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false,
    vertexColors: true,
    vertexShader: `
      varying vec2 ellipse;
      varying vec3 warm;
      void main() {
        ellipse = uv * 2.0 - 1.0;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        warm = color * (1.0 - smoothstep(7.0, 22.0, -view.z));
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      varying vec2 ellipse;
      varying vec3 warm;
      void main() {
        float falloff = max(0.0, 1.0 - dot(ellipse, ellipse));
        gl_FragColor = vec4(warm, falloff * falloff);
      }
    `,
  });
}

class PanelBatch {
  constructor(material) {
    this.material = material;
    this.vertices = [];
    this.colors = [];
    this.uv = [];
    this.indices = [];
  }

  // Face-local left/right coordinates run along u (north/south) or v (east/west).
  quad(face, plane, a, b, low, high, color, region) {
    if (face === 'north' || face === 'east') [a, b] = [b, a];
    const point = (across, z) => face === 'south' || face === 'north'
      ? [across, z * Z_SCALE, plane] : [plane, z * Z_SCALE, across];
    this.panel([point(a, low), point(b, low), point(b, high), point(a, high)], color, region);
  }

  panel(corners, color, [x, y, w, h] = [0, 0, WIDTH, HEIGHT]) {
    const start = this.vertices.length / 3;
    const tint = toLinearRGB(color);
    for (let i = 0; i < 4; i++) {
      this.vertices.push(...corners[i]);
      this.colors.push(...tint);
      const s = i === 0 || i === 3 ? x + 1 : x + w - 1;
      const t = i < 2 ? y + h - 1 : y + 1;
      this.uv.push(s / WIDTH, 1 - t / HEIGHT);
    }
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  // Shared vertices make the fabric read as one smooth curved surface.
  canopy(rows, color, [x, y, w, h]) {
    const tint = toLinearRGB(color);
    for (const [i, [left, right, t]] of rows.entries()) {
      const v = this.vertices.length / 3;
      this.vertices.push(...left, ...right);
      this.colors.push(...tint, ...tint);
      const row = 1 - (y + 1 + (h - 2) * t) / HEIGHT;
      this.uv.push((x + 1) / WIDTH, row, (x + w - 1) / WIDTH, row);
      if (i) this.indices.push(v, v + 1, v - 1, v, v - 1, v - 2);
    }
  }

  finish(group, disposables) {
    if (!this.vertices.length) return;
    const geo = new BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position', new Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (this.material.isMeshLambertMaterial) geo.computeVertexNormals();
    group.add(new Mesh(geo, this.material));
    disposables.push(geo);
    this.vertices.length = this.colors.length = this.uv.length = this.indices.length = 0;
  }
}

export class FacadeArt {
  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    const paint = (x, y, w, h, draw) => {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      draw(ctx);
      ctx.restore();
    };
    this.cladding = {};
    ['wood', 'brick', 'stone', 'metal'].forEach((type, i) => {
      paint(i * 256, 0, 256, 256, ctx => masonry(ctx, type));
      this.cladding[type] = [i * 256, 0, 256, 256];
    });
    ['sky', 'shade', 'night', 'glow'].forEach((mode, i) => {
      for (let j = 0; j < 2; j++) paint(i * 256 + j * 128, 256, 128, 128, ctx => windowPane(ctx, mode, j));
    });
    ['#984632', '#246d66', '#2e5970', '#654032'].forEach((color, i) => {
      paint(i * 128, 384, 128, 128, ctx => entrance(ctx, color));
    });
    // Shop variants and corrugated service shutters all use the same two batches.
    ['books', 'grocer', 'cafe', 'bikes'].forEach((kind, i) => {
      paint(i * 256, 512, 256, 128, ctx => display(ctx, false, kind));
      paint(i * 256, 640, 256, 128, ctx => display(ctx, true, kind));
    });
    paint(512, 384, 256, 128, ctx => {
      rect(ctx, '#1b2c36', 0, 0, 256, 128);
      for (let i = 0; i < 9; i++) {
        rect(ctx, '#668291', 9, 6 + i * 13, 238, 11);
        rect(ctx, '#97aab4', 9, 6 + i * 13, 238, 2);
      }
      for (const x of [18, 75, 132, 189]) rect(ctx, '#163b45', x, 46, 50, 10);
    });
    paint(768, 384, 256, 128, ctx => {
      rect(ctx, '#1e2938', 0, 0, 256, 128);
      for (let i = 0; i < 8; i++) {
        rect(ctx, '#4c5f70', 8, 6 + i * 15, 240, 9);
        rect(ctx, '#758592', 8, 6 + i * 15, 240, 2);
      }
    });
    paint(0, 768, 512, 256, ctx => {
      if (paintedRelief(ctx, 'roof')) return;
      rect(ctx, '#c6c8cc', 0, 0, 512, 256);
      for (let row = 0; row < 12; row++) {
        for (let col = -1; col < 10; col++) {
          const x = (col + 0.5 * (row % 2)) * 52;
          const y = row * 22;
          const tint = 238 + Math.round(Math.sin(row * 13 + col * 4) * 14);
          rect(ctx, 'rgb(' + tint + ',' + tint + ',' + tint + ')', x, y, 51, 20);
        }
      }
    });
    paint(512, 768, 512, 256, ctx => {
      rect(ctx, '#596167', 0, 0, 512, 256);
      for (let i = 0; i < 3; i++) {
        rect(ctx, '#bfc9c6', 8 + i * 168, 7, 159, 242);
        rect(ctx, '#475759', 15 + i * 168, 16, 145, 223);
        for (let j = 0; j < 7; j++) rect(ctx, '#70828b', 15 + i * 168, 20 + j * 32, 145, 20);
      }
    });
    this.interior = art.interior;
    paintShopArt(paint, this.interior);
    paint(768, 1896, 256, 48, c => {
      for (const y of [14, 32]) rect(c, '#d4c5a3', 0, y, 256, 5);
      for (let i = 0; i < 16; i++) {
        const x = i * 16 + 2;
        rect(c, '#fff4dc', x, 7, 11, 39);
        rect(c, '#d9c7a8', x + 9, 7, 2, 39);
        c.fillStyle = '#fff4dc';
        c.beginPath();
        c.moveTo(x, 7);
        c.lineTo(x + 5.5, 1);
        c.lineTo(x + 11, 7);
        c.fill();
      }
    });
    this.signs = new Map();
    this.map = new CanvasTexture(canvas);
    this.map.colorSpace = SRGBColorSpace;
    this.map.anisotropy = 2;
    const grain = plasterGrain();
    this.evening = { value: 0 };
    this.building = buildingFinish(grain, this.map, this.evening);
    this.stone = architecturalFinish(new MeshLambertMaterial({ vertexColors: true }), grain);
    this.walls = new PanelBatch(architecturalFinish(new MeshLambertMaterial({
      map: this.map, alphaTest: 0.42, vertexColors: true, polygonOffset: true, polygonOffsetUnits: -1,
    }), grain));
    this.pools = new PanelBatch(poolsMaterial());
    this.paint = new PanelBatch(new MeshBasicMaterial({ map: this.map, alphaTest: 0.42, vertexColors: true }));
  }

  clad(type, u0, v0, u1, v1, bottom, top, color) {
    const material = this.cladding[type];
    this.walls.quad('south', v1 + 0.001, u0, u1, bottom, top, color, material);
    this.walls.quad('north', v0 - 0.001, u0, u1, bottom, top, color, material);
    this.walls.quad('east', u1 + 0.001, v0, v1, bottom, top, color, material);
    this.walls.quad('west', u0 - 0.001, v0, v1, bottom, top, color, material);
  }

  pane(face, plane, a, b, low, high, lit, dusk, drapes) {
    // Sun-facing homes still show a few lamps and warm interiors during
    // the golden hour. Keep the other windows dark for contrast at night.
    const index = lit ? 3 : dusk > 0.2 ? 2 : (Math.sin(a * 61) > 0.2 ? 0 : 1);
    const curtain = drapes ?? (Math.sin((a + plane * 6) * 27) > 0.22);
    const tint = index === 3 ? '#fff' : face === 'west' || face === 'north' ? '#b3bdc8' : '#c9cbd2';
    if (lit && dusk > 0.2) {
      const sign = face === 'south' || face === 'east' ? 1 : -1;
      const extent = (b - a) * 0.49;
      this.pools.quad(face, plane - sign * 0.004, a - extent, b + extent, low - 0.30, high + 0.26, '#a26937');
    }
    this.paint.quad(face, plane, a - 0.009, b + 0.009, low - 0.03, high + 0.022, tint,
      [index * 256 + (curtain ? 128 : 0), 256, 128, 128]);
  }

  fence(u0, v0, u1, v1, z) {
    const base = (z + 0.014) * Z_SCALE;
    const high = base + 0.096;
    const region = [768, 1896, Math.min(256, Math.round(Math.hypot(u1 - u0, v1 - v0) * 18) * 16), 48];
    const line = [[u0, base, v0], [u1, base, v1], [u1, high, v1], [u0, high, v0]];
    this.walls.panel(line, '#fff', region);
    this.walls.panel([line[1], line[0], line[3], line[2]], '#fff', region);
  }

  door(face, plane, middle, bottom, width, height, style) {
    this.walls.quad(face, plane, middle - width / 2, middle + width / 2, bottom, bottom + height,
      '#fff', [(style % 4) * 128, 384, 128, 128]);
  }

  shop(face, plane, a, b, z, dusk, label) {
    const variant = /Bike/.test(label) ? 3 : /Diner|Coffee|Bakery/.test(label) ? 2 : /Grocer|Market/.test(label) ? 1 : 0;
    this.paint.quad(face, plane, a, b, z + 0.045, z + 0.87, '#e5ebee', [variant * 256, dusk > 0.2 ? 640 : 512, 256, 128]);
  }

  shutter(face, plane, a, b, z, h, vent = false) {
    this.walls.quad(face, plane, a, b, z, z + h, '#fff', [vent ? 768 : 512, 384, 256, 128]);
  }

  radiator(face, plane, a, b, low, high) {
    this.walls.quad(face, plane, a, b, low, high, '#fff', [512, 768, 512, 256]);
  }

  shingles(u0, v0, u1, v1, z, rise, color, axis) {
    const low = z * Z_SCALE + 0.0015;
    const high = low + rise * Z_SCALE;
    const area = [0, 768, 512, 256];
    if (axis === 'v') {
      const mid = (u0 + u1) / 2;
      this.walls.panel([[u0, low, v0], [u0, low, v1], [mid, high, v1], [mid, high, v0]], color, area);
      this.walls.panel([[u1, low, v1], [u1, low, v0], [mid, high, v0], [mid, high, v1]], color, area);
    } else {
      const mid = (v0 + v1) / 2;
      this.walls.panel([[u0, low, v1], [u1, low, v1], [u1, high, mid], [u0, high, mid]], color, area);
      this.walls.panel([[u1, low, v0], [u0, low, v0], [u0, high, mid], [u1, high, mid]], color, area);
    }
  }

  sign(face, plane, a, b, z, label) {
    if (!this.signs.has(label)) {
      const ctx = this.ctx;
      const slot = this.signs.size;
      if (slot >= 32) return;
      const x = slot % 4 * 256;
      const y = 1024 + Math.floor(slot / 4) * 64;
      const bg = ['#185852', '#7d3b2c', '#20415d', '#6a3837'][label.length % 4];
      rect(ctx, bg, x, y, 256, 64);
      ctx.strokeStyle = '#eabc7d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 6, y + 11, 244, 42);
      ctx.font = 'bold 25px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff5d4';
      ctx.fillText(label.toUpperCase(), x + 128, y + 41, 226);
      this.map.needsUpdate = true;
      this.signs.set(label, [x, y + 6, 256, 52]);
    }
    this.paint.quad(face, plane, a, b, z, z + 0.28, '#fff3e6', this.signs.get(label));
  }

  finish(group, disposables) {
    this.walls.finish(group, disposables);
    this.paint.finish(group, disposables);
    this.pools.finish(group, disposables);
  }
}
