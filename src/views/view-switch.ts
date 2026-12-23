// =============================================================================
//  views/view-switch.ts  -  CHANGING BETWEEN THE VIEWS
// =============================================================================
//  WHAT THIS MODULE DOES
//    - the row of view buttons at the top, the cards on the start page, and
//      the V key
//    - moves borrowed menus and sliders into the open view, and back
//    - full screen (F), and hiding all menus for filming (H)
//    - the Settings button, which opens the control panel in the other views
//
//  The open view is written in the page address (".../#engineering"), so a reload
//  keeps it and a link can open a view directly.
// =============================================================================

import type { ScreenView, ViewId } from './view';
import { VIEW_IDS, stepView, viewFromAddress } from './index';

/** Moves page elements somewhere else, and remembers where they belong. */
export class Borrower {
  private borrowed: { element: Element; place: Comment }[] = [];

  /** Fill every data-borrow slot inside `root` with the control it names (with the label around it, unless data-bare is set). */
  borrowFor(root: ParentNode): void {
    for (const slot of root.querySelectorAll<HTMLElement>('[data-borrow]')) {
      const control = document.getElementById(slot.dataset.borrow!);
      if (!control) throw new Error(`data-borrow="${slot.dataset.borrow}": index.html has no element with that id.`);
      const element = 'bare' in slot.dataset ? control : (control.closest('label') ?? control);
      const place = document.createComment('borrowed by a view');
      element.replaceWith(place);
      slot.append(element);
      this.borrowed.push({ element, place });
    }
  }

  returnAll(): void {
    for (const { element, place } of this.borrowed.reverse()) place.replaceWith(element);
    this.borrowed = [];
  }
}

export class ViewSwitch {
  private readonly views: ScreenView[];
  private readonly onChange: (view: ScreenView) => void;
  private readonly borrower = new Borrower();
  private readonly buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-view-button]')];
  private readonly toast = document.getElementById('toast') as HTMLElement;
  private readonly settingsButton = document.getElementById('settings-button') as HTMLButtonElement;
  private toastTimer = 0;
  private locked = false;
  current: ScreenView;

  /** @param onChange  called after every change, also for the first view */
  constructor(views: ScreenView[], onChange: (view: ScreenView) => void) {
    this.views = views;
    this.onChange = onChange;
    this.current = this.find(viewFromAddress(location.hash));

    for (const button of this.buttons) {
      button.addEventListener('click', () => {
        this.open(button.dataset.viewButton as ViewId);
        button.blur(); // so that Space and the letter keys go back to the instrument
      });
    }
    this.onClick('settings-button', () => this.showSettings(!document.body.classList.contains('settings-open')));
    this.onClick('hide-menus-button', () => this.toggleMenus());
    this.onClick('full-screen-button', () => this.toggleFullScreen());
    window.addEventListener('hashchange', () => this.open(viewFromAddress(location.hash)));
  }

  /** Show the first view. Call once, when everything else is ready. */
  begin(): void {
    this.show(this.current);
  }

  open(id: ViewId): void {
    if (id === this.current.id) return this.writeAddress();
    if (this.locked) {
      this.say('Finish or stop the test first. Then you can change the view.');
      return this.writeAddress();
    }
    this.show(this.find(id));
  }

  /** The V key. */
  step(step: 1 | -1): void {
    this.open(stepView(this.current.id, step));
  }

  /** While a test runs the view stays, so that the instructions cannot disappear halfway. */
  setLocked(locked: boolean): void {
    this.locked = locked;
  }

  /** The H key: everything but the view itself disappears. */
  toggleMenus(): void {
    const hidden = document.body.classList.toggle('menus-hidden');
    if (hidden) this.say('Menus hidden. Press H to bring them back.');
    else this.toast.hidden = true;
  }

  /** The F key. */
  toggleFullScreen(): void {
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    if (!change) this.say('This browser cannot fill the screen from here. Use its own View menu.');
    change?.catch(() => this.say('The browser did not allow full screen.'));
  }

  private show(view: ScreenView): void {
    this.borrower.returnAll();
    this.current = view;
    document.body.dataset.view = view.id;
    this.showSettings(false);
    for (const root of document.querySelectorAll(`.in-${view.id}`)) this.borrower.borrowFor(root);
    for (const button of this.buttons) button.setAttribute('aria-pressed', String(button.dataset.viewButton === view.id));
    this.writeAddress();
    this.onChange(view);
  }

  private showSettings(open: boolean): void {
    document.body.classList.toggle('settings-open', open);
    this.settingsButton.setAttribute('aria-expanded', String(open));
  }

  private writeAddress(): void {
    const plain = location.pathname + location.search;
    history.replaceState(null, '', this.current.id === VIEW_IDS[0] ? plain : `${plain}#${this.current.id}`);
  }

  private find(id: ViewId): ScreenView {
    return this.views.find((view) => view.id === id)!;
  }

  private onClick(id: string, action: () => void): void {
    const button = document.getElementById(id) as HTMLButtonElement;
    button.addEventListener('click', () => {
      action();
      button.blur();
    });
  }

  /** A short message at the bottom of the screen. */
  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.hidden = true), 4000);
  }
}
