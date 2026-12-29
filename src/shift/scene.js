import * as T from 'three';
import { models, readModel } from '../render/models.js';
import { cityModels,createCity } from './city.js';
import { createRng } from '../sim/rng.js';

const cars=['sedan','pickup','service','hauler','glider','cooperative','arcvan','freight'];
export const shiftModels=[...new Set([...cityModels,...cars])];
const TAU=Math.PI*2;
const PI=Math.PI;
const V=T.Vector3;
const clamp=T.MathUtils.clamp;
const flat=(color,opts={})=>new T.MeshBasicMaterial({color,...opts});
const plane=(size,material)=>new T.Mesh(new T.PlaneGeometry(size,size),material);

export async function loadShiftModels() {
  await Promise.all(shiftModels.map(async name=>{
    try {
      const packed=window.shiftModels?.[name];
      const bytes=packed?Uint8Array.from(atob(packed),c=>c.charCodeAt(0)).buffer
        :await (await fetch(new URL('../assets/models/'+name+'.glb',document.baseURI))).arrayBuffer();
      models[name]=await readModel(bytes,name);
    }catch(e){console.warn('Model unavailable',name,e.message)}
  }));
  delete window.shiftModels;
}

function paintTexture(paint){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  paint(canvas.getContext('2d'));
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}

