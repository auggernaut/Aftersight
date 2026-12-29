import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry,
  CylinderGeometry, DodecahedronGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, SphereGeometry,
} from 'three';
import { models, buildingNames } from '../render/models.js';
import { streets, falloff } from './citySurface.js';

export const cityModels = [...buildingNames];
const PI = Math.PI;
const TAU = 2 * PI;
const dark = 0x254253;
const ivory = 0xece4cb;
const tin = 0x728793;
const warm = 0xffdf9a;
const cyan = 0x7bffed;
const green = 0x2d856b;
const red = 0xd45238;
const windows = new Set([0x234968,0x436786,0x628caa,0x91b7c2,0xffed9d,0xffefbb,0xffce79,0xffe29a]);

function seedStream() {
  let seed = 3317;
  return () => ((seed=Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296);
}

// The same Blender meshes used downtown in the mayor campaign. Retain the
// artist's baked occlusion in both LODs and light just the windows at night.
function buildings(root,night) {
  const material = new MeshLambertMaterial({vertexColors:true});
  material.onBeforeCompile = shader=>{
    shader.uniforms.uNight = night;
    shader.vertexShader = 'attribute float windowGlass; varying float vGlass;\n' +
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGlass = windowGlass;');
    shader.fragmentShader = 'uniform float uNight; varying float vGlass;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0,0.50,0.17) * vGlass * uNight;');
  };
  const pairs = new Map();
  const all = [];
  function geometry(name) {
    if(pairs.has(name))return pairs.get(name);
    const g = models[name];
    const src = g.attributes.color;
    const color = new BufferAttribute(new Float32Array(3*src.count),3);
    const glass = new BufferAttribute(new Uint8Array(src.count),1);
    const c = new Color();
    for(let i=0; i<src.count; i++) {
      c.fromBufferAttribute(src,i);
      const light = src.getW(i);
      color.setXYZ(i,c.r*light,c.g*light,c.b*light);
      glass.setX(i,windows.has(c.getHex()) ? 1 : 0);
    }
    const lod=count=>{
      const detail=new BufferGeometry();
      detail.setIndex(g.index);
      detail.setAttribute('position',g.attributes.position);
      detail.setAttribute('normal',g.attributes.normal);
      detail.setAttribute('color',color);
      detail.setAttribute('windowGlass',glass);
      detail.setDrawRange(0,count);
      detail.boundingBox=g.boundingBox;
      detail.computeBoundingSphere();
      return detail;
    };
    const pair=[lod(g.index.count),lod(g.userData.overviewIndices)];
    pairs.set(name,pair);
    return pair;
  }
  function add(name,x,z,rotation,size) {
    if(!models[name])return false;
    const [near,far]=geometry(name);
    const mesh=new Mesh(far,material);
    mesh.name='Shift · '+name;
    mesh.scale.setScalar(size);
    mesh.position.set(x,.19,z);
    mesh.rotation.y=rotation;
    mesh.receiveShadow=mesh.castShadow=true;
    root.add(mesh);
    all.push({mesh,near,far});
    return true;
  }
  function update(player,camera) {
    const radius = camera.position.y < 24 ? 46 : 30;
    for(let i=0;i<all.length;i++) {
      const item=all[i];
      const x=item.mesh.position.x-player.x,z=item.mesh.position.z-player.z;
      item.mesh.geometry = x*x+z*z<radius*radius ? item.near : item.far;
    }
  }
  return {add,update};
}

