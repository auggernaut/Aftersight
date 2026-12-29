// Street coordinates and speeds are in metres and seconds. Routes use street
// centrelines. The visible vehicle trails its steering point through the bend.
import { createRng } from '../sim/rng.js';

export const BLOCK = 60;
export const LIMIT = 120;
export const DIR = [[0,-1],[1,0],[0,1],[-1,0]];
export const stops = [
  ['Mill Street depot',0,120,'Dale'], ['Sunrise Diner',0,60,'Mei'],
  ['Valley Clinic',60,0,'Rosa'], ['Cedar High',-60,0,'Jaylen'],
  ['Tessa’s orchard',-120,-120,'Tessa'], ['Cedar Ridge',60,-60,'Priya'],
  ['Star Hill',0,-120,'Jaylen'], ['Station yard',120,120,'Dale'],
  ['River Books',-60,60,'Mei'], ['Town Hall',0,0,'Rosa'],
  ['West landing',-120,0,'Tessa'], ['East substation',120,-60,'Priya'],
  ['Lake cottages',-60,-120,'Jaylen'], ['Railway bridge',120,60,'Dale'],
  ['Growers’ market',-120,60,'Tessa'], ['Maple Court',60,60,'Rosa'],
].map(([name,x,z,who],id)=>({name,x,z,who,id}));
const loads = {
  delivery:['Machine parts','Breakfast boxes','Medicine','Project supplies','Soil sensors','Cooling fans','Telescope glass','Rail freight','New books','Ballot boxes','Toolkits','Breakers','Heat pumps','Repair kit','Seed packets','Groceries'],
  rush:['Robot joints','Fresh bread','Lab samples','New tablets','Drip valves','New processors','Radio parts','Express parcel','Print proofs','Court papers','Spare bearings','Fuses','House keys','Welding kit','Orchard crates','Hot meals'],
  blackout:['Generator','Hot soup','Clinic batteries','Emergency lamps','Pump batteries','Backup cells','Relay pack','Cable reel','Lanterns','Emergency radio','Power packs','Transformer','House batteries','Floodlights','Ice blocks','Oxygen batteries'],
  festival:['Stage rig','Lemonade','First aid kit','Star charts','Peaches','Projectors','Telescope lens','Light rig','Poetry books','Banners','String lights','Sound system','Lanterns','Stage cables','Food stalls','Picnic blankets'],
};
// A neighbor is asking for a ride for something personal. Pick a handoff
// point only when the driver says yes, so they cannot outdrive the request.
const favors = [
  ['Mei','Can you take a hot meal to my dad?', 'Mei’s supper',
    'Mei’s dad ate a hot supper on his porch.', 'Mei shut the diner early to take supper to her dad.'],
  ['Jaylen','My bike chain snapped. Got a spare?', 'Bike chain',
    'Jaylen made it to his first job interview.', 'Jaylen had to ask for a second interview.'],
  ['Tessa','Can you get my last seeds to a grower?', 'Heirloom seeds',
    'Tessa’s family peaches have a second home.', 'Tessa missed the last planting day.'],
  ['Rosa','My neighbor is alone in the dark. A lamp?', 'Oil lamp',
    'Rosa’s neighbor read by lamplight until dawn.', 'Rosa walked a lamp over after her shift.'],
  ['Dale','Got room for a toolbox? My kid starts today.', 'Dale’s tools',
    'Dale’s kid fixed a motor with the family tools.', 'Dale’s kid borrowed tools on the first day.'],
  ['Priya','Can you get a new hand to my repair bot?', 'Robot hand',
    'Priya’s bot is fixing wheelchairs again.', 'Priya spent the night doing repairs by hand.'],
  ['Mei','A kid forgot her glasses. Help her see Saturn?', 'Glasses',
    'Mei heard a girl gasp at the rings of Saturn.', 'Mei promised the girl another night at the dome.'],
];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const snap=v=>Math.round(v/BLOCK)*BLOCK;
const turn=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
export const distance=(p,q)=>Math.abs(q.x-p.x)+Math.abs(q.z-p.z);
const yaw=d=>Math.atan2(DIR[d][0],DIR[d][1]);
const inside=(x,z,d)=>Math.abs(x+DIR[d][0]*BLOCK)<=LIMIT && Math.abs(z+DIR[d][1]*BLOCK)<=LIMIT;

export function makeVan(x=0,z=120,d=0) {
  const [dx,dz]=DIR[d];
  return {cx:x,cz:z,x:x-dz*2.45,z:z+dx*2.45,yaw:yaw(d),dir:d,pending:null,speed:0,roll:0,go:false};
}

