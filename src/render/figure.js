// Indexed surfaces for the articulated residents. Model in thousandths of a
// tile, join the pieces at each joint into one draw, then scale the whole rig.
import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, RepeatWrapping, Vector3,
} from 'three';

// Two repeating monochrome patterns in one 16 KB map. Twill threads and
// short, staggered whiskers are mipmapped so neither sparkles at a distance.
function grainMap() {
  const pixels = new Uint8Array(64 * 64 * 4);
  let seed = 223;
  for (let i = 0; i < 4096; i++) {
    const x = i & 63, y = i >> 6;
    seed = Math.imul(seed, 16807) >>> 0;
    const grain = seed / 4294967296;
    const twill = Math.sin((x + y) * Math.PI / 2) * 0.15 + Math.sin(x * Math.PI / 2) * 0.09;
    pixels[i * 4] = 255 * (0.28 + twill + grain * 0.44);
    pixels[i * 4 + 1] = grain > 0.82 ? 40 : grain > 0.3 ? 155 : 245;
    pixels[i * 4 + 3] = 255;
  }
  const tex = new DataTexture(pixels, 64, 64);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
const grain = grainMap();

// A soft, camera-relative bounce light keeps expressions readable with the
// setting sun behind the person. The edge light picks up a little warm sky.
export const portrait = new MeshLambertMaterial({ vertexColors: true });
portrait.onBeforeCompile = shader => {
  shader.uniforms.figureGrain = { value: grain };
  shader.vertexShader = `
    attribute vec2 fabricAndRim;
    varying vec4 surface;
    varying float rimWeight;
  ` + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    #ifdef USE_SKINNING
      // Game-scale Blender positions in the same textile space as Figure.
      surface = vec4(position * 1785.714, fabricAndRim.x);
    #else
      surface = vec4(position, fabricAndRim.x);
    #endif
    rimWeight = fabricAndRim.y;
  `);
  shader.fragmentShader = `
    uniform sampler2D figureGrain;
    varying vec4 surface;
    varying float rimWeight;
  ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec3 viewDir = normalize(vViewPosition);
    float fill = max(0., dot(normal, normalize(vec3(-.94, .32, .55))));
    float key = max(0., dot(normal, normalize(vec3(-1., .42, -.24))));
    float edge = 1. - clamp(dot(normal, viewDir), 0., 1.);
    float cloth = max(0., surface.w);
    vec2 uvCloth = (surface.xy + surface.z * vec2(.32, .18)) / 19.;
    // Wrap whiskers around the jaw instead of stretching a planar pattern
    // across the cheeks as the head turns.
    vec2 uvFiber = uvCloth;
    if (surface.w < 0.) {
      uvFiber = vec2(1.93 * atan(surface.x, surface.z + .001), surface.y / 24.);
    }
    vec2 grain = texture2D(figureGrain, uvFiber).rg;
    float fiberLight = 1. + surface.w * (surface.w < 0. ? (.55 - grain.g) * .72 : (grain.r - .5) * .89);
    // The sun grazes the cheek and catches threads on the turned shoulder.
    // Preserve the town's daylight cycle on the shadow side of the face.
    vec3 bounce = vec3(.088, .056, .055) + vec3(.58, .32, .17) * fill;
    outgoingLight = .67 * outgoingLight + diffuseColor.rgb * bounce;
    outgoingLight *= fiberLight;
    float sheen = (.045 + .095 * cloth) * smoothstep(.24, .87, edge);
    float rim = key * (.43 * edge + 1.02 * edge * edge);
    outgoingLight += rimWeight * (vec3(1., .47, .16) * rim + vec3(.68, .57, .65) * sheen
      + vec3(.15, .073, .026) * key * key);
    #include <opaque_fragment>
  `);
};

const tau = 2 * Math.PI;
export const mix = (a, b, w) => new Color(a).lerp(new Color(b), w);

export class Figure {
  constructor(detail, fiber = 0, rim = 1) {
    this.rim = rim;
    this.fiber = fiber;
    this.fabricAndRim = [];
    this.detail = detail;
    this.positions = [];
    this.colors = [];
    this.indices = [];
    this.paint = new Color();
  }

  point(x, y, z, color, light = 1) {
    this.positions.push(x, y, z);
    this.fabricAndRim.push(this.fiber, this.rim);
    if (typeof color === 'string' && color !== this.hex) {
      this.hex = color;
      this.paint.set(color);
    }
    const { r, g, b } = typeof color === 'string' ? this.paint : color;
    this.colors.push(r * light, g * light, b * light);
  }

  // Join neighboring rows. The last point wraps only for a closed contour.
  rows(n, m, closed = true) {
    let a = this.positions.length / 3 - n * m;
    for (let j = 1; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const p = a++;
        if (i === n - 1 && !closed) break;
        const q = i === n - 1 ? p - n + 1 : p + 1;
        this.indices.push(p, q, p + n, p + n, q, q + n);
      }
    }
  }

  // Horizontal sections [height, width radius, depth radius, depth offset, shade].
  profile(color, sections, n = this.detail ? 24 : 10, x = 0) {
    for (const [y, rx, rz, z = 0, k = 1] of sections) {
      for (let i = 0; i < n; i++) {
        const a = tau * i / n;
        this.point(x + rx * Math.sin(a), y, z + rz * Math.cos(a), color, k);
      }
    }
    this.rows(n, sections.length);
  }

  // Pinch the cloth diagonally near an elbow or waistband. Interpolate
  // between pattern sections so the silhouette follows the high points too.
  garment(color, sections, sleeve = false, shoulder = 0) {
    if (!this.detail) return this.profile(color, sections, 10);
    const n = sleeve ? 20 : 40;
    const rim = this.rim;
    let m = 0;
    for (let j = 0; j < sections.length; j++) {
      const [y0, w0, r0, z0 = 0, k0 = 1] = sections[j];
      const [y1, w1, r1, z1 = 0, k1 = 1] = sections[j + 1] || sections[j];
      const rows = Math.max(1, Math.ceil((y1 - y0) / (sleeve ? 1.45 : 1.85)));
      for (let l = 0; l < rows; l++, m++) {
        const t = l / rows;
        const y = y0 + t * (y1 - y0);
        const band = sleeve ? 0.19 + 0.9 * Math.exp(-(((y + 33) / 15) ** 2))
          : Math.exp(-(((y - 149) / 16) ** 2)) + 0.62 * Math.exp(-(((y - 193) / 21) ** 2));
        for (let i = 0; i < n; i++) {
          const a = tau * i / n;
          const side = Math.sin(a), front = Math.cos(a);
          const damp = sleeve ? 1 : Math.min(1, side * side * 1.65);
          const phase = (sleeve ? y * 0.64 : y * 0.39) + 2.35 * Math.sin(a * 2 + y * 0.073);
          const fold = (Math.sin(phase) - 0.27 * Math.sin(2 * phase)) * band * damp;
          const volume = 1 + fold * (sleeve ? 0.061 : 0.029);
          const x = (w0 + (w1 - w0) * t) * side * volume;
          const z = z0 + (z1 - z0) * t + (r0 + (r1 - r0) * t) * front * volume;
          // An arm beside the torso casts a contact shadow down the seam.
          // The front panels and inside of the sleeve get no grazing light.
          const inner = shoulder ? Math.max(0, -side * shoulder) : 0;
          const occlusion = sleeve ? inner * 0.4 : 0.32 * Math.abs(side) ** 4;
          this.rim = rim * (1 - inner) ** 4;
          this.point(x, y, z, color, (k0 + (k1 - k0) * t) * (1 + fold * 0.26 - occlusion));
        }
      }
    }
    this.rim = rim;
    this.rows(n, m);
  }

  oval(color, x, y, z, rx, ry, rz, n = this.detail ? 14 : 8) {
    const m = Math.ceil(n / 2);
    for (let j = 0; j <= m; j++) {
      const v = Math.PI * (j / m - 0.5);
      const r = Math.cos(v);
      for (let i = 0; i < n; i++) {
        const u = tau * i / n;
        this.point(x + rx * r * Math.sin(u), y + ry * Math.sin(v), z + rz * r * Math.cos(u), color);
      }
    }
    this.rows(n, m + 1);
  }

  // Follow a bent seam, curl or finger, keeping the frame continuous.
  strand(color, points, radius, n = this.detail ? 7 : 4) {
    const axis = new Vector3(), up = new Vector3(), right = new Vector3();
    const last = points.length - 1;
    for (let j = 0; j <= last; j++) {
      const [x, y, z, r = radius] = points[j];
      const a = points[Math.max(0, j - 1)], b = points[Math.min(last, j + 1)];
      axis.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (j === 0) {
        if (Math.abs(axis.z) < 0.9) up.set(0, 0, 1);
        else up.set(0, 1, 0);
      }
      right.crossVectors(up, axis).normalize();
      up.crossVectors(axis, right);
      for (let i = 0; i < n; i++) {
        const a = tau * i / n;
        const s = r * Math.sin(a), c = r * Math.cos(a);
        this.point(x + c * right.x + s * up.x, y + c * right.y + s * up.y, z + c * right.z + s * up.z, color);
      }
    }
    this.rows(n, last + 1);
  }

  panel(color, points) {
    const a = this.positions.length / 3;
    for (const [x, y, z] of points) this.point(x, y, z, color);
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[0], [u, v] = points[i], [s, t] = points[i + 1];
      if ((u - x) * (t - y) > (s - x) * (v - y)) this.indices.push(a, a + i, a + i + 1);
      else this.indices.push(a, a + i + 1, a + i);
    }
  }

  mesh(parent, x = 0, y = 0, z = 0) {
    const geo = new BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('fabricAndRim', new Float32BufferAttribute(this.fabricAndRim, 2));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, portrait);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
}
