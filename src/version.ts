// =============================================================================
//  version.ts  -  THE VERSION OF THE WEB APP
// =============================================================================
//  Raise this with every change that goes online: i1.00, i1.01, i1.02 ...
//  It shows on the start page and is saved in every recording.
//  (package.json has a version too, but npm only allows numbers like 1.0.0.)
// =============================================================================

export const APP_VERSION = 'i1.07';

/**
 * The name of the app: Caprice since i1.07, Fingertip Synth before. It is shown
 * at the top left, on the start page and in the browser's tab. index.html has it
 * too, for the moment before the code runs.
 *
 * The web address, the recordings' format name and the names under which the
 * browser keeps settings and recordings are still "fingertip-synth". Changing
 * those would make everything saved so far unreadable.
 */
export const APP_NAME = 'Caprice';