// Group static pieces by shape. Every instance supplies its own paint and
// transform, so street furniture and forests need very few draw calls.
function builder(root) {
  const paint = new MeshLambertMaterial({flatShading:true});
  const lit = new MeshBasicMaterial();
  const fall=falloff();
  const shade = new MeshBasicMaterial({
    color:0x17242e,map:fall,transparent:true,depthWrite:false,opacity:.53,
  });
  const spill = new MeshBasicMaterial({
    map:fall,transparent:true,depthWrite:false,blending:AdditiveBlending,
  });
  const boxGeo = new BoxGeometry();
  const coneGeo = new ConeGeometry(.5,1,7);
  const cylGeo = new CylinderGeometry(.5,.5,1,8);
  const crownGeo=new IcosahedronGeometry(.5,0);
  const bushGeo=new DodecahedronGeometry(.5,0);
  const discGeo=new PlaneGeometry();
  const buckets = new Map();
  const temp = new Object3D();
  const white = 0xffffff;
  const rgb = new Color();
  function piece(group,key,geo,mat,casts) {
    if(!buckets.has(group))buckets.set(group,new Map());
    const entries=buckets.get(group);
    if(!entries.has(key))entries.set(key,{geo,mat,casts,items:[]});
    const {items}=entries.get(key);
    return (x,y,z,w,h,d,color=white,ry=0,rx=0,rz=0)=>{
      temp.position.set(x,y,z);
      temp.scale.set(w,h,d);
      temp.rotation.set(rx,ry,rz,'YXZ');
      temp.updateMatrix();
      items.push([temp.matrix.clone(),rgb.set(color).clone()]);
    };
  }
  function tools(group=root,casts=true) {
    return {
      box:piece(group,'box',boxGeo,paint,casts),
      panel:piece(group,'panel',boxGeo,paint,false),
      glow:piece(group,'glow',boxGeo,lit,false),
      post:piece(group,'post',cylGeo,paint,casts),
      cone:piece(group,'cone',coneGeo,paint,casts),
      crown:piece(group,'crown',crownGeo,paint,casts),
      bush:piece(group,'bush',bushGeo,paint,casts),
      shade:piece(group,'shade',discGeo,shade,false),
      light:piece(group,'light',discGeo,spill,false),
    };
  }
  function finish(){
    for(const [group,entries] of buckets)for(const {geo,mat,items,casts} of entries.values()){
      // Divide dense shapes into compact batches so the overhead camera
      // doesn't transform every tree across the lake on every frame.
      const cells=new Map();
      for(const item of items){
        const e=item[0].elements;
        const size=items.length<96?0:items.length<350?120:78;
        const key=size ? Math.floor(e[12]/size)*256+Math.floor(e[14]/size) : 0;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(item);
      }
      for(const cell of cells.values()){
        const mesh=new InstancedMesh(geo,mat,cell.length);
        mesh.castShadow=casts;
        mesh.receiveShadow=mat===paint;
        for(let i=0;i<cell.length;i++) {
          mesh.setMatrixAt(i,cell[i][0]);
          mesh.setColorAt(i,cell[i][1]);
        }
        mesh.computeBoundingSphere();
        mesh.matrixAutoUpdate=false;
        group.add(mesh);
      }
    }
    buckets.clear();
  }
  return {tools,finish,spill,shade};
}

const homes=['bungalow','victorian','craftsman'];
// Four lots per block, in NW, NE, SW, SE order. Parks leave sightlines into
// the junctions. Knitting the lot plan to the route names lets drivers use
// the observatory, clinic cross and garage doors as visual directions.
const parcels=[
  ['barn','fields','fields','orchard'],['craftsman','victorian','park','bungalow'],
  ['observatory','park','grove','serverhall'],['serverhall','serverhall','serverhall','machineshop'],
  ['craftsman','bungalow','park','schoolhouse'],['victorian','bungalow','schoolwing','townhall'],
  ['park','clinicwing','pharmacy','clinic'],['serverhall','railshed','grocer','victorian'],
  ['grove','craftsman','bungalow','bookshop'],['hardware','grocer','bikeshop','diner'],
  ['craftsman','victorian','park','bungalow'],['schoolwing','grove','bungalow','craftsman'],
  ['fields','barn','fields','orchard'],['victorian','hardware','craftsman','machineshop'],
  ['grocer','bungalow','railshed','park'],['bungalow','machineshop','grove','railshed'],
];

