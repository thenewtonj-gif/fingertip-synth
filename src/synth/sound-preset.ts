// =============================================================================
//  synth/sound-preset.ts  -  WHAT A SOUND PRESET LOOKS LIKE
// =============================================================================
//  A sound preset is a small bundle of numbers that describes ONE sound: the
//  raw tone, how notes start and fade, how bright it can get, and how much
//  room is around it. The ready-made presets live in settings/sounds/.
//
//  To make a new sound, use the Sound maker in the app (v0.4), or copy one of
//  those files and change the numbers. Nothing in this file needs to change.
// =============================================================================

export type SoundPreset = {
  /** Short name used in settings files, e.g. 'soft-keys'. */
  id: string;
  /** Name shown in the app's menu. */
  name: string;
  /** One line about the sound, shown under the menu. */
  description: string;

  // ----- 1. THE RAW TONE (the oscillator) ------------------------------------
  /**
   * The basic wave shape, from pure to buzzy:
   *   'sine'      pure, flute-like
   *   'triangle'  soft, mellow
   *   'square'    hollow, clarinet-like
   *   'sawtooth'  bright, brassy or string-like
   */
  wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
  /**
   * How many copies of the wave sound together, slightly out of tune with
   * each other. 1 = a single clean wave. 3 = thicker, like a small ensemble.
   */
  unison: number;
  /** How far apart the copies are tuned, in cents (100 cents = one half step). */
  unisonSpreadCents: number;

  // ----- 2. HOW A NOTE STARTS AND FADES (the envelope) -----------------------
  envelope: {
    /** Seconds to fade IN when a note starts. 0.005 = instant click-free, 0.3 = slow swell. */
    attack: number;
    /** Seconds to settle from the initial peak down to the sustain level. */
    decay: number;
    /** Loudness (0..1) held while the finger stays up. 0 = the note dies away by itself. */
    sustain: number;
    /** Seconds to fade OUT after the finger comes down. */
    release: number;
  };

  // ----- 3. BRIGHTNESS (the filter) ------------------------------------------
  filter: {
    /** Filter opening in hertz when the brightness control is at 0 (dull). */
    darkHz: number;
    /** Filter opening in hertz when the brightness control is at 1 (bright). */
    brightHz: number;
    /** How much the filter "rings" at its edge. 0.7 = neutral, 4 = nasal, 10 = whistling. */
    resonance: number;
  };

  // ----- 4. MOVEMENT ----------------------------------------------------------
  /** Seconds for the pitch to slide when a note glides to a new pitch. */
  glideSeconds: number;
  vibrato: {
    /** Wobbles per second. */
    rateHz: number;
    /** Size of the wobble, in cents, when the vibrato control is at 1. */
    maxCents: number;
  };

  // ----- 5. ROOM --------------------------------------------------------------
  reverb: {
    /** How long the room rings, in seconds. */
    seconds: number;
    /** Share of room sound (0..1) when the reverb control is at 1. */
    maxMix: number;
  };

  // ----- 6. OVERALL LEVEL -----------------------------------------------------
  /**
   * Loudness of this preset in decibels (0 = full, -6 = half as strong).
   * Buzzy waves sound louder than pure ones, so each preset carries its own
   * trim to keep presets evenly loud.
   */
  volumeDb: number;

  // ----- 7. RECORDED INSTRUMENT (optional, new in v0.4) ---------------------
  /**
   * Leave out for a synth sound. Give it to play RECORDINGS of a real
   * instrument instead of the wave above. The files are
   * public/samples/<instrument>/<note>.mp3, e.g. public/samples/piano/C4.mp3
   * ("Cs4" = C sharp 4). The nearest recording is re-pitched for every note.
   *
   * With samples, the wave, copies, decay, held level and vibrato are not
   * used: the recording itself decides how the note sounds and how long it
   * rings. Attack (fade in), release (fade out), brightness, room and level
   * still work.
   */
  samples?: {
    /** Folder name inside public/samples/, e.g. 'piano'. */
    instrument: string;
    /** The recorded notes, as file names without ".mp3": ['C3', 'Ds3', 'Fs3', ...]. */
    notes: string[];
  };
};

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  A preset can only describe what the engine can do. To give presets a new
//  ability, add a field here AND the code that uses it in synth/engine.ts:
//    [ ] A second oscillator, tuned an octave or a fifth away.
//    [ ] A filter envelope: brightness that opens at the start of each note.
//    [ ] Its own effects: chorus, echo, tremolo.
//    [x] A sample set (recorded piano notes) instead of an oscillator (v0.4).
// =============================================================================
