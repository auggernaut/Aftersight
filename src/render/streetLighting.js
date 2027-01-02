import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DataTexture, Float32BufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial,
} from 'three';
import { art } from './art.js';
import { GRID_SIZE } from '../sim/town.js';
import { createRng } from '../sim/rng.js';

// Three frequencies of aggregate in one sample. Fine stone, chips in the
// traffic paint, and rougher patches of paving should all fade at map scale.
function roadGrain() {
  const n = 512, bytes = new Uint8Array(n * n * 4), rand = createRng(352);
  const seeds = Float32Array.from({length: n * n}, rand);
  function value(x, z, k) {
    const m = n / k;
    const x0 = Math.floor(x/k), z0 = Math.floor(z/k);
    const fx = x/k - x0, fz = z/k - z0;
    const row = r => seeds[(r % m)*n + x0] * (1-fx) + seeds[(r % m)*n + (x0+1)%m] * fx;
    return row(z0) * (1-fz) + row(z0+1) * fz;
  }
  for (let z = 0, i = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const fine = rand(), chips = value(x,z,4);
      bytes[i++] = 180*fine + 75*rand();
      bytes[i++] = 145*chips + 70*value(x,z,12.8) + 40*fine;
      bytes[i++] = 160*value(x,z,64) + 95*value(x,z,16);
      bytes[i++] = 128;
    }
  }
  // Pack both painted surfaces into the same mip chain as the traffic
  // paint. R holds asphalt grain. A holds the variation between grass blades.
  const sheet = art.materials;
  if (sheet) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = n;
    const c = tile.getContext('2d', { willReadFrequently: true });
    const w = sheet.naturalWidth / 2, h = sheet.naturalHeight / 2;
    for (const side of [0,1]) {
      c.drawImage(sheet, w*side+6, h+6, w-12, h-12, 0,0,n,n);
      const pixels = c.getImageData(0,0,n,n).data;
      let mean = 0;
      for (let i=1; i<pixels.length; i+=4) mean += pixels[i];
      mean /= n*n;
      for (let i=0; i<pixels.length; i+=4) {
        const value = pixels[i+1] - mean;
        const shade = side ? 128 + value*1.55 : 88 + bytes[i]*0.29 + value*1.96;
        bytes[i+side*3] = Math.max(0,Math.min(255,shade));
      }
    }
  }
  const map = new DataTexture(bytes, n, n);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.wrapT = map.wrapS = RepeatWrapping;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Stamp the whole neighborhood onto a single texture when the lots change.
// R is local occlusion, G is diffused light, B is a tighter source for the
// reflection seen at grazing angles. The lamp color fades continuously.
function stamp(ctx, x, z, rx, rz, intensity) {
  ctx.save();
  ctx.translate(x, z);
  ctx.scale(rx, rz);
  ctx.globalAlpha = intensity;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function brush(ctx, color) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(0.4, color + 'a4');
  g.addColorStop(0.72, color + '32');
  g.addColorStop(1, color + '00');
  ctx.fillStyle = g;
}

