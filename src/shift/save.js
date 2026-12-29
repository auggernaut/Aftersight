import { ShiftRun, stops } from './drive.js';
import { chapter, newCareer } from './story.js';

// Separate from the mayor's save, including in the offline file. Keep the last
// complete run as a comparison when a player returns to the severance offer.
export const SAVE_KEY='aftersight.shift.career.v1';
const phases=['brief','drive','pause','settle','choose','end'];

export function readSave() {
  try {
    const v=JSON.parse(localStorage.getItem(SAVE_KEY));
    if(!v || !phases.includes(v.phase))return null;
    const c=v.career;
    if(!Number.isInteger(c?.index)||c.index<0||c.index>6||!Number.isFinite(c.cash)||
      !Array.isArray(c.decisions)||!Array.isArray(c.results)||!c.world||!chapter(c))return null;
    if(v.phase==='drive')v.phase='pause';
    return v;
  }catch{return null}
}

export function saveGame(career,phase,run,previous) {
  if(!phases.includes(phase))return false;
  try{
    const trip=(phase==='drive'||phase==='pause')?{...run,rng:null,signal:null}:null;
    const save={career,phase,trip,previous};
    localStorage.setItem(SAVE_KEY,JSON.stringify(save));
    return true;
  }catch{return false}
}

export function restoreRun(career,signal,trip=null){
  const run=new ShiftRun(career.seed,career.index,chapter(career),signal);
  if(trip&&trip.index===career.index&&trip.van&&stops[trip.target?.id]&&trip.timer>0){
    // Resume at the same random draw and restore canonical stop references.
    const {rng,signal:callback,chapter:mission,...values}=trip;
    while(run.draws<Math.min(20000,values.draws))run.rng();
    Object.assign(run,values);
    run.target=stops[run.target.id];
    for(const f of run.fleet)if(f.target)f.target=stops[f.target.id];
  }
  return run;
}

export function rewind(c) {
  const first=c.results[0];
  if(!first)return null;
  const start=newCareer(c.seed);
  start.world=structuredClone(c.world);
  start.results.push(structuredClone(first));
  start.cash+=first.delta;
  start.trust+=first.trustDelta;
  if(c.chase!=null)start.chase=c.chase;
  return start;
}
