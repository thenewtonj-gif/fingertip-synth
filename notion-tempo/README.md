# Conduct Notion (small test)

One hand in front of the webcam conducts the tempo of a score in PreSonus Notion 6.
Each downward stroke sends middle C on MIDI channel 1, which taps one beat in Notion's NTempo mode.
It is separate from the synth and is not part of the published site.

- `node notion-tempo/build.mjs` packs everything into `dist-notion-tempo/conduct-notion.html`. Open it in Chrome.
- `npx vitest run --config notion-tempo/vitest.config.ts --root .` runs its tests.

| File | Job |
| --- | --- |
| `beat-detector.ts` | finds the beat in the hand's up-and-down movement |
| `midi.ts` | sends the beat to Notion |
| `main.ts`, `page.html` | the page, the hand tracker and the delay numbers |

The note and channel come from the Notion 6 user guide, chapter 4. Setup steps are on the page itself.