function pose(v,dt) {
  const steer=turn(v.yaw,yaw(v.dir));
  v.yaw+=steer*(1-Math.exp(-dt*10));
  v.roll+=(clamp(-steer*.13,-.135,.135)*Math.min(1,v.speed/9)-v.roll)*(1-Math.exp(-dt*8));
  const follow=1-Math.exp(-dt*16);
  v.x+=(v.cx-Math.cos(v.yaw)*2.45-v.x)*follow;
  v.z+=(v.cz+Math.sin(v.yaw)*2.45-v.z)*follow;
}

function direction(x,z,t,preferred) {
  const dx=t.x-x,dz=t.z-z;
  if(!dx&&!dz)return null;
  if(preferred!=null && DIR[preferred][0]*dx+DIR[preferred][1]*dz>0)return preferred;
  if(Math.abs(dx)>Math.abs(dz))return dx>0?1:3;
  return dz>0?2:0;
}

// Project onto the next intersection. A short grace distance allows a turn
// even if the player presses the key just after crossing the line.
function crossing(v,grace=0) {
  const [dx,dz]=DIR[v.dir],x=snap(v.cx),z=snap(v.cz);
  const passed=(v.cx-x)*dx+(v.cz-z)*dz>grace+.0001;
  return {x:passed?x+dx*BLOCK:x,z:passed?z+dz*BLOCK:z};
}

export function route(v,t) {
  const pos={x:v.cx,z:v.cz};
  const next=crossing(v);
  const list=[pos];
  let d=v.dir;
  const behind=(t.x-pos.x)*DIR[d][0]+(t.z-pos.z)*DIR[d][1]<0;
  const via=behind ? crossing({...v,dir:(d+2)%4}) : next;
  const immediate=distance(via,t)>0 && distance(pos,via)<=6 && (v.dir%2?t.x===via.x:t.z===via.z);
  if(distance(pos,via)>.0001)list.push(via);
  let {x,z}=via;
  while((x!==t.x||z!==t.z)&&list.length<14){
    d=direction(x,z,t,d);
    if(d===null)break;
    x+=DIR[d][0]*BLOCK;z+=DIR[d][1]*BLOCK;
    list.push({x,z});
  }
  const start=list[1]||t;
  const first=immediate?direction(via.x,via.z,t,null):direction(pos.x,pos.z,start,null);
  const nextDir=!immediate&&list.length>2?direction(start.x,start.z,list[2],null):null;
  return {list,first,next:nextDir,turnIn:distance(pos,start),metres:distance(pos,t)};
}

function steer(v,d) {
  v.go=true;
  const x=snap(v.cx),z=snap(v.cz);
  const back=d===(v.dir+2)%4;
  if(back||d===v.dir){
    if(back)v.speed*=.35;
    v.dir=d; v.pending=null;
  } else if((v.cx-x)*DIR[v.dir][0]+(v.cz-z)*DIR[v.dir][1]>=0 &&
      Math.hypot(x-v.cx,z-v.cz)<=6.5 && inside(x,z,d)) {
    v.cx=x;v.cz=z;v.dir=d;v.pending=null;
  } else v.pending=d;
}

// Machines use the same streets as the human driver. Destination checks
// happen at the crossing, never via straight shortcuts through a block.
function move(v,dt,dest=null) {
  let step=v.speed*dt;
  if(step>0){
    let [dx,dz]=DIR[v.dir];
    const ahead=crossing(v);
    let len=distance({x:v.cx,z:v.cz},ahead);
    if(len<=step+.0001){
      v.cx=ahead.x;v.cz=ahead.z;step=Math.max(0,step-len);
      const d=dest?direction(v.cx,v.cz,dest,v.dir):v.pending;
      if(d!=null && inside(v.cx,v.cz,d)){
        v.dir=d;v.pending=null;
      }
      if(!inside(v.cx,v.cz,v.dir)||(dest&&d===null)){
        v.go=false;v.speed=0;step=0;
      }
      [dx,dz]=DIR[v.dir];
    }
    v.cx=clamp(v.cx+dx*step,-LIMIT,LIMIT);
    v.cz=clamp(v.cz+dz*step,-LIMIT,LIMIT);
  }
  pose(v,dt);
}

function newTraffic(rng,count) {
  const result=[];
  for(let i=0;i<count;i++){
    const z=(i%5-2)*BLOCK,x=((Math.floor(i/5)+i*3)%5-2)*BLOCK;
    const d=direction(x,z,{x:0,z:0},i%4)??1;
    if(x===0&&z>=60)continue;
    const car=makeVan(x,z,d);
    car.max=7+rng()*4;
    car.model=i%5;car.near=false;
    result.push(car);
  }
  return result;
}
const origin=v=>({x:v.cx,z:v.cz});
function direct(v,dest) {
  const guide=route(v,dest);
  if(guide.first!=null)steer(v,guide.first);
}

