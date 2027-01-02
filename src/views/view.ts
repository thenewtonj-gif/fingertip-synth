// =============================================================================
//  views/view.ts  -  WHAT A SCREEN VIEW IS (i1.02)
// =============================================================================
//  WHAT A VIEW IS
//    The same instrument with a different screen around it: Standard,
//    Musician, Medical and Engineering. A view chooses what is drawn and where the
//    controls sit. It never changes the notes, the tests or the recordings.
//
//  HOW A VIEW IS MADE (three small parts)
//    1. Its page elements, in index.html, inside an element with class "in-<id>".
//    2. Its looks, in views/views.css. The page body carries data-view="<id>".
//    3. An object of the type ScreenView below, listed in views/index.ts. It
//       is told about every camera frame (a "Moment") and fills in the page.
//
//    Menus and sliders are not made twice. A view lists the ones it wants with
//    <div data-borrow="mapping-select"></div>; the real control moves there
//    while the view is open and moves back afterwards (views/view-switch.ts).
// =============================================================================

import type { HandFrame } from '../types';
import type { KeyName, ScaleName } from '../music/theory';
import type { BandView } from '../synth/band';
import type { Listening } from '../synth/engine';
import type { TestView } from '../measure/guided-test';
import type { TestChoice } from '../ui/controls';
import type { VisualSettings } from '../visuals/overlay';

export type ViewId = 'standard' | 'musician' | 'medical' | 'engineering';

/** Everything a view can show about the present moment. Made by main.ts for every camera frame. */
export type Moment = {
  frame: HandFrame;
  key: KeyName;
  scale: ScaleName;
  /** The drums and the looper, or null before they exist. */
  band: BandView | null;
  framesPerSecond: number;
  /** How long the tracker takes per picture, in ms. */
  trackingMs: number;
  /** The test that is running, if any. */
  running: TestChoice | 'tremor' | null;
  /** The instructions to show: of a test, or of the setup check. */
  banner: { of: 'test' | 'setup'; view: TestView } | null;
  /** Measure the brightness of the camera picture, 0..255 (takes a moment: not for every frame). */
  brightness(): number | null;
  /** The chord of the chord sequence, while one is in use (i1.09). */
  sequenceChord?: string;
  /** The sound being heard now: its wave and its spectrum. */
  listen(): Listening | null;
};

export interface ScreenView {
  readonly id: ViewId;
  readonly name: string;
  /** Drawing choices this view makes itself. Everything else follows the check boxes. */
  visuals?(running: Moment['running']): Partial<VisualSettings>;
  /** May the hands make music now? (Leave out for yes.) */
  playsMusic?(running: Moment['running']): boolean;
  /** true = the view shows the test instructions itself, so they are not drawn on the picture. */
  readonly showsInstructions?: boolean;
  /** Draw on the camera picture, under the fingertips. */
  drawOnPicture?(ctx: CanvasRenderingContext2D, moment: Moment): void;
  /** Called for every camera frame while the view is open. */
  onFrame?(moment: Moment): void;
  /** Something about the recordings or the person changed, or the view was just opened. */
  refresh?(): void;
}