function placeTown(b,addBuilding,random,future,festival) {
  const {box,panel,glow,post,bush,crown,shade,light}=b;
  const shadow=(x,z,w,d=w,y=.2)=>shade(x,y,z,w,d,1,0xffffff,0,-PI/2);
  function tree(x,z,height,autumn=false) {
    const u=height/6;
    const f=autumn?[0xdd6038,0xf19b36,0xf4b940]:[0x3e8564,0x86ae50,0x609c58];
    post(x,.2+height*.25,z,.31*u,height*.5,.31*u,0x88573b);
    crown(x,height*.59,z,4.5*u,4*u,4.7*u,autumn?0xb45338:0x2d6851,random()*TAU);
    for(let j=0;j<4;j++) {
      const theta=j*1.58+random();
      crown(x+u*Math.cos(theta),height*(.67+random()*.13),z+u*Math.sin(theta),
        3.28*u,3.53*u,3.3*u,f[j%3],theta);
    }
    bush(x,height*.93,z,3.1*u,2.8*u,2.9*u,f[1],random()*TAU);
    shadow(x,z,height*1.38);
  }
  function smallGarden(x,z,size) {
    for(let i=-1;i<=1;i++) crown(x+i*size*.7,.2+.37*size,z,size,.9*size,1.4*size,i===1?0x79a54a:green,random());
    shadow(x,z,size*4,size*2);
  }
  function park(x,z,kind) {
    panel(x,.185,z,19.4,.014,19.4,0x85b967);
    if(kind==='fields') {
      panel(x,.205,z,18,.025,18,0x815334);
      for(let i=-4;i<=4;i++) {
        box(x+2*i,.55,z,1.25,.69,17, i%2?0xeab74a:0xcfa235);
        panel(x+2*i-.32,.91,z,.12,.06,16.9,0xffdc66);
      }
      return;
    }
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      if(kind==='park'&&(!i||!j))continue;
      tree(x+6*i+random(),z+6*j+random(),kind==='grove'?5+random()*5:4+random()*2,kind==='orchard'||random()<.2);
    }
    if(kind==='park') {
      for(const axis of [0,1])panel(x,.209+axis*.01,z,2.5,.02,19.7,0xe9ce9f,axis*PI/2);
      post(x,.52,z,6,.6,6,ivory);
      post(x,.84,z,5.3,.1,5.3,0x43b8ba);
      post(x,1.57,z,.38,1.65,.38,tin);
      post(x,2.46,z,2.1,.12,2.1,0xe3e5dc);
      bush(x,2.9,z,.89,1.2,.89,0x8bd9d7);
      light(x,.26,z,17,17,1,0xffcd83,0,-PI/2);
    }
  }

  for(let i=0;i<16;i++) {
    const midX=i%4*60-90,midZ=Math.floor(i/4)*60-90;
    box(midX,.06,midZ,44,.17,44,0xb4afa0);
    for(let j=0;j<4;j++) {
      const name=parcels[i][j];
      const dx=j%2?1:-1,dz=j>1?1:-1;
      const x=midX+dx*10,z=midZ+dz*10;
      if(['grove','fields','park','orchard'].includes(name)) {
        park(x,z,name);
        continue;
      }
      if(name==='observatory'){
        observatory(b,festival,x,z);
        shadow(x,z,26);
        continue;
      }
      const sideways = (Math.abs(x)===20 && !['schoolhouse','townhall','railshed','diner','clinic'].includes(name))
        || (Math.abs(x)!==20 && (i+j)%3===0 && name!=='clinic');
      const angle = sideways?dx*PI/2:dz>0?0:PI;
      const house=homes.includes(name);
      const scale=house?14+random()*2:name==='townhall'||name==='machineshop'?16:18;
      if(house||name==='barn') {
        panel(x,.171,z,19.62,.016,19.62,0x97bc6b);
        panel(x,.186,z,1.7,.02,19.7,0xe3d0b6,angle);
        tree(x-6.4*dx,z+6.8*dz,5+random()*3,random()<.22);
        smallGarden(x+dx*6.8,z-dz*6.2,1.52);
      }
      if(!addBuilding(name,x,z,angle,scale)) {
        box(x,4,z,14,7.8,14,ivory);
        box(x,8.12,z,15,.56,15,red);
        panel(x,3,z,14.1,3,14.1,dark);
      }
      shadow(x,z,scale*1.6,scale*1.6);
      if(name==='diner') {
        // Striped fabric around the two exposed faces of the corner café.
        for(let n=-5;n<=5;n++) {
          const color=n%2?0xc64f34:ivory;
          panel(x-1.2+n*1.18,5.0,z+6.84,1.18,.22,2.43,color,0,.38);
          panel(x+6.7,5.0,z-1.1+n*1.18,2.46,.22,1.18,color,0,0,-.38);
        }
      }
      if(name==='clinic') {
        const h=11.1;
        post(x,h+.7,z,.27,2.8,.27,tin);
        glow(x,h+2,z,1,3.7,.3,0xff4932);
        glow(x,h+2,z,3.7,1,.28,0xff4932);
      }
      if(name==='serverhall'||name==='railshed'||name==='machineshop') {
        for(let stripe=-1;stripe<=1;stripe++) {
          const y=13.8+stripe*.59;
          future.glow(x,y,z,16.7,.14,16.7,0x45d8e0);
        }
        future.box(x,12.1,z,16.56,5.05,16.56,dark);
        for(let row=-1;row<=1;row++) for(let col=-2;col<=2;col++) {
          future.panel(x+col*3,15.14,z+row*4.5,2.8,.18,4.23,0x27619b,0,.2);
          future.panel(x+col*3,15.26,z+row*4.5,.07,.036,4.23,0x9fcbe9,0,.2);
        }
      }
    }
    for(const sign of [-1,1]) {
      tree(midX+sign*20.1,midZ,5.2+random()*1.4,i%4===1);
      tree(midX,midZ+sign*20.1,5.1+random()*1.45,i%3===1);
    }
  }
}

