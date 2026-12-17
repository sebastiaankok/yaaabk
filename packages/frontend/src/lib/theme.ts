/** The four official Catppuccin flavours, in light-to-dark order. */
export const THEME_FLAVORS = [
  {
    id: 'latte',
    label: 'Latte',
    appearance: 'light',
    description: 'Light, soft and warm.',
  },
  {
    id: 'frappe',
    label: 'Frappé',
    appearance: 'dark',
    description: 'Dark, muted and cozy.',
  },
  {
    id: 'macchiato',
    label: 'Macchiato',
    appearance: 'dark',
    description: 'Dark, medium contrast.',
  },
  {
    id: 'mocha',
    label: 'Mocha',
    appearance: 'dark',
    description: 'Dark, deep and vivid.',
  },
] as const;

export type ThemeFlavor = (typeof THEME_FLAVORS)[number]['id'];
export type ThemeAppearance = (typeof THEME_FLAVORS)[number]['appearance'];

export const THEME_STORAGE_KEY = 'yaaabk.theme';

export function isThemeFlavor(value: unknown): value is ThemeFlavor {
  return typeof value === 'string' && THEME_FLAVORS.some((flavor) => flavor.id === value);
}

export function themeAppearance(flavor: ThemeFlavor): ThemeAppearance {
  return flavor === 'latte' ? 'light' : 'dark';
}

/** Latte for a light system, Mocha for a dark one. */
export function systemThemeFlavor(prefersDark: boolean): ThemeFlavor {
  return prefersDark ? 'mocha' : 'latte';
}

/** A saved choice wins; otherwise follow the system preference. */
export function resolveThemeFlavor(
  stored: string | null | undefined,
  prefersDark: boolean,
): ThemeFlavor {
  return isThemeFlavor(stored) ? stored : systemThemeFlavor(prefersDark);
}

/**
 * Applies a flavour to the document root. Tailwind's `dark:` variant keys off
 * the `.dark` class, while the palette is selected by `data-theme`.
 */
export function applyThemeFlavor(
  flavor: ThemeFlavor,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset.theme = flavor;
  root.classList.toggle('dark', themeAppearance(flavor) === 'dark');
}
