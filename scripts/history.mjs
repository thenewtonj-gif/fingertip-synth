// =============================================================================
//  history.mjs  -  "npm run history": ONE PERSON'S TESTS OVER TIME (v0.11)
// =============================================================================
//  WHAT THIS DOES
//    Runs analysis/python/history.py on your recordings and opens the picture
//    (on a Mac). The measuring and comparing is explained in that file.
//
//  HOW TO USE IT   (in Terminal, in the fingertip-synth folder)
//      npm run history                    who is there? (runs at once if only one)
//      npm run history P001               the history of patient P001
//      npm run history P001 Alex         also use older recordings without a
//                                         patient ID that carry the name Alex
//      npm run history P001 no-name       also use recordings with neither
//      npm run history P001 ~/my-folder   look in this folder too
//      npm run history example            a made-up patient, to see how it looks
//
//  WHERE IT LOOKS
//    Your Downloads folder and analysis/sessions/ (with its sub-folders).
//
//  WHERE THE RESULTS GO
//    Downloads/fingertip-history/<ID>/, outside this folder, so they are still
//    there when you replace the app with a newer version.
// =============================================================================

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findPython, projectFolder, pythonFolder } from './report.mjs';

/** Sort what was typed into: whose history, further names, further folders. */
export function readArguments(words) {
  const result = { who: '', names: [], folders: [] };
  for (const word of words) {
    if (/^(~|\.{1,2})?[/\\]/.test(word) || /^[A-Za-z]:[/\\]/.test(word)) {
      result.folders.push(word.startsWith('~') ? path.join(os.homedir(), word.slice(1)) : path.resolve(word));
    } else if (!result.who) result.who = word;
    else result.names.push(word);
  }
  return result;
}

/** What history.py is started with. */
export function pythonArguments({ who, names, folders }, downloads, sessions) {
  return [
    ...(who ? [`--who=${who}`] : []),
    `--folder=${downloads}`,
    `--everywhere=${sessions}`,
    ...folders.map((folder) => `--everywhere=${folder}`),
    ...names.map((name) => `--also-name=${name}`),
  ];
}

function openPicture(picture) {
  if (process.platform === 'darwin' && fs.existsSync(picture)) spawnSync('open', [picture]);
}

function main(words) {
  const python = findPython();
  if (!python) {
    console.error('No Python with numpy, pandas and matplotlib was found. Install them once with:\n  python3 -m pip install numpy pandas matplotlib');
    return 1;
  }
  if (words.length === 1 && words[0] === 'example') {
    const run = spawnSync(python, [path.join(pythonFolder, 'make_example_history.py')], { stdio: 'inherit' });
    openPicture(path.join(projectFolder, 'analysis', 'example_history', 'history_report.png'));
    return run.status ?? 1;
  }
  const wanted = readArguments(words);
  for (const folder of wanted.folders) {
    if (!fs.existsSync(folder)) {
      console.error(`There is no folder ${folder}`);
      return 1;
    }
  }
  const downloads = path.join(os.homedir(), 'Downloads');
  const sessions = path.join(projectFolder, 'analysis', 'sessions');
  const started = Date.now();
  const run = spawnSync(python, [path.join(pythonFolder, 'history.py'), ...pythonArguments(wanted, downloads, sessions)], { stdio: 'inherit' });
  if (run.status !== 0) return run.status ?? 1;

  // Open the picture that was just made (none after a plain list of people).
  const results = path.join(downloads, 'fingertip-history');
  if (fs.existsSync(results)) {
    for (const person of fs.readdirSync(results)) {
      const picture = path.join(results, person, 'history_report.png');
      if (fs.existsSync(picture) && fs.statSync(picture).mtimeMs >= started - 1000) openPicture(picture);
    }
  }
  return 0;
}

// Run only when started from the command line, not when the tests import it.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
