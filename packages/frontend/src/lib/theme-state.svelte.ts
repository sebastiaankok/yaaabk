import {
  applyThemeFlavor,
  isThemeFlavor,
  resolveThemeFlavor,
  THEME_STORAGE_KEY,
  type ThemeFlavor,
} from './theme.js';

function readStoredFlavor(): ThemeFlavor | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeFlavor(stored) ? stored : null;
  } catch {
    return null;
  }
}

class ThemeState {
  current = $state<ThemeFlavor>('latte');
  #initialized = false;

  /** Syncs the client controller with the pre-paint theme from `app.html`. */
  init(): void {
    if (this.#initialized || typeof document === 'undefined') return;
    this.#initialized = true;

    const root = document.documentElement;
    const stored = readStoredFlavor();
    const fromDom = root.dataset.theme;
    const flavor =
      stored ??
      (isThemeFlavor(fromDom)
        ? fromDom
        : resolveThemeFlavor(null, window.matchMedia('(prefers-color-scheme: dark)').matches));
    this.current = flavor;
    applyThemeFlavor(flavor, root);
  }

  /** Applies a flavour immediately and remembers it for this browser. */
  set(flavor: ThemeFlavor): void {
    if (typeof document !== 'undefined') applyThemeFlavor(flavor);
    this.current = flavor;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, flavor);
    } catch {
      // Private mode or blocked storage: the flavour still applies for this page.
    }
  }
}

export const themeState = new ThemeState();
