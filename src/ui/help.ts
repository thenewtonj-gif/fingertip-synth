// =============================================================================
//  ui/help.ts  -  THE HELP WINDOWS
// =============================================================================
//  The texts are in index.html (help-play and help-privacy). Any button with
//  data-help="play" opens the window with the id "help-play". To add a window,
//  add a <dialog id="help-..."> and a button; no code is needed.
// =============================================================================

export function setUpHelp(): void {
  for (const button of document.querySelectorAll<HTMLElement>('[data-help]')) {
    button.addEventListener('click', () => {
      button.blur(); // so that Space and the letter keys go back to the instrument afterwards
      document.querySelector<HTMLDialogElement>(`#help-${button.dataset.help}`)?.showModal();
    });
  }
  for (const button of document.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  }
  // Made for computers: say so on a small touch screen.
  const note = document.getElementById('phone-note');
  if (note) note.hidden = !window.matchMedia('(pointer: coarse) and (max-width: 1100px)').matches;
}