function observatory({box,post,bush,panel,glow},festival,x,z) {
  post(x,2.1,z,17,4,17,ivory);
  post(x,4.32,z,17.35,.56,17.35,dark);
  post(x,6.3,z,12.8,4,12.8,ivory);
  post(x,8.29,z,13.1,.55,13.1,0x438a91);
  bush(x,8.45,z,13.8,13.8,13.8,0xeaf2f6);
  const yaw=-.65;
  for(let k=0;k<8;k++) {
    const t=k*PI/4;
    const xx=Math.sin(t),zz=Math.cos(t);
    panel(x+xx*8.12,2.2,z+zz*8.12,4.92,2.21,.24,0x37687e,t);
    glow(x+xx*6.18,7.78,z+zz*6.18,4.4,.19,.2,cyan,t);
    panel(x+xx*6.14,6.2,z+zz*6.14,3.45,1.75,.24,0x486681,t);
    box(x+xx*7.93,2.5,z+zz*7.93,.47,3.72,.72,tin,t+PI/8);
  }
  for(let i=0;i<11;i++){
    const a=i*PI/20;
    const y=8.3+6.53*Math.sin(a),r=6.53*Math.cos(a);
    panel(x+r*Math.sin(yaw),y,z+r*Math.cos(yaw),2.8,1.2,.35,dark,yaw,-a);
  }
  for(let j=0;j<3;j++) {
    const r=[5,8.5,9.37][j];
    const w=[1.55,2.2,1.77][j];
    festival.box(x+r*Math.sin(yaw),9+r*.78,z+r*Math.cos(yaw),w,w,[8,2,.11][j],[0x46adba,dark,cyan][j],yaw,-.665);
  }
}