export class ShiftRun {
  constructor(seed,index,chapter,signal=()=>{}) {
    this.chapter=chapter;
    this.index=index;
    const source=createRng(seed+index*3491);
    this.draws=0;
    this.rng=()=>{this.draws++;return source()};
    this.signal=signal;
    this.van=makeVan();
    this.traffic=newTraffic(this.rng,13+index);
    this.fleet=Array.from({length:chapter.fleet},()=>({cool:0,van:null}));
    this.time=0;this.stun=0;this.safe=0;this.boost=100;this.boosting=false;
    this.combo=0;this.blocked=false;this.started=false;this.timer=chapter.seconds;
    this.stats={delivered:0,manual:0,auto:0,missed:0,pay:0,combo:0,crashes:0,favor:null,favorLine:''};
    this.favor=null;this.offerAt=null;
    this.n=0;this.visits=[];this.lit=[];
    this.cells=[];
    for(let x=-120;x<=120;x+=60)for(let z=-120;z<=120;z+=60) {
      if(x<120 && this.rng()<.33)this.cells.push({x:x+30,z,wait:0});
      if(z<120 && (x===0&&z===60||this.rng()<.33))this.cells.push({x,z:z+30,wait:0});
    }
    this.pick();
  }

  pick() {
    const {mode}=this.chapter;
    const p=origin(this.van);
    let candidates=stops.filter(t=>distance(p,t)>=118 && distance(p,t)<=330 && !this.visits.slice(-4).includes(t.id)
      && !this.fleet.some(u=>u.van && u.target===t));
    if(mode==='blackout')candidates=candidates.filter(t=>!this.lit.includes(t.id));
    if(!candidates.length)candidates=stops.filter(t=>distance(p,t)>=110 && !this.fleet.some(u=>u.van&&u.target===t));
    let t=candidates[Math.floor(this.rng()*candidates.length)];
    if(this.index===0&&this.n<2)t=stops[[1,2][this.n]];
    if(mode==='blackout'&&this.n===0)t=stops[2];
    if(mode==='festival'&&this.n===0)t=stops[6];
    this.n++;this.target=t;this.visits.push(t.id);
    this.load=loads[mode][t.id];
    this.limit=distance(t,p)/(mode==='rush'?13:9.8)+(mode==='rush'?3:7);
    this.deadline=this.time+this.limit;
    this.rival=null;
    if(mode==='rush'){
      this.rival=makeVan(this.van.cx,this.van.cz,this.van.dir);
      direct(this.rival,t);
      this.rival.speed=12.8*this.chapter.speed;
    }
  }

  steer(d) {
    if(!DIR[d]||this.timer<=0)return;
    this.started=true;
    steer(this.van,d);
  }

  get ready() {return this.favor?.status==='active'?0:this.fleet.filter(f=>!f.van&&f.cool<=0).length}

  acceptFavor() {
    const favor=this.favor;
    if(favor?.status!=='offered'||this.time>=favor.until||this.timer<20)return false;
    const p=origin(this.van);
    const options=stops.filter(t=>t.id!==this.target.id && !this.fleet.some(f=>f.van&&f.target.id===t.id));
    const delta=t=>Math.abs(distance(p,t)-180);
    const destination=options.reduce((a,b)=>delta(a)<=delta(b)?a:b);
    // Store an ID, not an object reference, to survive a mid-favor reload.
    favor.paused={id:this.target.id,load:this.load,remaining:this.deadline-this.time,limit:this.limit,rival:this.rival};
    favor.status='active';
    this.target=destination;
    this.load=favors[this.index][2];
    this.rival=null;
    this.limit=Math.min(this.timer,20+clamp((distance(p,destination)-120)/24,0,5));
    this.deadline=this.time+this.limit;
    return true;
  }

  finishFavor(success) {
    const favor=this.favor,job=favor.paused;
    this.target=stops[job.id];
    this.load=job.load;
    this.rival=job.rival;
    this.limit=job.limit;
    this.deadline=this.time+job.remaining;
    delete favor.paused;
    this.stats.favor=favor.status=success?'done':'missed';
    this.stats.favorLine=favors[this.index][success?3:4];
    this.signal('favor',{who:favor.who,success});
  }

  send() {
    const f=this.fleet.find(u=>!u.van&&u.cool<=0);
    if(!f||this.timer<=0||this.favor?.status==='active'||['blackout','festival'].includes(this.chapter.mode)&&this.n===1)return false;
    this.started=true;
    f.van=makeVan(this.van.cx,this.van.cz,this.van.dir);
    f.target=this.target;direct(f.van,f.target);f.van.speed=13;
    this.signal('send',f.target);
    this.pick();
    return true;
  }

