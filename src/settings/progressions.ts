// =============================================================================
//  settings/progressions.ts  -  READY-MADE CHORD SEQUENCES (i1.09)
// =============================================================================
//  They are written with numbers, so they work in every key. To add one, copy a
//  line. How chords are written: top of music/chord-sequence.ts.
// =============================================================================

export type Progression = { id: string; name: string; chords: string };

export const PROGRESSIONS: readonly Progression[] = [
  { id: 'pop', name: 'Pop (I V vi IV)', chords: 'I V vi IV' },
  { id: 'fifties', name: 'Fifties (I vi IV V)', chords: 'I vi IV V' },
  { id: 'canon', name: 'Canon', chords: 'I V vi iii IV I IV V' },
  { id: 'jazz', name: 'Jazz (ii V I)', chords: 'ii7 V7 Imaj7 x2' },
  { id: 'blues', name: '12-bar blues', chords: 'I7 x4 IV7 x2 I7 x2 V7 IV7 I7 V7' },
  { id: 'minor', name: 'Minor ballad', chords: 'i bVI bIII bVII' },
  { id: 'andalusian', name: 'Andalusian', chords: 'i bVII bVI V' },
];
