// notion-tempo/midi.ts  -  sends beats to Notion as presses of middle C.
//
// Notion 6's manual (chapter 4, MIDI keyboard defaults): middle C to G above it
// tap the NTempo beat. Its MIDI preferences reserve channel 1 for NTempo.

const MIDDLE_C = 60;
const NOTE_ON = 0x90; //   channel 1
const NOTE_OFF = 0x80;
const PRESS_MS = 80;

export class MidiLink {
  private access: MIDIAccess;
  chosen: MIDIOutput | null = null;

  private constructor(access: MIDIAccess, onChange: () => void) {
    this.access = access;
    this.pick();
    access.onstatechange = () => {
      this.pick();
      onChange();
    };
  }

  static async open(onChange: () => void): Promise<MidiLink> {
    if (!navigator.requestMIDIAccess) throw new Error('This browser cannot send MIDI. Open this file in Google Chrome.');
    return new MidiLink(await navigator.requestMIDIAccess(), onChange);
  }

  get outputs(): MIDIOutput[] {
    return [...this.access.outputs.values()].filter((o) => o.state === 'connected');
  }

  choose(id: string): void {
    this.chosen = this.outputs.find((o) => o.id === id) ?? null;
  }

  /** Keep the current port if it is still there, otherwise prefer the Mac's IAC port. */
  private pick(): void {
    const outputs = this.outputs;
    this.chosen = outputs.find((o) => o.id === this.chosen?.id) ?? outputs.find((o) => /IAC/i.test(o.name ?? '')) ?? outputs[0] ?? null;
  }

  /** Press and release middle C. The same loudness every time, so gestures change only the tempo. */
  beat(): boolean {
    if (!this.chosen) return false;
    this.chosen.send([NOTE_ON, MIDDLE_C, 90]);
    this.chosen.send([NOTE_OFF, MIDDLE_C, 0], performance.now() + PRESS_MS);
    return true;
  }
}