  deliver(t,auto) {
    const stats=this.stats;
    const beat=this.rival&&!this.rival.finished;
    const quick=this.time<this.deadline && (!this.rival||beat);
    if(!auto) {
      this.combo=quick?this.combo+1:0;
      stats.combo=Math.max(stats.combo,this.combo);
      this.boost=Math.min(100,this.boost+23);
      if(!quick)stats.missed++;
    }
    const pay=auto?90:110+(quick?40+Math.min(5,this.combo)*10:0)+(beat?65:0);
    stats.pay+=pay;stats.delivered++;
    stats[auto?'auto':'manual']++;
    if(!auto&&stats.manual===1)this.offerAt=this.time+5;
    if(!this.lit.includes(t.id))this.lit.push(t.id);
    this.signal('drop',{t,auto,quick,pay,beat:!auto&&beat});
  }

  tick(dt,input={}) {
    // Bound catch-up and collision travel. A slow frame must not send the
    // player past an intersection or make the end of a shift disappear.
    let remaining=Math.min(dt,.25);
    while(remaining>0 && this.timer>0){
      const step=Math.min(remaining,1/60);
      this.step(step,input);
      remaining-=step;
    }
  }

  step(dt,input) {
    if(!this.started)return;
    const v=this.van;
    this.time+=dt;
    this.timer=Math.max(0,this.chapter.seconds-this.time);
    this.stun=Math.max(0,this.stun-dt);this.safe=Math.max(0,this.safe-dt);
    this.boosting=!!input.boost&&v.go&&!input.brake&&this.stun<=0&&this.boost>0&&!this.blocked;
    if(this.boosting){
      this.boost=Math.max(0,this.boost-31*dt);
      if(this.boost===0)this.blocked=true;
    }else{
      this.boost=Math.min(100,this.boost+3.1*dt);
      if(!input.boost||this.boost>22)this.blocked=false;
    }
    const maximum=input.brake||!v.go||this.stun>0?0:(this.boosting?29:15.4)*this.chapter.speed;
    v.speed+=clamp(maximum-v.speed,-dt*36,dt*(this.boosting?16:10));
    move(v,dt);
    const pos=origin(v);
    for(const c of this.cells){
      c.wait=Math.max(0,c.wait-dt);
      if(!c.wait&&distance(pos,c)<2.5){
        c.wait=15;this.boost=Math.min(100,this.boost+32);this.signal('pickup',c);
      }
    }
    for(const t of this.traffic){
      if(!t.target||distance(origin(t),t.target)<.5){
        const choices=stops.filter(q=>distance(origin(t),q)>=120);
        t.target=choices[Math.floor(this.rng()*choices.length)];
        direct(t,t.target);t.speed=t.max;
      }
      move(t,dt,t.target);
      const r=Math.hypot(t.x-v.x,t.z-v.z);
      // One bump per encounter. Give the driver room to pull away from
      // the same vehicle even if both are caught in the same lane.
      if(r>12)t.bumped=false;
      if(r<3.4&&!t.bumped&&this.safe<=0&&v.speed>5&&!this.boosting){
        t.bumped=true;
        v.speed=1;this.safe=2.5;this.stun=.42;
        this.combo=0;this.stats.crashes++;this.signal('crash');
      }else if(r<5.35&&!t.near&&v.speed>12&&this.safe===0){
        t.near=true;this.boost=Math.min(100,this.boost+9);this.signal('near');
      }else if(r>9)t.near=false;
    }
    if(this.rival&&!this.rival.finished){
      move(this.rival,dt,this.target);
      if(distance(origin(this.rival),this.target)<5)this.rival.finished=true;
    }
    for(const f of this.fleet){
      if(f.van){
        move(f.van,dt,f.target);
        if(distance(origin(f.van),f.target)<5){
          this.deliver(f.target,true);f.van=null;f.cool=22;
        }
      }else if(f.cool>0){
        f.cool=Math.max(0,f.cool-dt);
        if(!f.cool)this.signal('ready');
      }
    }
    if(!this.favor&&this.offerAt!=null&&this.time>=this.offerAt&&this.timer>=35){
      const [who,text]=favors[this.index];
      this.favor={status:'offered',who,text,until:this.time+15};
    }
    if(this.favor?.status==='offered'&&this.time>=this.favor.until)this.favor.status='expired';
    if(this.favor?.status==='active'){
      if(this.time>this.deadline||!this.timer)this.finishFavor(false);
      else if(distance(pos,this.target)<5.6)this.finishFavor(true);
    }else if(distance(pos,this.target)<5.6){
      this.deliver(this.target,false);this.pick();
      // If the new route turns at this very stop, leave a beat to read it.
      // A driver deliberately boosting or already turning keeps momentum.
      if(!this.boosting && v.pending==null && route(v,this.target).first!==v.dir)
        v.speed=Math.min(v.speed,4);
    }
  }
}
