// =============================================================================
//  report.mjs  -  "npm run report": MAKE THE REPORT ON A RECORDING (v0.9.2)
// =============================================================================
//  WHAT THIS DOES
//    Finds your newest recording, sees which test made it, runs the matching
//    report from analysis/python/, and opens the picture (on a Mac). You need
//    no file names, and you stay in the same folder as for "npm run dev".
//
//  HOW TO USE IT   (in Terminal, in the fingertip-synth folder)
//      npm run report                 the newest recording
//      npm run report rom             the newest range of motion test
//                                     (also: tapping, rhythm, independence, tremor)
//      npm run report all             every test recording, one after another
//      npm run report ~/Downloads/fingertip_20261221_101500     this one
//
//  WHERE IT LOOKS
//    Your Downloads folder and analysis/sessions/.
//
//  WHICH PYTHON IT USES
//    The first one that has numpy, pandas and matplotlib: an active virtual
//    environment, analysis/python/.venv, then python3 and python.
// =============================================================================

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const projectFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const pythonFolder = path.join(projectFolder, 'analysis', 'python');

/** Which script reports on which test, and the end of the picture's name. */
export const REPORTS = {
  rom: { script: 'range_of_motion.py', picture: '_rom_report.png', name: 'range of motion' },
  tapping: { script: 'tapping.py', picture: '_tapping_report.png', name: 'finger tapping' },
  rhythm: { script: 'rhythm.py', picture: '_rhythm_report.png', name: 'rhythm' },
  independence: { script: 'independence.py', picture: '_independence_report.png', name: 'finger independence' },
  tremor: { script: 'tremor.py', picture: '_tremor_report.png', name: 'tremor' },
  play: { script: 'quick_look.py', picture: '_quick_look.png', name: 'free playing' },
};

/** Which test made a recording, from its info file ('play' = none). */
export function testOf(meta) {
  const test = meta?.measurement?.test;
  if (test && REPORTS[test]) return test;
  if (meta?.measurement?.protocol?.id === 'hand-range-of-motion') return 'rom'; // before 0.9
  return 'play';
}

/** Every complete recording in these folders, newest first: { base, test, startedAt }. */
export function findRecordings(folders) {
  const found = [];
  for (const folder of folders) {
    let names;
    try {
      names = fs.readdirSync(folder);
    } catch {
      continue; // no such folder, or not allowed to look
    }
    for (const name of names) {
      if (!name.startsWith('fingertip_') || !name.endsWith('_meta.json')) continue;
      const base = path.join(folder, name.slice(0, -'_meta.json'.length));
      if (!fs.existsSync(`${base}_frames.csv`)) continue; // half a recording
      try {
        const meta = JSON.parse(fs.readFileSync(`${base}_meta.json`, 'utf8'));
        found.push({ base, test: testOf(meta), startedAt: meta?.session?.startedAt ?? '' });
      } catch {
        console.warn(`Skipped a damaged info file: ${name}`);
      }
    }
  }
  return found.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The beginning that a recording's two file names share, from any of the three ways to write it. */
export function baseOf(text) {
  const home = text.startsWith('~/') ? path.join(os.homedir(), text.slice(2)) : text;
  return path.resolve(home.replace(/_(frames\.csv|meta\.json)$/, ''));
}

/** A Python that can run the reports, or null. */
export function findPython() {
  const inFolder = (folder) => [path.join(folder, 'bin', 'python'), path.join(folder, 'Scripts', 'python.exe')];
  const candidates = [
    ...(process.env.VIRTUAL_ENV ? inFolder(process.env.VIRTUAL_ENV) : []),
    ...inFolder(path.join(pythonFolder, '.venv')),
    'python3',
    'python',
    '/usr/local/bin/python3',
    '/opt/homebrew/bin/python3',
  ];
  return candidates.find((python) => spawnSync(python, ['-c', 'import numpy, pandas, matplotlib'], { stdio: 'ignore' }).status === 0) ?? null;
}

function main(argument) {
  const folders = [path.join(os.homedir(), 'Downloads'), path.join(projectFolder, 'analysis', 'sessions')];

  // ----- Which recordings? -------------------------------------------------------
  let chosen;
  if (argument && argument !== 'all' && !REPORTS[argument]) {
    const base = baseOf(argument);
    if (!fs.existsSync(`${base}_meta.json`) || !fs.existsSync(`${base}_frames.csv`)) {
      console.error(`No recording found at ${base}\nIt needs two files: ..._frames.csv and ..._meta.json.`);
      return 1;
    }
    chosen = [{ base, test: testOf(JSON.parse(fs.readFileSync(`${base}_meta.json`, 'utf8'))) }];
  } else {
    const all = findRecordings(folders);
    if (argument === 'all') chosen = all.filter((r) => r.test !== 'play').reverse(); // oldest first, newest at the bottom
    else chosen = all.filter((r) => !argument || r.test === argument).slice(0, 1);
    if (!chosen.length) {
      console.error(`No ${argument && argument !== 'all' ? `${REPORTS[argument].name} ` : ''}recording found in:\n  ${folders.join('\n  ')}`);
      return 1;
    }
  }

  // ----- Which Python? -------------------------------------------------------------
  const python = findPython();
  if (!python) {
    console.error('No Python with numpy, pandas and matplotlib was found. Install them once with:\n  python3 -m pip install numpy pandas matplotlib');
    return 1;
  }

  // ----- Run ---------------------------------------------------------------------------
  let failed = 0;
  for (const { base, test } of chosen) {
    const report = REPORTS[test];
    console.log(`\n===== ${path.basename(base)}: ${report.name} =====\n`);
    const run = spawnSync(python, [path.join(pythonFolder, report.script), base], { stdio: 'inherit' });
    if (run.status !== 0) {
      failed += 1;
      continue;
    }
    const picture = base + report.picture;
    if (chosen.length === 1 && process.platform === 'darwin' && fs.existsSync(picture)) spawnSync('open', [picture]);
  }
  return failed ? 1 : 0;
}

// Run only when started from the command line, not when the tests import it.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv[2]);
}
