// Render the actual game rigs at a fixed frame rate, independent of GPU speed.
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const dir = 'shots/blender/';
const ids = ['dale','rosa','tessa','jaylen','mei','priya'];
const models = ids.map(id => ({ id, data: readFileSync('public/assets/models/'+id+'.glb').toString('base64') }));

async function cast(models) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(1440, 576);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-.28,.28,.112,-.112,.05,4);
  const lights = [
    [0xffefd1, 2.16, -3,5,3], [0xffd5a5, 2.6, 1,3,-4], [0xcaeaff, 1.08, 4,1,2],
  ];
  for (const [color,power,x,y,z] of lights) {
    const lamp = new THREE.DirectionalLight(color, power);
    lamp.position.set(x,y,z);
    scene.add(lamp);
  }
  scene.add(new THREE.HemisphereLight(0xfff6ea,0xe4b897,1.5));
  const surface = document.createElement('canvas');
  surface.width = 1440;
  surface.height = 576;
  const ctx = surface.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 576);
  grad.addColorStop(0, '#85b3af');
  grad.addColorStop(.49, '#e0e8d4');
  grad.addColorStop(.77, '#f8ecd4');
  grad.addColorStop(1, '#e3ccb0');
  const actors = await Promise.all(models.map(async ({id,data}) => {
    const buf = Uint8Array.from(atob(data), c=>c.charCodeAt(0));
    const rig = newPerson(await readModel(buf.buffer,id),id);
    rig.body.frustumCulled = false;
    scene.add(rig.root);
    return rig;
  }));
  const p = new THREE.Vector3();
  function shadow(pos, w, h, opacity) {
    p.copy(pos).setY(0).project(camera);
    ctx.save();
    ctx.translate((p.x+1)*720, (1-p.y)*288);
    ctx.scale(w,h);
    const g = ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba(65,46,34,'+opacity+')');
    g.addColorStop(1,'rgba(65,46,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  window.frame = (t, still = false) => {
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,1440,576);
    const angle = .89 * Math.sin((t-1.65) * .74);
    camera.position.set(Math.sin(angle), .22, Math.cos(angle));
    camera.lookAt(0,.086,0);
    camera.updateMatrixWorld();
    actors.forEach(({root,body,pose},i) => {
      const speed = [.14,.137,.115,.158,.119,.144][i];
      const distance = (t-2.5) * speed;
      // Separate tracking shots, laid out at the same physical scale.
      const x = (i - 2.5) * .092;
      root.position.set(x * Math.cos(angle), 0, -x * Math.sin(angle));
      pose(distance + .043 * i, 1, t + .8);
      root.updateMatrixWorld(true);
      shadow(root.position,111,19,.28);
      for (const side of ['L','R']) {
        const foot = body.skeleton.getBoneByName('Ankle'+side).getWorldPosition(new THREE.Vector3());
        shadow(foot,42,9,Math.max(.06,.48 - (foot.y-.008) * 38));
      }
    });
    renderer.render(scene,camera);
    ctx.drawImage(renderer.domElement,0,0);
    return surface.toDataURL(still ? 'image/png' : 'image/jpeg',.95).split(',')[1];
  };
}
const output = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import * as THREE from 'three';
    import { readModel } from './src/render/models.js';
    import { newPerson } from './src/render/people.js';
    window.cast = ${cast};` },
  format:'iife', bundle:true, write:false, minify:true,
});
const browser = await chromium.launch({
  executablePath: [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p)),
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e));
  await page.addScriptTag({ content:output.outputFiles[0].text });
  await page.evaluate(data => window.cast(data), models);
  writeFileSync(dir+'Residents.png', Buffer.from(await page.evaluate(() => window.frame(1.16,true)), 'base64'));
  const video = spawn('ffmpeg', ['-loglevel','error','-y','-framerate','30','-f','image2pipe','-i','pipe:0',
    '-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart',dir+'Residents.mp4'],
    { stdio:['pipe','ignore','inherit'] });
  for (let i = 0; i < 180; i++) {
    const data = Buffer.from(await page.evaluate(t => window.frame(t), i / 30), 'base64');
    if (!video.stdin.write(data)) await once(video.stdin, 'drain');
  }
  video.stdin.end();
  const [code] = await once(video, 'close');
  if (code) throw Error('ffmpeg failed with code ' + code);
} finally {
  await browser.close();
}
