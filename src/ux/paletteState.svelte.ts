import { completions, type Completion, type Target } from './commands';

/**
 * Keyboard state of the slash-command palette that opens under a command line. Whoever owns the input forwards
 * its keydowns to `handle` first: arrows move the highlight, Tab fills the input, Enter runs the highlighted
 * command, Escape clears.
 */
export class Palette {
  index = $state(0);
  readonly #text: () => string;
  readonly #targets: () => Target[];

  constructor(text: () => string, targets: () => Target[]) {
    this.#text = text;
    this.#targets = targets;
  }

  get items(): Completion[] {
    return completions(this.#text(), this.#targets());
  }
  get open(): boolean {
    return this.items.length > 0;
  }
  get selected(): Completion | undefined {
    return this.items[Math.min(this.index, this.items.length - 1)];
  }

  /** True when the key was the palette's. */
  handle(e: KeyboardEvent, o: { fill: (insert: string) => void; run: (insert: string) => void; clear: () => void }): boolean {
    const n = this.items.length;
    if (n === 0 || e.isComposing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      this.index = (Math.min(this.index, n - 1) + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    } else if (e.key === 'Tab' && this.selected) {
      o.fill(this.selected.insert);
    } else if (e.key === 'Enter' && this.selected) {
      o.run(this.selected.insert);
    } else if (e.key === 'Escape') {
      o.clear();
    } else {
      return false;
    }
    e.preventDefault();
    return true;
  }
}