function sidewalk({box,post,panel,glow,shade,light,bush},future) {
  // A block has two low lamps at opposing corners. The separate lenses
  // always read as glass, even when the outage shuts off the light pools.
  for(let i=0;i<16;i++) {
    const x=i%4*60-90,z=Math.floor(i/4)*60-90;
    for(const sign of [-1,1]){
      const a=x+sign*20.55,b=z+sign*19;
      post(a,2.8,b,.18,5.6,.18,dark);
      post(a,.66,b,.36,1,.36,dark);
      box(a+.86*sign,5.51,b,1.98,.16,.16,dark);
      box(a+1.65*sign,5.46,b,1.05,.26,.43,tin);
      glow(a+1.65*sign,5.30,b,.98,.11,.4,warm);
      light(a+4*sign,.042,b,16,16,1,0xffb363,0,-PI/2);
      light(a,.24,b,11,11,1,0xffd58f,0,-PI/2);
      // Cloth pennants, a brass finial and a block-coloured stripe.
      const pennant=[0x1fa49e,0xe36a43,0x785492,0xd4a037][Math.floor(i/4)];
      panel(a,4.47,b-.46,.08,.076,1.14,dark);
      panel(a,3.57,b-.56,.052,1.79,.87,pennant);
      panel(a,3.09,b-.56,.08,.17,.87,ivory);
      shade(a,.207,b,1.92,1.94,1,0xffffff,0,-PI/2);
      // Benches, flower crates, street-side mail boxes.
      const u=x-4*sign,v=z+sign*20.43;
      for(const n of [-1,1])box(u+n*.76,.47,v,.14,.6,.59,dark);
      box(u,.78,v,2.24,.13,.71,0xd19056);
      box(u,1.06,v-sign*.33,2.24,.47,.12,0xa5553b);
      shade(u,.214,v,4.4,2.32,1,0xffffff,0,-PI/2);
      const m=x-15*sign;
      box(m,.52,v,2.18,.71,.97,0xbe7446);
      for(const n of [-1,0,1])bush(m+n*.59,.99,v,.9,.62,.8,n===0?0xef9751:green);
      shade(m,.212,v,4.47,2.3,1,0xffffff,0,-PI/2);
      const j=x-sign*20.64,k=z+sign*12.72;
      box(j,.8,k,.83,1.28,.76,0x277897);
      box(j,1.24,k,.85,.1,.78,dark);
      panel(j,1.09,k,.85,.15,.54,ivory);
      future.box(a,1.97,b+2,.37,3.73,.51,dark);
      future.glow(a,2.57,b+2,.46,2.64,.56,cyan);
      future.light(a,.23,b+2,6,7,1,0x3dfffa,0,-PI/2);
    }
  }
  for(const s of [-1,1]) {
    for (const axis of [0,1]) {
      const angle=axis*PI/2;
      const pt=(u,v)=>axis?[v,u]:[u,v];
      // Timber promenade rails, white reflective barriers at every dead end.
      for(let k=-126;k<=126;k+=4) {
        const [x,z]=pt(k,s*128.85);
        box(x,.64,z,.18,1.3,.18,0x6f523c);
        const [a,b]=pt(k,s*128.7);
        box(a,.97,b,4.03,.23,.17,0xb18b59,angle);
        box(a,.45,b,4.03,.19,.14,0x926a49,angle);
      }
      for(let k=-120;k<=120;k+=60){
        for(let i=-5;i<=5;i++) {
          const [x,z]=pt(k+i*1.3,s*128.07);
          box(x,.66,z,1.31,.36,.19,i%2?red:ivory,angle);
          if(i%2)glow(x,.95,z,.25,.23,.21,warm,angle);
        }
      }
      const [x,z]=pt(.0,129.2*s);
      panel(x,.005,z,260,.095,2.45,0xd4c8b1,angle);
    }
  }
}

function loadingDock({box,panel,shade}) {
  // Parcel stacks and tie-downs at the start of Mill Street. Kept below
  // waist height to leave a clear view through the glass storefront.
  for(let stack=0;stack<4;stack++) {
    const x=stack<2?-12.5:11.5;
    const z=99+stack*1.4;
    for(let rail=-1;rail<=1;rail++)box(x+.49*rail,.26,z,.14,.18,1.1,0x955b33);
    box(x,.395,z,1.21,.1,1.24,0xcf8d52);
    shade(x,.171,z,3.2,3.2,1,0xffffff,0,-PI/2);
    for(let j=0;j<=stack%3;j++){
      const y=.76+j*.65;
      const angle=(j+stack)*.04;
      box(x,y,z,.95,.64,.91,j===1?0xeab46d:0xc88f54,angle);
      panel(x,y,z,.96,.65,.12,0xf2c18d,angle);
      panel(x,y-.08,z-.22,.967,.19,.23,ivory,angle);
    }
  }
}

