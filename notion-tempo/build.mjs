// Packs the whole test into one html file that opens with a double-click.
//   node notion-tempo/build.mjs [where/to/write.html]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const target = path.resolve(process.argv[2] ?? path.join(root, 'dist-notion-tempo', 'conduct-notion.html'));

const result = await build({
  configFile: false,
  root: here,
  publicDir: false,
  logLevel: 'warn',
  build: { write: false, target: 'es2022', lib: { entry: path.join(here, 'main.ts'), formats: ['iife'], name: 'NotionTempo' } },
});
const code = [result].flat()[0].output.find((o) => o.type === 'chunk').code;

const wasm = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const packs = {
  loader: path.join(wasm, 'vision_wasm_internal.js'),
  wasm: path.join(wasm, 'vision_wasm_internal.wasm'),
  model: path.join(root, 'public/models/hand_landmarker.task'),
};
const packed = Object.entries(packs)
  .map(([name, file]) => `<script type="text/plain" id="pack-${name}">${zlib.gzipSync(fs.readFileSync(file), { level: 9 }).toString('base64')}</script>`)
  .join('\n');

// Functions as replacements: the code may contain "$&", which has a meaning in plain ones.
const html = fs
  .readFileSync(path.join(here, 'page.html'), 'utf8')
  .replace('<!--PACKS-->', () => packed)
  .replace('<!--CODE-->', () => code.replaceAll('</script', '<\\/script'));
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, html);
console.log(`${target}  ${(html.length / 1e6).toFixed(1)} MB`);
