// node tools/future-lab/build.mjs
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../../src/sim/engine.js';

const local = path => new URL(path, import.meta.url);
const read = path => readFile(local(path), 'utf8');
const embed = async path => (await readFile(local(path))).toString('base64');

// Take one genuine July 2026 snapshot. No game engine or storage in the HTML.
const game = new GameEngine();
game.save = () => {};
game.newGame(202603);
game.advanceOneMonth();
const pin = game.getPins().find(p => p.cardId === 'keystone_arrival');
if (!pin || !game.chooseOption('accept_as_is', pin.id)) throw new Error('Missing Keystone opening deal');
game.fastForward(3);
const start = {
  funds: Math.round(game.state.treasury * 1000),
  support: Math.round(game.state.forces.trust),
  population: game.state.population,
};
const app = await build({
  entryPoints: [fileURLToPath(local('app.mjs'))],
  define: { __VALLEY__: JSON.stringify(start) },
  format: 'iife', bundle: true, write: false, minify: true,
});

let style = await read('style.css');
for (const name of ['dm-sans', 'fraunces']) {
  const path = '../../node_modules/@fontsource-variable/' + name;
  const font = await embed(path + '/files/' + name + '-latin-wght-normal.woff2');
  const license = await read(path + '/LICENSE');
  style += '\n/* ' + license + ' */\n@font-face{font-family:' + name + ';font-weight:100 900;src:url(data:font/woff2;base64,' + font + ') format("woff2")}';
}
const cover = await embed('../../public/assets/art/valley.webp');
const html = (await read('index.html'))
  .replace('/* style */', () => style.replace('valley.webp', 'data:image/webp;base64,' + cover))
  .replace('/* app */', () => app.outputFiles[0].text);
const out = local(process.argv.includes('--production')
  ? '../../dist/future-lab/index.html'
  : '../../shots/blender/AfterSight-Future-Lab.html');
await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, html);
console.log(fileURLToPath(out), start);