function starNight({panel,box,light,glow}) {
  // The market and lanterns appear only during the last shift. Keep every
  // stall behind the curb and the navigation lane clear under the wires.
  const colors=[0xe85753,0x368db4,0xda5989,0x279786];
  for(let i=0;i<16;i++){
    const midX=i%4*60-90,midZ=Math.floor(i/4)*60-90;
    const side=i%2?-1:1;
    const x=midX+side*20.36;
    for(let j=0;j<2;j++) {
      const z=midZ-9+j*17;
      const c=colors[(i+j)%4];
      panel(x,1.05,z,1.68,1.72,3.46,c);
      box(x,1.91,z,1.84,.13,3.62,ivory);
      for(const sign of [-1,1]){
        box(x-side*.65,2.82,z+sign*1.62,.11,1.86,.11,dark);
        glow(x+side*.53,3.37,z+sign*1.52,.19,.27,.19,warm);
      }
      for(let stripe=-3;stripe<=3;stripe++){
        const hue=stripe%2?c:ivory;
        panel(x,3.74,z+stripe*.58,2.31,.16,.58,hue,0,0,-side*.19);
        panel(x+side*1.1,3.4,z+stripe*.58,.12,.33,.58,hue);
      }
      light(x+side*1.1,.236,z,8,8,1,0xff9b54,0,-PI/2);
    }
    const z=midZ+19.98*side;
    for(const pole of [-1,0,1])box(midX+pole*18,3,z,.11,5.75,.11,dark);
    for(let strand=0;strand<2;strand++) for(let j=0;j<10;j++){
      const field=(j-5)*.2;
      const xx=midX-18+strand*18+j*1.8;
      const h=4.5+1.22*field*field;
      panel(xx+.9,h+.24*field,z,1.87,.047,.047,dark,0,0,.27*field);
      glow(xx,h-.19,z,.34,.48,.34,[warm,0xff6666,cyan,0xff96e5][j%4]);
    }
  }
}

