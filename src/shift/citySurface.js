import {
  CanvasTexture, Mesh, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace,
} from 'three';

// One intersection of the 60 m street grid. Painting the asphalt and flush
// markings together avoids z-fighting and keeps the whole road to one draw.
function tile(metres, size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const scale = size / metres;
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  paint(ctx);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function grain(ctx, random, intensity) {
  const n = ctx.canvas.width;
  const pixels = ctx.getImageData(0, 0, n, n);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const value = (random() - .5) * intensity;
    data[i] += value;
    data[i+1] += value;
    data[i+2] += value;
  }
  ctx.putImageData(pixels, 0, 0);
}

function asphalt(ctx, random) {
  ctx.fillStyle = '#505c69';
  ctx.fillRect(-30,-30,60,60);
  const chalk = '#e5e1c9';
  for (let j=0; j<4; j++) {
    ctx.rotate(Math.PI/2);
    // Tire paths, gutter and recessed drainage grates.
    for (const i of [-1,1]) {
      for (const x of [.88,2.46,4.06,5.64]) {
        const path = ctx.createLinearGradient(x*i-.58,0,x*i+.58,0);
        path.addColorStop(0,'#1c334800');
        path.addColorStop(.5,'#1c33482b');
        path.addColorStop(1,'#1c334800');
        ctx.fillStyle = path;
        ctx.fillRect(x*i-.58,7,1.16,23);
      }
    }
    ctx.fillStyle = '#35404b';
    ctx.fillRect(6.51,7,.68,23);
    ctx.fillRect(-7.19,7,.68,23);
    ctx.fillStyle = '#1d2a38';
    ctx.fillRect(6.63,11,.42,.9);
    ctx.fillStyle = '#687076';
    for (let k=0;k<6;k++) ctx.fillRect(6.63,11.03+k*.15,.42,.054);
    ctx.fillStyle = chalk;
    for (let i=-7; i<=7; i++) ctx.fillRect(i*.82-.24,7.35,.48,1.9);
    ctx.fillRect(.24,9.85,5.93,.26);
    ctx.fillRect(6.28,9.64,.115,20.36);
    ctx.fillRect(-6.4,9.64,.115,20.36);
    for (let y=12;y<=27;y+=5) {
      ctx.fillRect(3.16,y,.11,2.5);
      ctx.fillRect(-3.27,y,.11,2.5);
    }
    ctx.fillStyle = '#ffc465';
    ctx.fillRect(.11,9.8,.14,20.2);
    ctx.fillRect(-.25,9.8,.14,20.2);
    // Reflectors and stop-line studs.
    for (let y=13;y<30;y+=4) {
      ctx.fillStyle = '#fffcbe';
      ctx.fillRect(-.08,y,.16,.14);
    }
    ctx.fillStyle = '#3b4551';
    ctx.beginPath();ctx.arc(-1.57,17.3,.37,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle = '#697681';
    ctx.lineWidth=.047;
    ctx.stroke();
    ctx.fillStyle = '#242c34';
    for(let i=-2;i<=2;i++)ctx.fillRect(-1.75,17.3+i*.097,.36,.038);
  }
  for(let i=0;i<7500;i++) {
    ctx.fillStyle = i%2 ? '#132b4216' : '#b8cbdf0d';
    ctx.fillRect(random()*60-30,random()*60-30,random()*.2,random()*.23);
  }
  grain(ctx,random,16);
}

function pavement(ctx, random) {
  ctx.fillStyle = '#a29a8e';
  ctx.fillRect(-23,-23,46,46);
  const tones = ['#d5ccc0','#d7ccbb','#dacfc2','#d9cbb8','#d4cabd'];
  for (let i=-11; i<11; i++) {
    for (let j=-11;j<11;j++) {
      ctx.fillStyle=tones[Math.floor(random()*tones.length)];
      ctx.fillRect(2*i+.022,2*j+.022,1.956,1.956);
    }
  }
  for(let i=0;i<4;i++) {
    ctx.rotate(Math.PI/2);
    ctx.fillStyle='#938677';
    ctx.fillRect(-22,21.49,44,.5);
    for(let j=-11;j<11;j++) {
      ctx.fillStyle='#f8f1db';
      ctx.fillRect(j*2+.035,21.55,1.93,.4);
    }
    // Ochre tactile paving at the corner ramps.
    for (const sign of [-1,1]) {
      ctx.fillStyle='#f2b856';
      ctx.fillRect(sign*21-1,20.9,2,.95);
      ctx.fillStyle='#b48042';
      for(let j=0;j<10;j++)for(let k=0;k<4;k++)
        ctx.fillRect(sign*21-.9+j*.2,21+k*.22,.085,.09);
    }
  }
  grain(ctx,random,13);
}

export function streets(root,random) {
  const road = tile(60,1024,ctx=>asphalt(ctx,random));
  road.repeat.set(256/60,256/60);
  road.offset.set(.5-128/60,.5-128/60);
  const floor = new Mesh(new PlaneGeometry(256,256), new MeshLambertMaterial({map:road}));
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
  root.add(floor);
  const walk = tile(44,512,ctx=>pavement(ctx,random));
  const block = new Mesh(new PlaneGeometry(44,44),new MeshLambertMaterial({map:walk}));
  block.rotation.x = -Math.PI/2;
  block.receiveShadow=true;
  for(let z=-90;z<=90;z+=60)for(let x=-90;x<=90;x+=60) {
    const copy=block.clone();
    copy.position.set(x,.16,z);
    root.add(copy);
  }
}

// Shared across lamps and trees. Multiple point lights would overwhelm
// low-power devices, while these falloffs cost two triangles per footprint.
export function falloff() {
  return tile(2,128,ctx=>{
    const grad=ctx.createRadialGradient(0,0,.12,0,0,1);
    grad.addColorStop(0,'rgba(255,255,255,1)');
    grad.addColorStop(.44,'rgba(255,255,255,.54)');
    grad.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=grad;
    ctx.fillRect(-1,-1,2,2);
  });
}
