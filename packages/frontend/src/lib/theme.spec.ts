import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  THEME_FLAVORS,
  THEME_STORAGE_KEY,
  applyThemeFlavor,
  isThemeFlavor,
  resolveThemeFlavor,
  systemThemeFlavor,
  themeAppearance,
  type ThemeFlavor,
} from './theme';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const css = read('../routes/layout.css');
const favicon = read('../lib/assets/favicon.svg');

const PALETTE_NAMES = [
  'rosewater',
  'flamingo',
  'pink',
  'mauve',
  'red',
  'maroon',
  'peach',
  'yellow',
  'green',
  'teal',
  'sky',
  'sapphire',
  'blue',
  'lavender',
  'text',
  'subtext1',
  'subtext0',
  'overlay2',
  'overlay1',
  'overlay0',
  'surface2',
  'surface1',
  'surface0',
  'base',
  'mantle',
  'crust',
] as const;

type PaletteName = (typeof PALETTE_NAMES)[number];

/** Official Catppuccin palette values, flavour by flavour. */
const CATPPUCCIN: Record<ThemeFlavor, Record<PaletteName, string>> = {
  latte: {
    rosewater: '#dc8a78',
    flamingo: '#dd7878',
    pink: '#ea76cb',
    mauve: '#8839ef',
    red: '#d20f39',
    maroon: '#e64553',
    peach: '#fe640b',
    yellow: '#df8e1d',
    green: '#40a02b',
    teal: '#179299',
    sky: '#04a5e5',
    sapphire: '#209fb5',
    blue: '#1e66f5',
    lavender: '#7287fd',
    text: '#4c4f69',
    subtext1: '#5c5f77',
    subtext0: '#6c6f85',
    overlay2: '#7c7f93',
    overlay1: '#8c8fa1',
    overlay0: '#9ca0b0',
    surface2: '#acb0be',
    surface1: '#bcc0cc',
    surface0: '#ccd0da',
    base: '#eff1f5',
    mantle: '#e6e9ef',
    crust: '#dce0e8',
  },
  frappe: {
    rosewater: '#f2d5cf',
    flamingo: '#eebebe',
    pink: '#f4b8e4',
    mauve: '#ca9ee6',
    red: '#e78284',
    maroon: '#ea999c',
    peach: '#ef9f76',
    yellow: '#e5c890',
    green: '#a6d189',
    teal: '#81c8be',
    sky: '#99d1db',
    sapphire: '#85c1dc',
    blue: '#8caaee',
    lavender: '#babbf1',
    text: '#c6d0f5',
    subtext1: '#b5bfe2',
    subtext0: '#a5adce',
    overlay2: '#949cbb',
    overlay1: '#838ba7',
    overlay0: '#737994',
    surface2: '#626880',
    surface1: '#51576d',
    surface0: '#414559',
    base: '#303446',
    mantle: '#292c3c',
    crust: '#232634',
  },
  macchiato: {
    rosewater: '#f4dbd6',
    flamingo: '#f0c6c6',
    pink: '#f5bde6',
    mauve: '#c6a0f6',
    red: '#ed8796',
    maroon: '#ee99a0',
    peach: '#f5a97f',
    yellow: '#eed49f',
    green: '#a6da95',
    teal: '#8bd5ca',
    sky: '#91d7e3',
    sapphire: '#7dc4e4',
    blue: '#8aadf4',
    lavender: '#b7bdf8',
    text: '#cad3f5',
    subtext1: '#b8c0e0',
    subtext0: '#a5adcb',
    overlay2: '#939ab7',
    overlay1: '#8087a2',
    overlay0: '#6e738d',
    surface2: '#5b6078',
    surface1: '#494d64',
    surface0: '#363a4f',
    base: '#24273a',
    mantle: '#1e2030',
    crust: '#181926',
  },
  mocha: {
    rosewater: '#f5e0dc',
    flamingo: '#f2cdcd',
    pink: '#f5c2e7',
    mauve: '#cba6f7',
    red: '#f38ba8',
    maroon: '#eba0ac',
    peach: '#fab387',
    yellow: '#f9e2af',
    green: '#a6e3a1',
    teal: '#94e2d5',
    sky: '#89dceb',
    sapphire: '#74c7ec',
    blue: '#89b4fa',
    lavender: '#b4befe',
    text: '#cdd6f4',
    subtext1: '#bac2de',
    subtext0: '#a6adc8',
    overlay2: '#9399b2',
    overlay1: '#7f849c',
    overlay0: '#6c7086',
    surface2: '#585b70',
    surface1: '#45475a',
    surface0: '#313244',
    base: '#1e1e2e',
    mantle: '#181825',
    crust: '#11111b',
  },
};