function valley(root,b,future,random) {
  const {panel,post,cone,crown}=b;
  const water=new Mesh(new PlaneGeometry(900,900),new MeshLambertMaterial({color:0x42a3b1}));
  water.rotation.x=-PI/2;water.position.y=-2.57;
  root.add(water);
  // Two banks of triangular folds form the lake shore and mountain skyline.
  const pos=[],colors=[];
  const tint=new Color();
  for(let layer=0;layer<2;layer++) {
    const count=104;
    const ring=Array.from({length:count},(_,i)=>{
      const theta=i*TAU/count;
      const u=Math.sin(theta),v=Math.cos(theta);
      const base=layer?340:203+26*Math.sin(theta*5)+random()*11;
      const h=layer?87+Math.cos(theta*7)*26+random()*43:27+12*Math.cos(theta*4)+random()*16;
      return [
        [u*base,-5,v*base], [u*(base+17),2,v*(base+17)],
        [u*(base+40+random()*12),h*.48,v*(base+45)], [u*(base+75),h,v*(base+75)],
        [u*(base+105),h*.5,v*(base+105)],[u*(base+142),-4,v*(base+142)],
      ];
    });
    for(let i=0;i<count;i++) {
      const a=ring[i], d=ring[(i+1)%count];
      for(let j=0;j<5;j++){
        const shade = layer?(j===2?0x91adb9:0x527998):[0xe0bd84,0x6ca75d,0x3e8363,0x5e9266,0x526e54][j];
        for(const p of [a[j],a[j+1],d[j],d[j],a[j+1],d[j+1]]){
          pos.push(...p);
          tint.set(shade).multiplyScalar(.84+random()*.21);
          colors.push(tint.r,tint.g,tint.b);
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(pos),3));
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));
  geometry.computeVertexNormals();
  root.add(new Mesh(geometry,new MeshLambertMaterial({vertexColors:true})));
  // The town occupies a terraced island. Draw pine stands in perspective,
  // leaving gaps between the woods so the shoreline is visible at speed.
  panel(0,-1.71,0,281,3.25,281,0x8db46d);
  panel(0,-2.72,0,292,1.87,292,0xc8aa75);
  function pine(x,y,z,h) {
    post(x,y+.19*h,z,h*.076,h*.38,h*.076,0x654732);
    cone(x,y+.5*h,z,h*.62,h*.65,h*.62,0x22544c);
    cone(x,y+.74*h,z,h*.48,h*.62,h*.48,0x397765);
  }
  for(let j=0;j<4;j++){
    const side=j>1?-1:1;
    for(let i=0;i<44;i++) {
      const u=-132+i*6.17+random()*2,v=side*(132.6+random()*5);
      const x=j%2?v:u,z=j%2?u:v;
      if(Math.abs(u%60)>9 && Math.abs(u%60)<50&&random()<.72) pine(x,-.1,z,4.9+random()*5.8);
      else crown(x,.15,z,4.5,1.35,4,0x73a24c,random());
      const w=side*(141+random()*4);
      crown(j%2?w:u,-2.2,j%2?u:w,3+random()*4,1+random()*3,3+random()*4,0x8d8877,random());
      const l=side*(151+random()*29);
      panel(j%2?l:u,-2.52,j%2?u:l,1.6+random()*6,.047,.31,0x75ccd1);
    }
  }
  for(let i=0;i<230;i++) {
    const t=i*TAU/230;
    const r=236+26*Math.sin(t*5)+random()*7;
    pine(Math.sin(t)*r,2,Math.cos(t)*r,7+random()*15);
  }
  // Glass terraced towers on the far shore grow only in the later shifts.
  for(let i=0;i<14;i++){
    const t=-1.31+i*.19;
    const r=218+26*Math.sin(t*5);
    const x=r*Math.sin(t),z=-r*Math.cos(t);
    const floors=5+Math.floor(random()*10);
    future.box(x,floors*2,z,13,floors*4+7,14,0x365975,t);
    for(let f=0;f<floors;f++){
      future.glow(x,f*4+3,z,13.3,.36,14.4,i%3?cyan:warm,t);
      future.panel(x,f*4+4,z,13.6,.8,14.6,0xbbe2df,t);
    }
    future.box(x,floors*4+5,z,8,4,9,0x3a83a1,t);
    future.glow(x,floors*4+7.1,z,8.4,.34,9.4,cyan,t);
  }
}

function turbines(root,b) {
  const blades=[];
  for(let i=0;i<4;i++) {
    const x=-97+25*i,z=-140;
    b.post(x,10,z,.83,20,.83,ivory);
    const hub=new Group();
    hub.position.set(x,20,z+.76);
    hub.rotation.z=i*2.3;
    root.add(hub);
    const mat=new MeshLambertMaterial({color:ivory});
    hub.add(new Mesh(new SphereGeometry(.82,8,5),mat));
    const wing=new BoxGeometry(.78,8.55,.18).translate(0,4.67,0);
    for(let j=0;j<3;j++){
      const blade=new Mesh(wing,mat);
      blade.rotation.z=j*TAU/3;
      hub.add(blade);
    }
    blades.push(hub);
  }
  return blades;
}

