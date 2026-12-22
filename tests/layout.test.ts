// =============================================================================
//  tests/layout.test.ts  -  CHECKS FOR THE ON-SCREEN KEYBOARD
// =============================================================================

import { describe, expect, it } from 'vitest';
import { buildLayout } from '../src/music/layout';
import type { LayoutSettings } from '../src/music/layout';
import { LAYOUTS, findLayout } from '../src/settings/layouts';

const doubleRank = findLayout('double-rank');
const singleRow = findLayout('single-row');
const chromatic = findLayout('chromatic-grid');

/** The centre of a cell, as a screen position. */
function centreOf(cell: { x0: number; x1: number; y0: number; y1: number }): { x: number; y: number } {
  return { x: (cell.x0 + cell.x1) / 2, y: (cell.y0 + cell.y1) / 2 };
}

describe('double rank layout', () => {
  const layout = buildLayout(doubleRank, 'C', 'major');

  it('has two ranks of fifteen notes', () => {
    expect(layout.cells.length).toBe(2);
    expect(layout.cells[0].length).toBe(15);
    expect(layout.cells[1].length).toBe(15);
  });

  it('runs the bottom rank up the C major scale from C3', () => {
    expect(layout.cells[0].map((c) => c.label)).toEqual([
      'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5',
    ]);
  });

  it('puts the top rank a fifth above the bottom rank', () => {
    expect(layout.cells[1].map((c) => c.label)).toEqual([
      'G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5',
    ]);
  });

  it('marks the key notes', () => {
    const tonics = layout.cells[0].filter((c) => c.isTonic).map((c) => c.label);
    expect(tonics).toEqual(['C3', 'C4', 'C5']);
  });

  it('draws rank 0 at the BOTTOM of the screen', () => {
    expect(layout.cells[0][0].y0).toBeGreaterThan(layout.cells[1][0].y0);
  });

  it('tiles its area exactly, with no gaps and no overlaps', () => {
    const { left, right, top, bottom } = doubleRank.area;
    const row = layout.cells[0];
    expect(row[0].x0).toBeCloseTo(left, 12);
    expect(row[row.length - 1].x1).toBeCloseTo(right, 12);
    for (let i = 1; i < row.length; i++) expect(row[i].x0).toBeCloseTo(row[i - 1].x1, 12);
    expect(layout.cells[1][0].y0).toBeCloseTo(top, 12);
    expect(layout.cells[0][0].y1).toBeCloseTo(bottom, 12);
    expect(layout.cells[1][0].y1).toBeCloseTo(layout.cells[0][0].y0, 12);
  });

  it('finds the cell under a point', () => {
    for (const row of layout.cells) {
      for (const cell of row) {
        const { x, y } = centreOf(cell);
        expect(layout.cellAt(x, y)).toBe(cell);
      }
    }
  });

  it('snaps points outside the keyboard to the nearest cell', () => {
    expect(layout.cellAt(-0.5, 0.99).label).toBe('C3'); // far left, bottom
    expect(layout.cellAt(1.5, 0.01).label).toBe('G5'); // far right, top
  });

  it('changes key by rebuilding: D major starts on D3 and has F# and C#', () => {
    const inD = buildLayout(doubleRank, 'D', 'major');
    expect(inD.cells[0].slice(0, 8).map((c) => c.label)).toEqual(['D3', 'E3', 'F#3', 'G3', 'A3', 'B3', 'C#4', 'D4']);
    expect(inD.cells[1][0].label).toBe('A3');
  });

  it('keeps the ranks a fifth apart in a five-note scale too', () => {
    const penta = buildLayout(doubleRank, 'C', 'pentatonic');
    expect(penta.cells[0].slice(0, 6).map((c) => c.label)).toEqual(['C3', 'D3', 'E3', 'G3', 'A3', 'C4']);
    expect(penta.cells[1][0].label).toBe('G3');
    for (let column = 0; column < 15; column++) {
      const gap = penta.cells[1][column].midi - penta.cells[0][column].midi;
      // In a pentatonic scale "a fifth up" lands on a fifth or, for one note, a sixth.
      expect(gap === 7 || gap === 8).toBe(true);
    }
  });
});

describe('stickiness', () => {
  const layout = buildLayout(doubleRank, 'C', 'major');
  const cell = layout.cells[0][5];
  const neighbour = layout.cells[0][6];
  const width = cell.x1 - cell.x0;
  const y = centreOf(cell).y;

  it('holds on to the current cell just past its border', () => {
    const justPast = cell.x1 + width * 0.1; // 10% into the neighbour, stickiness is 20%
    expect(layout.cellAt(justPast, y)).toBe(neighbour); // without memory: the neighbour
    expect(layout.cellAt(justPast, y, cell)).toBe(cell); // with memory: stays put
  });

  it('lets go once the point is clearly inside the neighbour', () => {
    const wellPast = cell.x1 + width * 0.3;
    expect(layout.cellAt(wellPast, y, cell)).toBe(neighbour);
  });

  it('is sticky between the two ranks as well', () => {
    const height = cell.y1 - cell.y0;
    const above = layout.cells[1][5];
    const x = centreOf(cell).x;
    expect(layout.cellAt(x, cell.y0 - height * 0.1, cell)).toBe(cell);
    expect(layout.cellAt(x, cell.y0 - height * 0.3, cell)).toBe(above);
  });
});

describe('single row layout', () => {
  it('has one rank that fills the whole height of the play area', () => {
    const layout = buildLayout(singleRow, 'C', 'major');
    expect(layout.cells.length).toBe(1);
    expect(layout.cells[0][0].y0).toBeCloseTo(singleRow.area.top, 12);
    expect(layout.cells[0][0].y1).toBeCloseTo(singleRow.area.bottom, 12);
  });

  it('can be given more or fewer notes across', () => {
    const narrow: LayoutSettings = { ...singleRow, columns: 8 };
    const layout = buildLayout(narrow, 'C', 'major');
    expect(layout.cells[0].map((c) => c.label)).toEqual(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4']);
  });
});

describe('chromatic grid', () => {
  const layout = buildLayout(chromatic, 'C', 'major');

  it('holds every half step, whatever scale is chosen', () => {
    const row = layout.cells[0];
    for (let i = 1; i < row.length; i++) expect(row[i].midi - row[i - 1].midi).toBe(1);
  });

  it('puts the top rank exactly seven half steps up, so chord shapes never change', () => {
    for (let column = 0; column < layout.cells[0].length; column++) {
      expect(layout.cells[1][column].midi - layout.cells[0][column].midi).toBe(7);
    }
  });

  it('still knows which notes belong to the chosen scale (for dimming the others)', () => {
    const inScale = layout.cells[0].slice(0, 12).filter((c) => c.inScale).map((c) => c.label);
    expect(inScale).toEqual(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3']);
  });
});

describe('the ready-made layouts', () => {
  it('all have unique ids and sensible numbers', () => {
    expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(LAYOUTS.length);
    for (const layout of LAYOUTS) {
      expect(layout.ranks).toBeGreaterThanOrEqual(1);
      expect(layout.columns).toBeGreaterThanOrEqual(1);
      expect(layout.area.left).toBeLessThan(layout.area.right);
      expect(layout.area.top).toBeLessThan(layout.area.bottom);
      expect(layout.stickiness).toBeGreaterThanOrEqual(0);
      expect(layout.stickiness).toBeLessThan(0.5);
      expect(() => buildLayout(layout, 'C', 'major')).not.toThrow();
    }
  });

  it('complains about a layout id that does not exist', () => {
    expect(() => findLayout('no-such-layout')).toThrow();
  });
});
