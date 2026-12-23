// =============================================================================
//  views/index.ts  -  THE LIST OF VIEWS
// =============================================================================
//  The order here is the order of the buttons and of the V key.
//  To add a view, see views/view.ts.
// =============================================================================

import type { ViewId } from './view';

export const VIEW_IDS: readonly ViewId[] = ['standard', 'musician', 'medical', 'larp'];

/** The view named in the address (".../#larp"). Without one, Standard. */
export function viewFromAddress(hash: string): ViewId {
  const name = hash.replace(/^#/, '').toLowerCase();
  return VIEW_IDS.find((id) => id === name) ?? 'standard';
}

/** The next view (or the previous one, with step -1), round and round. */
export function stepView(from: ViewId, step: 1 | -1): ViewId {
  return VIEW_IDS[(VIEW_IDS.indexOf(from) + step + VIEW_IDS.length) % VIEW_IDS.length];
}
