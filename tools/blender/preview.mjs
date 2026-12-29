// Pack the production build into a file that can be opened without a server.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(process.argv[2] || join(root, 'shots/blender/AfterSight-Blender.html'));
assert.match(output, /\.html$/i, 'Expected an HTML destination');
const dist = join(root, 'dist');
const read = path => readFileSync(join(dist, path));
const data = (path, type) => 'data:' + type + ';base64,' + read(path).toString('base64');

// A change to Vite's emitted code should fail before replacing a working preview.
function replace(text, pattern, make, expected = 1) {
  let count = 0;
  const result = text.replace(pattern, (...args) => {
    count++;
    return make(...args);
  });
  assert.equal(count, expected, 'Unexpected number of matches for ' + pattern);
  return result;
}

let html = read('index.html').toString().replace('href="./last-human-shift/"', 'href="The-Last-Human-Shift.html"');
html = replace(html, /<link rel="manifest"[^>]*>/g, () => '');
html = replace(html, /href="(assets\/brand\/[^"]+)"/g, (_, file) =>
  'href="' + data(file, file.endsWith('.ico') ? 'image/x-icon' : 'image/png') + '"', 3);
html = replace(html, /<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, file) => {
  const css = replace(read(file).toString(), /url\((?:\.\/)?([\w.-]+\.woff2)\)/g,
    (_, font) => 'url(' + data('assets/' + font, 'font/woff2') + ')', 2);
  assert.doesNotMatch(css, /url\((?!data:)|<\/style/i);
  return '<style>' + css + '</style>';
});

const types = { art: 'image/webp', models: 'model/gltf-binary', audio: 'audio/mpeg' };
const paths = /new URL\(`assets\/(art|models|audio)\/\$\{([\w$]+)\}(\.glb|\.webp)?`,document\.baseURI\)(\.href)?/g;
html = replace(html, /<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, file) => {
  const seen = new Set();
  const script = replace(read(file).toString(), paths, (_, folder, key, suffix, href) => {
    assert.ok(!seen.has(folder), 'Duplicate asset loader for ' + folder);
    seen.add(folder);
    const base = 'assets/' + folder + '/';
    const files = readdirSync(join(dist, base)).filter(name => name.endsWith(suffix || '.mp3')).sort();
    assert.ok(files.length, 'Missing assets in ' + base);
    const table = Object.fromEntries(files.map(name => [name, data(base + name, types[folder])]));
    const lookup = '(' + JSON.stringify(table) + ')[' + key + (suffix ? '+' + JSON.stringify(suffix) : '') + ']';
    return href ? lookup : 'new URL(' + lookup + ')';
  }, Object.keys(types).length);
  assert.doesNotMatch(script, /<\/script/i);
  return '<script type="module">' + script + '</script>';
});
assert.doesNotMatch(html, /<(?:link|script|img)\b[^>]*\b(?:src|href)="(?!data:)/i);
mkdirSync(dirname(output), { recursive: true });
const temp = output + '.' + process.pid + '.tmp';
writeFileSync(temp, html);
renameSync(temp, output);
console.log('Wrote', output, Buffer.byteLength(html), 'bytes');
await import('../shift/preview.mjs');
