// =============================================================================
//  tests/history-script.test.ts  -  CHECKS FOR "npm run history" (v0.11)
// =============================================================================
//  Only how the typed words are read. The measuring and comparing is checked by
//  analysis/python/make_example_history.py ("npm run history example").
//  (Left out of the type check in tsconfig.json: it uses Node, not the browser.)
// =============================================================================

import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pythonArguments, readArguments } from '../scripts/history.mjs';

describe('npm run history', () => {
  it('tells the ID, older names and folders apart', () => {
    expect(readArguments(['P001', 'Alex N', '~/clinic', '/data/x'])).toEqual({ who: 'P001', names: ['Alex N'], folders: [join(homedir(), 'clinic'), '/data/x'] });
    expect(readArguments([])).toEqual({ who: '', names: [], folders: [] });
  });

  it('starts history.py with them', () => {
    expect(pythonArguments({ who: 'P001', names: ['Alex'], folders: ['/x'] }, '/d', '/s')).toEqual(['--who=P001', '--folder=/d', '--everywhere=/s', '--everywhere=/x', '--also-name=Alex']);
    expect(pythonArguments(readArguments([]), '/d', '/s')).toEqual(['--folder=/d', '--everywhere=/s']);
  });
});
