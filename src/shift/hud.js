import {cash,time} from './views.js';
const $=id=>document.getElementById(id);
const dirNames=['North','East','South','West'];
const symbols=['↑','→','↓','←'];
const point=v=>v*.605+89;
const coarse=matchMedia('(pointer: coarse)');
const text=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};

function map(run,nav){
  const ctx=$('mini').getContext('2d');
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,178,178);
  ctx.save();
  if(run.chase){
    const angle=run.van.yaw-Math.PI;
    const size=1/(Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle)));
    ctx.translate(89,89);ctx.rotate(angle);ctx.scale(size,size);ctx.translate(-89,-89);
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  ctx.strokeStyle='#43545a';ctx.lineWidth=5;
  ctx.beginPath();
  for(let i=-120;i<=120;i+=60) {
    ctx.moveTo(point(-120),point(i));ctx.lineTo(point(120),point(i));
    ctx.moveTo(point(i),point(-120));ctx.lineTo(point(i),point(120));
  }
  ctx.stroke();
  ctx.beginPath();
  for(const p of nav.list)ctx.lineTo(point(p.x),point(p.z));
  ctx.lineWidth=3;ctx.strokeStyle='#62f8fd';ctx.stroke();
  const circle=(v,r,fill)=>{
    ctx.beginPath();ctx.arc(point(v.x),point(v.z),r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
  };
  for(const r of run.traffic)circle(r,1.65,'#afc3c6');
  for(const f of run.fleet)if(f.van){circle(f.target,4,'#319b99');circle(f.van,3,'#7bffff')}
  if(run.rival)circle(run.rival,4,'#ff6daa');
  circle(run.target,9+2*Math.sin(run.time*5),'#e3ff5966');
  circle(run.target,5.5,'#e3ff59');
  const v=run.van;
  ctx.save();ctx.translate(point(v.cx),point(v.cz));ctx.rotate(Math.PI-v.yaw);
  ctx.lineWidth=2.8;ctx.strokeStyle='#121d27';ctx.fillStyle='#fff';
  ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,4);ctx.lineTo(-6,6);ctx.closePath();
  ctx.stroke();ctx.fill();ctx.restore();ctx.restore();
}

export function hud(run,nav) {
  const {chapter:m,stats:s,van:v}=run;
  const left=Math.ceil(run.timer),target=s.delivered>=m.goal?m.stretch:m.goal;
  text('progress',s.delivered+' / '+target+(s.delivered>=m.goal?' stretch':' drops'));
  $('progress').classList.toggle('reached',s.delivered>=m.goal);
  text('clock',time(left));
  $('clock').classList.toggle('low',left<=15);
  text('speed',String(Math.round(3.6*v.speed)));
  text('earnings',cash(s.pay));
  text('chain',s.delivered>=m.stretch?'★ Max bonus':run.combo>0?run.combo+'× streak':'');
  $('bar').style.width=run.boost+'%';
  const turn=nav.next!=null && nav.next!==v.dir && nav.turnIn<=34 && nav.first===v.dir;
  const screenDir=x=>run.chase?(x+4-v.dir)%4:x;
  const d=screenDir((turn?nav.next:nav.first)??v.dir);
  $('arrow').style.transform='rotate('+d*90+'deg)';
  text('destination',run.target.name);
  const remaining=Math.ceil(run.deadline-run.time);
  let rush='';
  if(run.rival) {
    const r=run.rival;
    const gap=Math.round(Math.abs(r.cx-run.target.x)+Math.abs(r.cz-run.target.z)-nav.metres);
    rush=r.finished?'Rival arrived':gap===0?'Neck and neck':Math.abs(gap)+' m '+(gap>0?'ahead':'behind');
  }
  $('cargo').classList.toggle('racing',!!rush);
  const goal=turn?symbols[d]+' in '+Math.round(nav.turnIn)+' m':Math.ceil(nav.metres)+' m';
  text('cargo',goal+' · '+run.load+(rush?' · '+rush:remaining>0?' · '+remaining+'s':''));
  $('tipFill').style.transform='scaleX('+Math.max(0,(run.deadline-run.time)/run.limit)+')';
  text('queue',v.pending!=null?'Queued '+symbols[screenDir(v.pending)]+' '+dirNames[v.pending]:v.go?dirNames[v.dir]:'Stopped');
  const dots=document.querySelectorAll('[data-dir]');
  for(let i=0;i<4;i++){
    dots[i].classList.toggle('guide',i===d);
    dots[i].classList.toggle('queued',v.pending!=null&&i===screenDir(v.pending));
  }
  const lock=m.manualRequired&&run.n===1;
  const favor=run.favor,active=favor?.status==='active';
  $('favor').hidden=favor?.status!=='offered';
  if(!$('favor').hidden) {
    text('favorWho',favor.who+' · Radio');
    text('favorText',favor.text);
    text('favorAction','Detour +8 trust · '+Math.ceil(favor.until-run.time)+'s'+(coarse.matches?'':'  [R]'));
  }
  if(m.fleet){
    const button=$('send');
    button.disabled=!run.ready||lock||active;
    const waiting=run.fleet.filter(f=>f.cool>0).map(f=>f.cool);
    text('avail',lock||active?'Manual':run.ready?'Send '+run.ready:waiting.length?'In '+Math.ceil(Math.min(...waiting))+'s':'En route');
  }
  let hint='';
  if(!run.started||!v.go&&v.cz===120&&v.cx===0&&s.manual===0)hint='Tap '+symbols[d]+' to drive  ·  Cruise is automatic';
  else if(!v.go)hint='End of road  ·  Turn '+symbols[d]+' to continue';
  else if(active)hint='Helping '+favor.who+'  ·  '+Math.max(0,remaining)+'s left';
  else if(run.n===1&&run.index===0)hint='Follow the cyan arrows to the ring';
  else if(run.n===2&&run.index===0&&s.manual===1&&v.pending==null&&nav.first===v.dir&&nav.next!=null&&nav.next!==v.dir)hint='Tap '+symbols[screenDir(nav.next)]+' before the junction to turn';
  else if(run.n===1&&m.fleet>0&&!lock)hint='Send a van or deliver this one yourself';
  else if(lock)hint='First stop needs a human driver';
  text('hint',hint);
  const cockpit=document.querySelector('.cockpit');
  cockpit.classList.toggle('chase',run.chase);
  cockpit.classList.toggle('boosting',run.boosting);
  map(run,nav);
}

export function feedback(message,kind) {
  const node=$('feedback');if(!node)return;
  node.textContent=message;node.className=kind;
  node.getAnimations().forEach(a=>a.cancel());
  node.animate([{transform:'translate(-50%,8px) scale(.92)',opacity:0},
    {transform:'translate(-50%,0)',opacity:1,offset:.12},{opacity:1,offset:.79},
    {transform:'translate(-50%,-13px)',opacity:0}],{duration:kind==='win'?2600:1400});
  if(kind==='loss')$('jolt').animate([{opacity:.9},{opacity:0}],460);
}