// Walk the uninterrupted outside edge of the sidewalk between the two
// corner shops on a block. A pause at each end gives the exchange time
// to happen. Pedestrians never use the driver's route through the street.
function errands(root) {
  const jackets=[0xf7aa34,0xdb5141,0x297cae,0x278874,0x783773,0x3a557e];
  const skin=[0xffcc95,0xb6744a,0x7d4933,0xde9966];
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshLambertMaterial(),32*11);
  const body=new Object3D(),part=new Object3D(),tint=new Color();
  mesh.frustumCulled=false;
  root.add(mesh);
  let index=0,painted=false;
  function piece(x,y,z,w,h,d,c,swing=0) {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.x=swing;
    part.updateMatrix();
    part.matrix.premultiply(body.matrix);
    mesh.setMatrixAt(index,part.matrix);
    if(!painted)mesh.setColorAt(index,tint.set(c));
    index++;
  }
  // Bake swatches once. Only joints and positions change while driving.
  function update(time,camera) {
    mesh.visible=camera.position.y>15;
    if(!mesh.visible)return;
    index=0;
    for(let i=0;i<32;i++) {
      const block=i%16,side=i<16?1:-1;
      const x=block%4*60-90,z=Math.floor(block/4)*60-90;
      const period=18+(i%5);
      const t=(time+13.31*i)%(2*period);
      const sign=t<period?1:-1;
      const step=t%period;
      const p=Math.min(1,step/(period-4));
      const dist=p*22;
      const pos=(dist-11)*sign;
      const turn=Math.min(1,(step-(period-4))*4)+Math.max(0,1-4*(period-step));
      const walk=turn>0?0:Math.sin(dist*4.36);
      const north=i%3===0;
      const facing=north?(sign>0?0:PI):sign*PI/2;
      const across=north?-side*sign:side*sign;
      body.position.set(x+(north?side*21.5:pos),.18+.047*walk*walk,z+(north?pos:side*21.5));
      body.rotation.y=facing+across*Math.max(0,turn)*PI/2;
      body.updateMatrix();
      const jacket=jackets[i%jackets.length],face=skin[i%4];
      piece(0,1.05,0,.45,.63,.31,jacket);
      piece(0,1.56,.03,.3,.36,.32,face);
      piece(0,1.75,0,.38,.135,.37,dark);
      piece(0,1.71,.21,.34,.05,.17,jacket);
      for(let s=-1;s<=1;s+=2){
        const sw=s*walk;
        piece(s*.114,.46-.025*walk*walk,sw*.14,.18,.73,.196,dark,-sw*.43);
        piece(s*.114,.094,sw*.27+.036,.19,.14,.28,0x513a38);
        piece(s*.282,1.08,-sw*.11,.139,.52,.17,jacket,sw*.49);
      }
      piece(0,1.03,-.205,.384,.464,.19,0xb46b36);
    }
    painted=true;
    mesh.instanceMatrix.needsUpdate=true;
  }
  return update;
}

export function createCity(scene) {
  const root = new Group();
  root.name = 'Cedar Valley · delivery district';
  scene.add(root);
  const night={value:0};
  const architecture=buildings(root,night);
  const random=seedStream();
  const batch=builder(root);
  const b=batch.tools();
  const outside=new Group(),next=new Group(),skyline=new Group(),festival=new Group();
  root.add(outside,next,skyline,festival);
  const future=batch.tools(next);
  const stalls=batch.tools(festival);
  const rural=batch.tools(outside,false);
  streets(root,random);
  placeTown(b,architecture.add,random,future,stalls);
  sidewalk(b,future);
  loadingDock(b);
  starNight(stalls);
  valley(root,rural,batch.tools(skyline,false),random);
  const rotors=turbines(root,rural);
  const walk=errands(root);
  batch.finish();
  function update(time,era,sunset,player,camera,blackout=false) {
    architecture.update(player,camera);
    walk(time,camera);
    night.value=blackout?0:sunset*.89;
    batch.spill.opacity=blackout?0:sunset*.41;
    batch.shade.opacity=.54-sunset*.13;
    next.visible=era>=.28;
    festival.visible=era>.98;
    skyline.visible=era>=.55;
    skyline.scale.y=Math.max(.01,(era-.45)/.55);
    for(let i=0;i<rotors.length;i++)rotors[i].rotation.z=i*2.3+time*(.42+i*.05);
  }
  return {update};
}