function block(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^${escaped}\\s*\\{([\\s\\S]*?)^\\}`, 'm').exec(source);
  if (match?.[1] === undefined) throw new Error(`missing CSS block ${selector}`);
  return match[1];
}

function declarations(source: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of source.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]!] = match[2]!.trim();
  }
  return tokens;
}

const rootTokens = declarations(block(css, ':root'));
const flavorDeclarations: Record<ThemeFlavor, Record<string, string>> = {
  latte: rootTokens,
  frappe: declarations(block(css, ":root[data-theme='frappe']")),
  macchiato: declarations(block(css, ":root[data-theme='macchiato']")),
  mocha: declarations(block(css, ":root[data-theme='mocha']")),
};
const flavorTokens: Record<ThemeFlavor, Record<string, string>> = {
  latte: rootTokens,
  frappe: { ...rootTokens, ...flavorDeclarations.frappe },
  macchiato: { ...rootTokens, ...flavorDeclarations.macchiato },
  mocha: { ...rootTokens, ...flavorDeclarations.mocha },
};

function mixHex(first: string, firstPercent: number, second: string): string {
  const channels = (hex: string) =>
    [0, 2, 4].map((offset) => Number.parseInt(hex.slice(1 + offset, 3 + offset), 16));
  const a = channels(first);
  const b = channels(second);
  return `#${a
    .map((channel, index) =>
      Math.round(channel * (firstPercent / 100) + b[index]! * (1 - firstPercent / 100))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Resolves `var()` chains and sRGB `color-mix()` into the final #rrggbb value. */
function resolveColor(name: string, tokens: Record<string, string>): string {
  const raw = tokens[name];
  if (raw === undefined) throw new Error(`missing token --${name}`);
  const value = raw.replace(/var\(--([a-z0-9-]+)\)/g, (_match, reference: string) =>
    resolveColor(reference, tokens),
  );
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  const mix = /^color-mix\(in srgb,\s*(#[0-9a-f]{6})\s+([\d.]+)%,\s*(#[0-9a-f]{6})\)$/i.exec(value);
  if (mix?.[1] !== undefined && mix[2] !== undefined && mix[3] !== undefined) {
    return mixHex(mix[1], Number(mix[2]), mix[3]);
  }
  throw new Error(`unsupported color value for --${name}: ${value}`);
}

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const channel = Number.parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

export function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter! + 0.05) / (darker! + 0.05);
}

const textPairs: Array<[string, string]> = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'surface-tint'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['link', 'background'],
  ['link', 'secondary'],
  ['destructive', 'background'],
  ['success', 'background'],
  ['warning', 'background'],
  ['foreground', 'surface-tint'],
  ['destructive', 'destructive-subtle'],
  ['success', 'success-subtle'],
  ['warning', 'warning-subtle'],
  ['info', 'info-subtle'],
  ['destructive-foreground', 'destructive'],
  ['success-foreground', 'success'],
  ['warning-foreground', 'warning'],
  ['foreground', 'secondary'],
  ['foreground', 'muted'],
  ['foreground', 'surface'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
];

const boundaryPairs: Array<[string, string]> = [
  ['input', 'background'],
  ['border', 'background'],
  ['ring', 'background'],
  ['primary', 'background'],
];

describe('Catppuccin design tokens', () => {
  it('defines every official palette entry once per flavour', () => {
    for (const flavor of THEME_FLAVORS.map((option) => option.id)) {
      const declarationsForFlavor = flavorDeclarations[flavor];
      for (const name of PALETTE_NAMES) {
        expect(declarationsForFlavor[`ctp-${name}`]?.toLowerCase(), `${flavor} --ctp-${name}`).toBe(
          CATPPUCCIN[flavor][name],
        );
      }
    }
  });

  it('uses light color-scheme for Latte and dark for the other flavours', () => {
    expect(block(css, ':root')).toMatch(/color-scheme:\s*light;/);
    for (const flavor of ['frappe', 'macchiato', 'mocha'] as const) {
      expect(block(css, `:root[data-theme='${flavor}']`)).toMatch(/color-scheme:\s*dark;/);
    }
  });

  it('maps semantic surfaces and data colours to the active palette', () => {
    for (const flavor of THEME_FLAVORS.map((option) => option.id)) {
      const tokens = flavorTokens[flavor];
      const palette = CATPPUCCIN[flavor];
      const color = (name: string) => resolveColor(name, tokens);
      expect(color('background')).toBe(palette.base);
      expect(color('foreground')).toBe(palette.text);
      expect(color('surface')).toBe(palette.mantle);
      expect(color('surface-tint')).toBe(palette.crust);
      expect(color('card')).toBe(palette.base);
      expect(color('popover')).toBe(palette.base);
      expect(color('muted')).toBe(palette.mantle);
      expect(color('muted-foreground')).toBe(palette.subtext1);
      expect(color('accent')).toBe(palette.surface0);
      expect(color('border')).toBe(palette.overlay2);
      expect(color('border-subtle')).toBe(palette.surface2);
      expect(color('input')).toBe(palette.overlay2);
      expect(color('ring')).toBe(palette.blue);
      expect(color('chart-1')).toBe(palette.blue);
      expect(color('chart-2')).toBe(palette.green);
      expect(color('chart-3')).toBe(palette.yellow);
      expect(color('chart-4')).toBe(palette.red);
      expect(color('chart-5')).toBe(palette.subtext0);
      expect(color('sidebar')).toBe(palette.mantle);
      expect(color('sidebar-border')).toBe(palette.surface1);
    }
  });

  it('uses Catppuccin Blue for primary fills and AA-safe text and link shades', () => {
    for (const flavor of THEME_FLAVORS.map((option) => option.id)) {
      const tokens = flavorTokens[flavor];
      const color = (name: string) => resolveColor(name, tokens);
      expect(color('primary')).toBe(CATPPUCCIN[flavor].blue);
      expect(color('primary-foreground')).toBe(
        flavor === 'latte' ? '#ffffff' : CATPPUCCIN[flavor].base,
      );
      expect(contrastRatio(color('link'), color('background'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  describe.each(THEME_FLAVORS.map((option) => option.id))('%s flavour', (flavor) => {
    const tokens = flavorTokens[flavor];
    const color = (name: string) => resolveColor(name, tokens);

    it('meets 4.5:1 AA body-text contrast for the semantic pairs', () => {
      const failures = textPairs.flatMap(([foreground, background]) => {
        const fg = color(foreground);
        const bg = color(background);
        const ratio = contrastRatio(fg, bg);
        return ratio >= 4.5
          ? []
          : [`${foreground} (${fg}) on ${background} (${bg}) is ${ratio.toFixed(2)}:1`];
      });
      expect(failures).toEqual([]);
    });

    it('meets 3:1 UI-boundary contrast', () => {
      const failures = boundaryPairs.flatMap(([foreground, background]) => {
        const fg = color(foreground);
        const bg = color(background);
        const ratio = contrastRatio(fg, bg);
        return ratio >= 3
          ? []
          : [`${foreground} (${fg}) on ${background} (${bg}) is ${ratio.toFixed(2)}:1`];
      });
      expect(failures).toEqual([]);
    });
  });

  it('defines the 8dp spacing rhythm, radius and elevation scale once in the theme layer', () => {
    expect(rootTokens['space-1']).toBe('8px');
    expect(rootTokens['space-2']).toBe('16px');
    expect(rootTokens['space-4']).toBe('32px');
    expect(rootTokens.radius).toBe('0.5rem');
    expect(rootTokens['elevation-1']).toContain('rgb');
    expect(rootTokens['elevation-overlay']).toContain('rgb');
  });

  it('uses Roboto for UI text and Roboto Mono for technical values instead of Geist', () => {
    expect(css).toContain("@import '@fontsource-variable/roboto';");
    expect(css).toContain("@import '@fontsource-variable/roboto-mono';");
    expect(css).not.toMatch(/geist/i);
    expect(rootTokens['font-sans']).toContain('Roboto');
    expect(rootTokens['font-mono']).toContain('Roboto Mono');
  });

  it('ships a Catppuccin Latte brand favicon instead of the stock Svelte logo', () => {
    expect(favicon).not.toMatch(/svelte/i);
    expect(favicon).toContain('#1E66F5');
    expect(favicon).toContain('#EFF1F5');
    expect(css).not.toMatch(/google blue|#1a73e8/i);
  });
});

describe('theme selection', () => {
  it('lists all four Catppuccin flavours with Latte as the only light one', () => {
    expect(THEME_FLAVORS.map((flavor) => flavor.id)).toEqual([
      'latte',
      'frappe',
      'macchiato',
      'mocha',
    ]);
    for (const flavor of THEME_FLAVORS) {
      expect(themeAppearance(flavor.id)).toBe(flavor.appearance);
    }
  });

  it('recognises only known flavour ids', () => {
    expect(isThemeFlavor('mocha')).toBe(true);
    expect(isThemeFlavor('dark')).toBe(false);
    expect(isThemeFlavor(null)).toBe(false);
  });

  it('prefers a saved flavour and otherwise follows the system preference', () => {
    expect(THEME_STORAGE_KEY).toBe('yaaabk.theme');
    expect(systemThemeFlavor(false)).toBe('latte');
    expect(systemThemeFlavor(true)).toBe('mocha');
    expect(resolveThemeFlavor('frappe', false)).toBe('frappe');
    expect(resolveThemeFlavor('nonsense', true)).toBe('mocha');
    expect(resolveThemeFlavor(null, false)).toBe('latte');
    expect(resolveThemeFlavor(undefined, true)).toBe('mocha');
  });

  it('applies data-theme and toggles the dark class on the document root', () => {
    const classes = new Set<string>();
    const root = {
      dataset: {} as DOMStringMap,
      classList: {
        toggle(name: string, force: boolean) {
          if (force) classes.add(name);
          else classes.delete(name);
        },
      },
    } as unknown as HTMLElement;

    applyThemeFlavor('mocha', root);
    expect(root.dataset.theme).toBe('mocha');
    expect(classes.has('dark')).toBe(true);

    applyThemeFlavor('latte', root);
    expect(root.dataset.theme).toBe('latte');
    expect(classes.has('dark')).toBe(false);
  });
});
