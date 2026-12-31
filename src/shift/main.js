import './style.css';
import {ShiftSound} from './sound.js';
import {ShiftScene,loadShiftModels} from './scene.js';
import {titleView,panelView,driveView,icon,cash} from './views.js';
import {route} from './drive.js';
import {newCareer,choose,settle} from './story.js';
import {readSave,saveGame,restoreRun,rewind} from './save.js';
import {hud,feedback} from './hud.js';

const $=id=>document.getElementById(id);
const screen=$('screen'),sound=new ShiftSound();
let scene,career,run,phase,previous,stored=readSave();
let lastSave=0, lastDrop=-1, lastTick=0, lastFrame=0, noticeTimeout;
const held={brake:false,boost:false};
const resetInput=()=>{held.boost=false;held.brake=false};

function signal(id,evt) {
  if(phase!=='drive')return;
  if(id==='favor'){
    sound.play(evt.success?'drop':'miss');
    lastDrop=run.time;
    feedback(evt.who+(evt.success?'  ·  +8 trust':'  ·  Too late, −3 trust'),evt.success?'win':'loss');
    return;
  }
  if(id!=='near'||run.time-lastDrop>1)sound.play(id);
  if(id==='drop'){
    const {t,auto,pay,quick,beat}=evt;
    lastDrop=run.time;
    const celebrate=run.stats.delivered===run.chapter.goal;
    const stretch=run.stats.delivered===run.chapter.stretch;
    const text=stretch?'★ Stretch bonus '+cash(run.chapter.stretchBonus):
      celebrate?'Target met  +'+cash(run.chapter.bonus):auto?'Auto drop':beat?'Beat the fleet!':quick?'Express drop':'Delivered';
    feedback(text+'  ·  +'+cash(pay),celebrate||stretch?'win':'paid');
    if(celebrate||stretch)sound.play('choose');
    if(!auto||run.chapter.mode==='festival'){
      scene.sparks.burst(t.x,t.z,[0xe5ff4d,0x4cffef,0xffffff,0xff8643],run.chapter.mode==='festival');
    }
  }else if(id==='crash'){
    feedback('Bump!  ·  Boost to pass','loss');scene.impact=.7;
    scene.sparks.burst(run.van.x,run.van.z,[0xff5a38,0xffbc45]);
  }else if(id==='send')feedback('Dispatched  ·  '+evt.name,'sent');
  else if(run.time-lastDrop>1.5){
    if(id==='ready')feedback('A van is ready','sent');
    if(id==='pickup'&&run.boost<99)feedback('+32 boost','sent');
    if(id==='near'&&run.boosting)feedback('Clean pass','sent');
  }
}

function save(){
  if(!career||phase==='title')return;
  const ok=saveGame(career,phase,run,previous);
  if(ok)stored=readSave();
  else {
    $('notice').hidden=false;$('notice').textContent='Storage unavailable. Keep this tab open to keep playing.';
    clearTimeout(noticeTimeout);noticeTimeout=setTimeout(()=>$('notice').hidden=true,5000);
    stored={phase:phase==='drive'?'pause':phase,career,trip:run,previous};
  }
}

function newTrip(trip=null){
  run=restoreRun(career,signal,trip);
  run.chase=career.chase??true;
  lastSave=run.time;lastDrop=-1;lastTick=0;
  scene.reset(career.path==='coop'?'cooperative':career.path==='community'?'service':career.path==='equity'?'arcvan':'freight');
}

function syncScrollCue(){
  const sheet=screen.querySelector('.sheet'),body=sheet?.querySelector('.content');
  if(!sheet||!body)return;
  sheet.classList.toggle('more-below',body.scrollHeight-body.scrollTop-body.clientHeight>4);
}

function show(next){
  resetInput();
  phase=next;
  document.body.dataset.phase=phase;
  scene.snap=true;
  if(phase==='title'){
    scene.reset('freight');
    screen.innerHTML=titleView(stored);
  }else{
    screen.innerHTML=phase==='drive'?driveView(run):panelView(phase,career,previous);
    if(phase==='drive')hud(run,route(run.van,run.target));
    else{
      const body=screen.querySelector('.sheet .content');
      if(body)body.addEventListener('scroll',syncScrollCue,{passive:true});
      requestAnimationFrame(syncScrollCue);
    }
    save();
  }
  screen.scrollTop=0;
  lastFrame=performance.now();
  render(.016);
}

function audioButton(){
  $('audio').innerHTML=`<button data-do="audio" aria-label="${sound.muted?'Enable sound':'Mute'}">${icon(sound.muted?'mute':'sound',19)}</button>`;
}

function action(id){
  sound.unlock();
  if(id==='audio'){sound.toggle();audioButton();return}
  if(id!=='send')sound.play('click');
  switch(id){
    case 'new':
      if(stored && !confirm('Start over with a new decade? This replaces your saved driving career.'))return;
      previous=null;career=newCareer(crypto.getRandomValues(new Uint32Array(1))[0]);
      newTrip();show('brief');break;
    case 'continue':
      if(!stored)return;
      career=stored.career;previous=stored.previous;
      newTrip(stored.trip);show(stored.phase);break;
    case 'drive':
      sound.play('start');show('drive');break;
    case 'pause':
      if(phase==='drive')show('pause');break;
    case 'resume':
      if(phase==='pause')show('drive');break;
    case 'title': save();show('title');break;
    case 'camera':
      if(phase==='drive'){
        career.chase=run.chase=!run.chase;
        scene.snap=true;
        feedback(run.chase?'Chase view  ·  Turns follow your van':'Overhead view  ·  North is up','sent');
        save();render(.016);
      }
      break;
    case 'favor':
      if(phase==='drive'&&run.acceptFavor()){
        feedback('Detour accepted','sent');save();
      }
      break;
    case 'send':
      if(phase==='drive'&&!run.send())feedback('No van available','sent');
      break;
    case 'next':
      show(career.index===6?'end':'choose');break;
    case 'rewind':
      previous=career;career=rewind(career);sound.play('rewind');newTrip();show('choose');break;
  }
}