function skyDome(scene){
  const shader=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{dusk:{value:0},clock:{value:0}},
    vertexShader:`varying vec3 vDir;
      void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 vDir; uniform float dusk; uniform float clock;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(vDir);
        float h=max(0.,d.y);
        float night=smoothstep(.59,1.,dusk);
        vec3 low=mix(vec3(.98,.74,.49),vec3(.97,.34,.14),dusk);
        low=mix(low,vec3(.043,.080,.20),night);
        vec3 high=mix(vec3(.062,.39,.75),vec3(.03,.12,.42),dusk);
        high=mix(high,vec3(.002,.006,.039),night);
        vec3 col=mix(low,high,pow(min(h*1.7,1.),.67));
        vec2 p=d.xz/(h+.08)*1.5+vec2(clock*.009,0.);
        float clouds=smoothstep(.76,1.24,noise(p)+noise(2.7*p)*.42+noise(6.2*p)*.22);
        col=mix(col,mix(vec3(1.,.87,.69),vec3(1.,.55,.35),dusk),clouds*.65*(1.-night)*smoothstep(.0,.17,h));
        float sun=max(0.,dot(d,normalize(vec3(-.92,.32-.235*dusk,.37))));
        col+=vec3(1.,.56,.18)*(pow(sun,15.)*.31+pow(sun,150.)*.6+smoothstep(.9987,.9989,sun)*2.)*(1.-night);
        col+=vec3(.87,.95,1.)*step(.998,hash(floor(p*48.)))*night*smoothstep(.1,.4,h);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  });
  const m=new T.Mesh(new T.SphereGeometry(750,40,24),shader);
  m.renderOrder=-1;scene.add(m);return m;
}

function car(name,material,shadow){
  const group=new T.Group();
  const geom=models[name];
  if(geom){
    geom.computeBoundingBox();
    const model=new T.Mesh(geom,material);
    const len=name==='arcvan'?5.85:name==='hauler'?5.5:name==='freight'||name==='cooperative'?5.1:4.4;
    model.scale.setScalar(len/(geom.boundingBox.max.z-geom.boundingBox.min.z));
    model.receiveShadow=true;group.add(model);
  }else{
    const model=new T.Mesh(new T.BoxGeometry(2,2,4),new T.MeshLambertMaterial({color:0x128573}));
    model.position.y=1;group.add(model);
  }
  const shade=plane(1,shadow);shade.rotation.x=-PI/2;shade.position.y=.02;shade.scale.set(4.5,7,1);
  group.add(shade);return group;
}

function guideMarks(){
  const material=flat(0x85ffff,{transparent:true,depthWrite:false,map:paintTexture(c=>{
    c.beginPath();c.moveTo(12,108);c.lineTo(64,25);c.lineTo(116,108);c.lineTo(64,75);
    c.closePath();c.lineWidth=11;c.lineJoin='round';c.strokeStyle='#14313b';c.stroke();c.fillStyle='#ffffff';c.fill();
  })});
  const batch=new T.InstancedMesh(new T.PlaneGeometry(3.1,3.1).rotateX(-PI/2),material,130);
  batch.frustumCulled=false;batch.renderOrder=2;const temp=new T.Object3D();
  function update(points,time) {
    let n=0,offset=2+(time*4)%6;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(!len)continue;
      temp.rotation.y=Math.atan2(-dx,-dz);
      for(;offset<len;offset+=6){
        temp.position.set(a.x+dx*offset/len,.086,a.z+dz*offset/len);
        temp.updateMatrix();batch.setMatrixAt(n++,temp.matrix);
      }
      offset-=len;
    }
    batch.count=n;batch.instanceMatrix.needsUpdate=true;
  }
  return {batch,update};
}

function makeGate(){
  const group=new T.Group();
  const ring=new T.Mesh(new T.RingGeometry(5.1,5.57,64),flat(0xe4ff45,{side:T.DoubleSide}));
  ring.rotation.x=-PI/2;ring.position.y=.15;group.add(ring);
  const wall=new T.Mesh(new T.CylinderGeometry(5.34,5.34,4.5,64,1,true),new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(.86,1.,.23,.44*(1.-v.y));}',
  }));
  wall.position.y=2.3;group.add(wall);
  const emblem=new T.Sprite(new T.SpriteMaterial({depthTest:false,depthWrite:false,map:paintTexture(c=>{
    c.fillStyle='#0c222b';c.beginPath();c.arc(64,55,50,0,TAU);c.fill();
    c.fillStyle='#dcff45';c.beginPath();c.arc(64,55,45,0,TAU);c.fill();
    c.beginPath();c.moveTo(47,93);c.lineTo(64,122);c.lineTo(81,93);c.fill();
    c.strokeStyle='#0c222b';c.lineWidth=6;c.lineJoin='round';
    c.stroke(new Path2D('M38 41L64 28L90 41V69L64 83L38 69ZM38 41L64 55L90 41M64 55V83M51 35L77 48'));
  })}));
  emblem.renderOrder=10;emblem.scale.setScalar(5.7);group.add(emblem);
  return {group,emblem,ring};
}

class Sparks {
  constructor(scene) {
    this.items=[];this.mesh=new T.InstancedMesh(new T.BoxGeometry(.16,.42,.12),flat(0xffffff),360);
    this.mesh.frustumCulled=false;this.temp=new T.Object3D();this.mesh.count=0;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(this.mesh);
  }
  burst(x,z,colors,festival=false){
    const amount=festival?100:34;
    for(let i=0;i<amount;i++){
      const angle=i*2.4,r=(festival?12:6)*Math.random();
      this.items.push({x,y:festival?12:1,z,vx:Math.sin(angle)*r,vz:Math.cos(angle)*r,
        vy:(festival?15:10)*Math.random(),color:new T.Color(colors[i%colors.length]),life:festival?2:1});
    }
  }
  tick(dt){
    if(!this.items.length){this.mesh.count=0;return}
    const o=this.temp,m=this.mesh;
    this.items=this.items.filter(p=>(p.life-=dt)>0&&p.y>=0).slice(-360);
    this.items.forEach((p,i)=>{
      p.vy-=16*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
      o.position.set(p.x,p.y,p.z);o.rotation.set(p.life*8,i,p.life*4);
      o.scale.setScalar(Math.min(1,p.life*3));o.updateMatrix();m.setMatrixAt(i,o.matrix);m.setColorAt(i,p.color);
    });
    m.count=this.items.length;m.instanceMatrix.needsUpdate=true;
    if(m.instanceColor)m.instanceColor.needsUpdate=true;
  }
}

export class ShiftScene {
  constructor(canvas) {
    this.gl=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.gl.shadowMap.enabled=true;
    this.gl.shadowMap.autoUpdate=false;
    this.gl.shadowMap.type=T.PCFShadowMap;
    const scene=this.scene=new T.Scene();
    this.clock=0;
    scene.background=new T.Color(0xbedbec);
    scene.fog=new T.FogExp2(0xfee4c7,.0055);
    this.camera=new T.PerspectiveCamera(50,1,.16,1000);
    this.sky=skyDome(scene);
    this.sun=new T.DirectionalLight(0xffe3ba,2.15);this.sun.position.set(-70,100,36);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);
    Object.assign(this.sun.shadow.camera,{near:.1,far:355,top:179,bottom:-179,right:190,left:-190});
    this.sun.shadow.normalBias=.13;this.sun.shadow.bias=-.00024;
    this.hemi=new T.HemisphereLight(0xd3eeff,0xffc899,1.6);
    scene.add(this.sun,this.hemi);
    this.city=createCity(scene);
    this.sparks=new Sparks(scene);
    this.guide=guideMarks();this.gate=makeGate();
    scene.add(this.guide.batch,this.gate.group);
    const shadow=flat(0x162636,{map:paintTexture(c=>{
      const g=c.createRadialGradient(64,64,12,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(1,'#fff0');c.fillStyle=g;c.fillRect(0,0,128,128);
    }),transparent:true,opacity:.83,depthWrite:false});
    this.pool=[];
    const body=new T.MeshPhongMaterial({vertexColors:true,specular:0x212a32,shininess:24});
    const rivalBody=body.clone();
    rivalBody.emissive.set(0x921539);
    this.buildCar=(name,rival=false)=>car(name,rival?rivalBody:body,shadow);
    this.reset('freight');
    this.lamp=new T.PointLight(0xc7fbff,0,16,1.3);scene.add(this.lamp);
    this.ring=new T.Mesh(new T.RingGeometry(3.06,3.24,48),flat(0x83fbff));
    this.ring.rotation.x=-PI/2;scene.add(this.ring);
    const glow=paintTexture(c=>{
      const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(.4,'#ffffffbb');g.addColorStop(1,'#fff0');
      c.fillStyle=g;c.fillRect(0,0,128,128);
    });
    this.jet=[-1,1].map(()=>{
      const m=new T.Sprite(new T.SpriteMaterial({map:glow,blending:T.AdditiveBlending,color:0x69ffff,transparent:true,depthWrite:false}));
      m.scale.set(2,3,1);scene.add(m);return m;
    });
    this.cells=new T.InstancedMesh(new T.OctahedronGeometry(.84),flat(0xffb234),50);
    this.cells.frustumCulled=false;this.cells.count=0;scene.add(this.cells);
    this.temp=new T.Object3D();this.follow=new V();this.aim=new V();this.impact=0;
    this.rain=this.rainfield();this.resize();
  }
  rainfield(){
    const pos=[],rng=createRng(8);
    for(let i=0;i<660;i++){
      const x=rng()*110-55,y=rng()*54,z=rng()*110-55;
      pos.push(x,y,z,x+.08,y-1.1,z+.06);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    const m=new T.LineSegments(g,new T.LineBasicMaterial({transparent:true,opacity:.39,color:0xa5ddf5}));
    this.scene.add(m);return m;
  }
  reset(name) {
    if(this.player)this.scene.remove(this.player);
    this.player=this.buildCar(name);this.scene.add(this.player);
    this.snap=true;this.lastEra=-1;
    this.sparks.items=[];
  }
  resize(){
    const w=innerWidth,h=innerHeight;
    this.gl.setPixelRatio(Math.min(devicePixelRatio||1,1.6,Math.sqrt(2350000/(w*h))));
    this.gl.setSize(w,h,false);
    this.camera.aspect=w/h;
    this.camera.updateProjectionMatrix();this.snap=true;
  }
  vehicle(slot,name,v,color=null,offset=0) {
    let entry=this.pool[slot];
    if(!entry||entry.name!==name){
      if(entry)this.scene.remove(entry.obj);
      const obj=this.buildCar(name,color===0xff4784);
      if(color){
        const ring=new T.Mesh(new T.RingGeometry(2.9,3.21,28),flat(color));
        ring.rotation.x=-PI/2;ring.position.y=.12;obj.add(ring);
      }
      entry=this.pool[slot]={name,obj};this.scene.add(obj);
    }
    entry.obj.visible=true;
    entry.obj.position.set(v.x-offset*Math.cos(v.yaw),.09,v.z+offset*Math.sin(v.yaw));
    entry.obj.rotation.y=v.yaw;
  }
  draw(dt,run,nav,phase) {
    const c=this.camera;
    const live=phase==='drive'||phase==='pause';
    const splash=phase==='title';
    const v=live?run.van:{x:2.45,z:84,yaw:PI,roll:0,speed:0};
    const era=splash?0:(run.index/6);
    const weather=splash?'dusk':run.chapter.weather;
    let dusk={clear:.08,dusk:.59,rain:.44,night:1}[weather];
    const blackout=!splash&&run.chapter.mode==='blackout'&&run.lit.length<run.chapter.goal;
    if(phase!=='pause')this.clock+=dt;
    const t=this.clock;
    this.sky.material.uniforms.dusk.value=dusk;this.sky.material.uniforms.clock.value=t;
    if(era!==this.lastEra||blackout!==this.blackout||weather!==this.lastWeather){
      this.lastWeather=weather;this.lastEra=era;this.blackout=blackout;
      this.sun.color.set(0xffedcc).lerp(new T.Color(0xffae6c),Math.min(1,dusk*1.6));
      this.sun.intensity=2.15-dusk*.43;
      if(dusk>.85){this.sun.color.set(0x8fb9ff);this.sun.intensity=blackout?.55:1.05}
      this.hemi.intensity=dusk>.85?1.25:1.72;
      this.hemi.color.set(dusk>.85?0x99c5ff:0xd9efff);
      this.hemi.groundColor.set(dusk>.85?0xb786bd:0xffc49d);
      this.scene.fog.color.set(dusk>.85?0x203964:weather==='rain'?0x92afbd:dusk>.4?0xffcb98:0xffe7c7);
      this.scene.fog.density=weather==='rain'?.009:.0048;
      this.gl.shadowMap.needsUpdate=true;
    }
    if(live && run.chase){
      // The camera pivots around the rear axle. Keep the sight line inside the
      // junction as the vehicle rounds a corner or doubles back.
      const delta=v.yaw-(this.heading??v.yaw);
      const short=Math.atan2(Math.sin(delta),Math.cos(delta));
      this.heading=(this.snap||this.heading==null)?v.yaw:this.heading+short*(1-Math.exp(-dt*10));
      const dx=Math.sin(this.heading),dz=Math.cos(this.heading);
      const phone=c.aspect<.85, length=phone?11.85:10.8;
      this.impact=Math.max(0,this.impact-dt*2.8);
      const bob=(v.speed>6?.036*Math.sin(t*15):0)+this.impact*.42*Math.sin(t*80);
      c.position.set(v.x-dx*length,(phone?7.15:5.4)+bob,v.z-dz*length);
      c.lookAt(v.x+dx*11,phone?-2.55:-1.05,v.z+dz*11);
      const angle=(phone?68:60)+(run.boosting?10:0);
      c.fov+=(angle-c.fov)*(this.snap?1:1-Math.exp(-dt*6));
    }else if(live){
      const h=c.aspect<.85?52:41;
      const zoom=run.boosting?7:0;
      const vx=Math.sin(v.yaw)*v.speed*.46,vz=Math.cos(v.yaw)*v.speed*.46;
      this.aim.set(v.x+vx,0,v.z+vz);
      this.follow.lerp(this.aim,this.snap?1:1-Math.exp(-dt*7));
      this.impact=Math.max(0,this.impact-dt*2.8);
      c.position.set(this.follow.x+this.impact*Math.sin(t*137),h,this.follow.z+h*.55);
      c.lookAt(this.follow);
      c.fov+=(51+zoom-c.fov)*(this.snap?1:1-Math.exp(-dt*6));
    }else{
      const narrow=c.aspect<.87;
      const d=narrow?1.22:1.28;
      const a=.97+.15*Math.sin(t*.19);
      c.position.set(v.x+7.65*Math.sin(a)*d,2.05+.15*Math.cos(.26*t),v.z-7.65*Math.cos(a)*d);
      const offset=narrow?0:Math.min(.54*c.aspect,1.18)*2.55;
      c.lookAt(v.x+offset*Math.cos(a),narrow?3.35:1.68,v.z+offset*Math.sin(a));
      // Keep the camera on the asphalt. Fit the van by changing the lens
      // instead of backing through the storefronts on narrow phones.
      c.fov=narrow?T.MathUtils.radToDeg(2*Math.atan(.365/Math.max(.38,c.aspect))):42;
    }
    c.updateProjectionMatrix();this.snap=false;
    this.sky.position.copy(c.position);
    this.city.update(t,era,dusk,v,c,blackout);
    this.player.position.set(v.x,.08,v.z);
    this.player.rotation.set(0,v.yaw,v.roll,'YXZ');
    this.ring.visible=live&&!run.chase;this.ring.position.set(v.x,.13,v.z);
    this.lamp.intensity=live?(dusk>.75?58:6):0;
    this.lamp.position.set(v.x+4*Math.sin(v.yaw),2.6,v.z+4*Math.cos(v.yaw));
    this.jet.forEach((m,i)=>{
      m.visible=live&&run.boosting;
      const a=v.yaw;
      m.position.set(v.x-2.9*Math.sin(a)+(i?1:-1)*.72*Math.cos(a),.6,v.z-2.9*Math.cos(a)-(i?1:-1)*.72*Math.sin(a));
    });
    let n=0;
    if(live){
      // Traffic yields into the curb lane on a boosted pass. Race the pink
      // van side by side, even when both drivers took the same street.
      for(const m of run.traffic){
        const near=run.boosting && m.dir===v.dir;
        const gap=near?Math.hypot(m.x-v.x,m.z-v.z):100;
        const yieldLane=2.68*(1-T.MathUtils.smoothstep(gap,6,20));
        this.vehicle(n++,m.model===4&&era<.25?'sedan':cars[m.model],m,null,yieldLane);
      }
      for(const f of run.fleet)if(f.van)this.vehicle(n++,'arcvan',f.van,0x50ffdf,2.68);
      if(run.rival&&!run.rival.finished)this.vehicle(n++,'glider',run.rival,0xff4784,2.68);
    }
    for(let i=n;i<this.pool.length;i++)this.pool[i].obj.visible=false;
    this.guide.batch.visible=this.gate.group.visible=this.cells.visible=live;
    if(live){
      this.guide.update(nav.list,t);
      this.gate.group.position.set(run.target.x,0,run.target.z);
      this.gate.emblem.position.y=6+.65*Math.sin(t*4);
      this.gate.ring.scale.setScalar(1+.03*Math.sin(t*5));
      let j=0;
      for(const m of run.cells)if(!m.wait){
        this.temp.position.set(m.x,1.35+.16*Math.sin(t*4),m.z);
        this.temp.rotation.set(0,t*3,0);
        this.temp.updateMatrix();this.cells.setMatrixAt(j++,this.temp.matrix);
      }
      this.cells.count=j;this.cells.instanceMatrix.needsUpdate=true;
    }
    this.rain.visible=live&&weather==='rain';
    if(this.rain.visible)this.rain.position.set(v.x,-(t*24)%18,v.z);
    this.sparks.tick(dt);
    this.gl.render(this.scene,c);
  }
}
