// Pack the same production game into a local, offline playable file.
import {readFileSync, writeFileSync, renameSync, mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {shiftModels} from '../../src/shift/scene.js';

const dist = new URL('../../dist/last-human-shift/',import.meta.url);
const read = path=>readFileSync(new URL(path,dist));
const dest = new URL('../../shots/blender/',import.meta.url);
mkdirSync(dest,{recursive:true});
const models=Object.fromEntries(shiftModels.map(name=>[name,read('../assets/models/'+name+'.glb').toString('base64')]));
let html=read('index.html').toString()
  .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/,(_,file)=>'<style>'+read(file)+'</style>')
  .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/,(_,file)=>
    '<script type="module">window.shiftModels='+JSON.stringify(models)+';'+read(file)+'</script>');
assert(!html.includes('crossorigin')&&html.includes('window.shiftModels='));
const file = new URL('The-Last-Human-Shift.html',dest);
// Another browser can be opening the last build while this one is packed.
const temp = new URL(file.href+'.'+process.pid+'.tmp');
writeFileSync(temp,html);
renameSync(temp,file);
console.log('Wrote',file.pathname,Buffer.byteLength(html),'bytes');