function press(dir) {
  if(phase!=='drive')return;
  sound.unlock();
  run.steer(run.chase?(dir+run.van.dir)%4:dir);
  hud(run,route(run.van,run.target));
}
function pedal(key,value){
  if(phase!=='drive')return;
  held[key]=value;
  document.querySelector('[data-hold="'+key+'"]').classList.toggle('active',value);
}

function inputs(){
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    if(b.dataset.do)action(b.dataset.do);
    else if(b.dataset.choice&&phase==='choose'&&choose(career,b.dataset.choice)){
      sound.play('choose');newTrip();show('brief');
    }else if(b.dataset.dir&&e.detail===0)press(+b.dataset.dir);
  });
  let swipe=null;
  document.addEventListener('pointerdown',e=>{
    if(phase!=='drive')return;
    const b=e.target.closest('button');
    if(!b){swipe=[e.clientX,e.clientY,e.pointerId];return}
    if(b.dataset.dir)press(+b.dataset.dir);
    if(b.dataset.hold){b.setPointerCapture(e.pointerId);pedal(b.dataset.hold,true)}
  });
  document.addEventListener('pointermove',e=>{
    if(!swipe||e.pointerId!==swipe[2])return;
    const dx=e.clientX-swipe[0],dy=e.clientY-swipe[1];
    if(Math.hypot(dx,dy)<25)return;
    press(Math.abs(dx)>Math.abs(dy)?(dx>0?1:3):(dy>0?2:0));swipe=null;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(event,e=>{
    if(swipe?.[2]===e.pointerId)swipe=null;
    const k=e.target.closest?.('[data-hold]')?.dataset.hold;
    if(k)pedal(k,false);
  });
  const arrows={KeyW:0,ArrowUp:0,KeyD:1,ArrowRight:1,KeyS:2,ArrowDown:2,KeyA:3,ArrowLeft:3};
  const pedals={Space:'boost',ShiftLeft:'brake',ShiftRight:'brake'};
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Escape'&&!e.repeat){
      if(phase==='drive')action('pause');else if(phase==='pause')action('resume');
    }
    if(phase!=='drive')return;
    if(e.code in arrows||e.code in pedals||e.code==='KeyF')e.preventDefault();
    if(e.repeat)return;
    if(e.code in arrows)press(arrows[e.code]);
    if(e.code in pedals)pedal(pedals[e.code],true);
    if(e.code==='KeyC')action('camera');
    if(e.code==='KeyR'&&run.favor?.status==='offered')action('favor');
    if(e.code==='KeyF'&&run.fleet.length)action('send');
  });
  window.addEventListener('keyup',e=>{if(e.code in pedals)pedal(pedals[e.code],false)});
  const pause=()=>{if(phase==='drive')show('pause')};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('blur',pause);
  window.addEventListener('pagehide',save);
  window.addEventListener('resize',()=>{scene.resize();syncScrollCue();render(0)});
}

function advance(dt) {
  if(phase!=='drive')return;
  const before=run.stats.delivered;
  run.tick(dt,held);
  if(run.timer<=0){
    settle(career,run.stats);sound.play('finish');show('settle');return;
  }
  const tick=Math.ceil(run.timer);
  if(tick<=5&&tick!==lastTick){sound.play('tick');lastTick=tick}
  if(before!==run.stats.delivered||run.time-lastSave>=3){save();lastSave=run.time}
}

function render(dt) {
  const nav=phase==='drive'||phase==='pause'?route(run.van,run.target):null;
  if(phase==='drive')hud(run,nav);
  scene.draw(dt,run,nav,phase);
}

let nextPaint=0;
function frame(now){
  const dt=Math.max(0,Math.min(.25,(now-lastFrame)*.001));
  lastFrame=now;
  advance(dt);
  const driving=phase==='drive';
  sound.update(dt,{speed:driving?run.van.speed:0,boost:driving&&run.boosting,driving,
    paused:phase==='pause',era:phase==='title'?0:career.index/6,urgent:driving&&run.timer<15});
  if(driving||phase==='title'&&now>=nextPaint){
    render(dt);nextPaint=now+33;
  }
  requestAnimationFrame(frame);
}

async function boot(){
  await loadShiftModels();
  scene=new ShiftScene($('world'));
  inputs();audioButton();show('title');
  window.__shift={
    phase:()=>phase,career:()=>career,run:()=>run,
    advance(seconds){
      for(let t=Math.min(180,seconds);t>0&&phase==='drive';t-=.2)advance(Math.min(t,.2));
      lastFrame=performance.now();render(.016);
    },
  };
  requestAnimationFrame(frame);
}
boot().catch(e=>{
  console.error(e);
  screen.innerHTML='<div class="loading"><strong>Couldn’t start the van</strong> Check that WebGL 2 is available, then reload.</div>';
});