function paint(ctx, town, terrain, buildings, { darkSky }) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, GRID_SIZE, GRID_SIZE);
  ctx.globalCompositeOperation = 'lighter';
  brush(ctx, '#ff0000');
  for (const trees of [terrain.trees, buildings.trees]) {
    for (const {x,z,radius} of trees) {
      const r = Math.max(0.09, radius * 1.65);
      stamp(ctx, x,z, r,r, 0.77);
    }
  }
  for (const {x,z} of terrain.posts) stamp(ctx,x,z,0.103,0.103,0.86);
  const windows = [];
  for (const {u,v,isSolid,bounds} of buildings.lotMeta.values()) {
    if (!isSolid || !bounds) continue;
    const {min,max} = bounds;
    const x = (min.x+max.x)*0.5, z = (min.z+max.z)*0.5;
    const rx = Math.min(0.49, 0.5*(max.x-min.x)), rz = Math.min(0.49,0.5*(max.z-min.z));
    stamp(ctx, x,z, rx+0.4,rz+0.4,0.9);
    for (const s of [-1,1]) {
      stamp(ctx, x+rx*s,z, 0.13,rz+0.13,0.54);
      stamp(ctx, x,z+rz*s, rx+0.13,0.13,0.54);
    }
    const lot = town.get(u,v)?.lot;
    if (!lot || lot.condition === 'boarded' || lot.condition === 'shuttered' || !lot.level) continue;
    const strength = lot.role === 'commercial' ? 0.92 : lot.role === 'residential' ? 0.32 : 0.55;
    for (const [i,j] of [[0,1],[1,0],[-1,0],[0,-1]]) {
      if (town.get(u+i,v+j)?.kind !== 'road') continue;
      windows.push([u+0.5+0.403*i,v+0.5+0.403*j,i,strength]);
    }
  }
  const lamps = terrain.posts.filter(p => p.x > 1 && p.x < GRID_SIZE - 1);
  brush(ctx, '#00ff00');
  for (const {x,z} of lamps) stamp(ctx,x,z,0.68,0.68,darkSky ? 0.48 : 0.86);
  for (const [x,z,i,a] of windows) stamp(ctx,x,z,i ? 0.48 : 0.58,i ? 0.58 : 0.48,a);
  brush(ctx, '#0000ff');
  for (const {x,z} of lamps) stamp(ctx,x,z,0.145,0.145,darkSky ? 0.32 : 0.88);
  for (const [x,z,i,a] of windows) stamp(ctx,x,z,i ? 0.17 : 0.45,i ? 0.45 : 0.17,a);
  ctx.globalCompositeOperation = 'source-over';
  return lamps;
}

const lightShader = `
  vec2 mapUV = vBlock.xz / ${GRID_SIZE}.0;
  vec3 atlas = texture2D(uNeighborhood, mapUV).rgb;
  // Retain light at the foot of a lamp while darkening the contact itself.
  float ground = 1.0-smoothstep(0.05,0.22,abs(vBlock.y));
  outgoingLight *= 1.0 - atlas.r * 0.69 * ground;
  vec3 stone = vec3(0.5);
  vec3 warm = vec3(1.0,0.353,0.075);
  if (vBlock.w > 0.5) {
    stone = texture2D(uAggregate, vBlock.xz).rgb;
    float ripple = stone.r - 0.5;
    float patchiness = stone.b - 0.5;
    float variation = 1.0 + 0.88*ripple + 0.37*(stone.g-0.5) + patchiness*0.36;
    if (vBlock.w < 1.5) {
      // Scuffed road paint. Loose aggregate shows through a few of the chips.
      if (diffuseColor.r > 0.52) {
        float worn = smoothstep(0.60,0.76,stone.g + ripple*0.20);
        outgoingLight *= 1.0 - worn*0.87;
      }
      outgoingLight *= variation;
      vec3 ray = normalize(vBlock.xyz-cameraPosition);
      float grazing = 1.0+min(ray.y,0.0);
      vec2 reflected = ray.xz * (0.345/max(0.14,-ray.y));
      // A broken reflection of lit windows and lamps in polished asphalt.
      vec2 scatter = (stone.rg-0.5)*0.21;
      // A shallow layer of water stretches each small source toward the
      // eye. Sample along its reflected ray to preserve the broken streak.
      vec2 slope = reflected * 0.34;
      vec2 lampUV = mapUV+(reflected+scatter)/${GRID_SIZE}.0;
      float glint = texture2D(uNeighborhood, lampUV).b;
      glint += texture2D(uNeighborhood, lampUV + slope/${GRID_SIZE}.0).b * 0.62;
      glint += texture2D(uNeighborhood, lampUV - slope/${GRID_SIZE}.0).b * 0.82;
      glint += texture2D(uNeighborhood, lampUV + slope*2./${GRID_SIZE}.0).b * 0.36;
      glint *= smoothstep(0.0,0.15,-ray.y);
      float sheen = max(0.03,0.34+patchiness*1.6+ripple*0.32) * grazing*grazing;
      outgoingLight *= mix(vec3(1.),vec3(0.65,0.69,0.94),uEvening);
      outgoingLight += sheen*(vec3(0.086,0.117,0.206)+warm*glint*uEvening*3.9);
    } else {
      vec2 tile = abs(fract(vBlock.xz*7.0+0.004*ripple)-0.5);
      float line = max(tile.x,tile.y);
      float seam = (1.0-smoothstep(0.04,0.18,fwidth(line))) * smoothstep(0.48,0.50,line);
      outgoingLight *= (0.28+0.72*variation)*(1.0-seam*0.52);
    }
  }
  if (vBlock.w < 0.5 && diffuseColor.g > diffuseColor.r && diffuseColor.g > diffuseColor.b) {
    float moss = texture2D(uAggregate,vBlock.xz*0.72).a;
    outgoingLight *= 0.56 + 0.83*moss;
  }
  outgoingLight += warm*uEvening*atlas.g*ground*(diffuseColor.rgb*0.92+0.128)*(0.7+0.6*stone.r);
`;

function roadShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = 'attribute float streetLayer; varying vec4 vBlock;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nvBlock = vec4(position, streetLayer);');
  shader.fragmentShader = 'varying vec4 vBlock; uniform sampler2D uNeighborhood, uAggregate; uniform float uEvening;\n' +
    shader.fragmentShader.replace('#include <opaque_fragment>', lightShader+'\n#include <opaque_fragment>');
}

// Depth-tested soft halos. Only one additive batch for all the lanterns.
function lanternGlass(evening) {
  const material = new ShaderMaterial({
    uniforms: { evening },
    vertexShader: `
      varying vec2 g;
      void main() {
        g=uv;
        vec4 center = modelViewMatrix*vec4(position,1.0);
        center.xy += g*0.189;
        center.z += 0.043;
        gl_Position = projectionMatrix*center;
      }`,
    fragmentShader: `
      varying vec2 g;
      uniform float evening;
      void main() {
        float r = length(g);
        float glow = 0.94*pow(max(0.,1.-r),3.5);
        gl_FragColor = vec4(1.0,0.52,0.18,evening*glow);
      }`,
    depthWrite: false, transparent: true, blending: AdditiveBlending,
  });
  return new Mesh(new BufferGeometry(),material);
}

export class StreetLighting {
  constructor(terrain) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 768;
    this.ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    this.ctx.scale(canvas.width / GRID_SIZE, canvas.height / GRID_SIZE);
    const field = new CanvasTexture(canvas);
    field.flipY = false;
    field.generateMipmaps = false;
    field.minFilter = LinearFilter;
    this.uniforms = {
      uNeighborhood: { value: field },
      uAggregate: { value: roadGrain() },
      uEvening: { value: 0 },
    };
    const material = terrain.groundMat;
    material.onBeforeCompile = shader => roadShader(shader, this.uniforms);
    material.customProgramCacheKey = () => 'cedar-road';
    this.halos = lanternGlass(this.uniforms.uEvening);
    this.halos.frustumCulled = false;
  }

  rebuild(town, terrain, buildings, env) {
    const lamps = paint(this.ctx, town, terrain, buildings, env);
    this.uniforms.uNeighborhood.value.needsUpdate = true;
    if (buildings.lotPadMesh) {
      const mesh = buildings.lotPadMesh;
      mesh.material = terrain.groundMat;
      const p = mesh.geometry.attributes.position;
      const uv = new Float32Array(p.count*2);
      for (let i=0; i<p.count; i++) {
        uv[i*2]=p.getX(i);
        uv[i*2+1]=p.getZ(i);
      }
      mesh.geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
      mesh.geometry.setAttribute('streetLayer',new Float32BufferAttribute(new Float32Array(p.count).fill(2),1));
    }
    const pos = [], uv = [];
    for (const {x,z} of lamps) {
      for (const [dx,dy] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
        pos.push(x,0.515,z);
        uv.push(dx,dy);
      }
    }
    this.halos.geometry.dispose();
    const geo = this.halos.geometry = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
    terrain.townGroup.add(this.halos);
  }

  update(dusk) {
    const amount = Math.min(1,Math.max(0,(dusk - 0.09)/0.49));
    this.halos.visible = amount > 0;
    this.uniforms.uEvening.value = amount;
  }
}
