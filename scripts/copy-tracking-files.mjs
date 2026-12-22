// =============================================================================
//  copy-tracking-files.mjs
// =============================================================================
//  WHAT THIS DOES
//    The hand tracker (MediaPipe) needs two engine files next to the web page:
//    a small loader (.js) and the engine itself (.wasm). "npm install" puts
//    them deep inside node_modules, where the browser cannot reach them.
//    This script copies them into public/mediapipe/wasm/, which the browser
//    can reach.
//
//  WHEN IT RUNS
//    Automatically, every time you run "npm install" (see "postinstall" in
//    package.json). You can also run it by hand:  node scripts/copy-tracking-files.mjs
//
//  It also checks that the hand model file is in place and tells you where to
//  get it if it is missing.
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The project folder (one level up from this scripts/ folder).
const projectFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Where the files come from and where they go.
const from = path.join(projectFolder, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const to = path.join(projectFolder, 'public', 'mediapipe', 'wasm');

// Only these two files are needed for hand tracking. (The package ships
// several more for other tasks; leaving them out saves about 50 MB.)
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

if (!fs.existsSync(from)) {
  // This happens if the tracking library is not installed yet.
  console.warn('[copy-tracking-files] MediaPipe is not installed yet. Run "npm install" first.');
  process.exit(0);
}

fs.mkdirSync(to, { recursive: true });
for (const file of files) {
  fs.copyFileSync(path.join(from, file), path.join(to, file));
}
console.log(`[copy-tracking-files] Copied ${files.length} tracking engine files to public/mediapipe/wasm/`);

// The hand model itself (what the tracker has "learned") is a separate file.
const model = path.join(projectFolder, 'public', 'models', 'hand_landmarker.task');
if (!fs.existsSync(model)) {
  console.warn(
    [
      '[copy-tracking-files] The hand model is missing: public/models/hand_landmarker.task',
      '  Download it (about 8 MB) from:',
      '  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      '  and save it in the public/models/ folder.',
    ].join('\n'),
  );
}
