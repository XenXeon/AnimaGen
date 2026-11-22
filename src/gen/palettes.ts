// Colour palettes for generated videos (DTCG tokens). Graphics reference these
// tokens ({color.accent}, {color.cell}, ...) so switching palette recolours everything.

export interface Palette { id: string; name: string; dark: boolean; colors: Record<string, string>; bgGradient: [string, string] }

const base = (c: Record<string, string>) => c;

export const PALETTES: Record<string, Palette> = {
  vivid: {
    id: 'vivid', name: 'Vivid night (explainer classic)', dark: true, bgGradient: ['#16235a', '#0b1233'],
    colors: base({
      bg: '#0f1a45', bg2: '#1c2c6e', fg: '#f6f4ff', muted: '#a9b0d6', line: '#2f3f86', card: '#1a2760',
      accent: '#ff5a6e', accent2: '#ffc93c', accent3: '#3ee0d0', accent4: '#9d7bff', accent5: '#7ddc5b',
      skin: '#f3b58f', cell: '#f9d9e4', nucleus: '#b55bc9', pathogen: '#ff5a6e', ink: '#0b1233',
    }),
  },
  sunset: {
    id: 'sunset', name: 'Warm sunset', dark: true, bgGradient: ['#3b1d4a', '#1c0f2b'],
    colors: base({
      bg: '#2a1638', bg2: '#4a2457', fg: '#fff4ea', muted: '#d2b3c9', line: '#5c3569', card: '#3a1f4a',
      accent: '#ff6b57', accent2: '#ffb547', accent3: '#56d6c0', accent4: '#c58cff', accent5: '#9fd65a',
      skin: '#f2b28c', cell: '#ffe0d6', nucleus: '#b0498f', pathogen: '#ff6b57', ink: '#1c0f2b',
    }),
  },
  clean: {
    id: 'clean', name: 'Clean light', dark: false, bgGradient: ['#f7f4ee', '#ebe5da'],
    colors: base({
      bg: '#f4f0e8', bg2: '#e6dfd2', fg: '#1d1b2f', muted: '#6c6880', line: '#d3cbbd', card: '#ffffff',
      accent: '#ef4f3c', accent2: '#f4a922', accent3: '#1aa79a', accent4: '#6a55d8', accent5: '#4caf50',
      skin: '#e9a984', cell: '#ffd6df', nucleus: '#9b3fb5', pathogen: '#ef4f3c', ink: '#1d1b2f',
    }),
  },
  neon: {
    id: 'neon', name: 'Neon tech', dark: true, bgGradient: ['#08121d', '#03070c'],
    colors: base({
      bg: '#060d16', bg2: '#0c1e2e', fg: '#e8fbff', muted: '#7fa5b5', line: '#16384c', card: '#0b1a27',
      accent: '#ff3d81', accent2: '#ffe14d', accent3: '#21f0ff', accent4: '#8a6dff', accent5: '#4dff9a',
      skin: '#f0b892', cell: '#c9f6ff', nucleus: '#8a6dff', pathogen: '#ff3d81', ink: '#03070c',
    }),
  },
};

export function paletteTokens(id: string): Record<string, unknown> {
  const p = PALETTES[id] ?? PALETTES.vivid;
  const color: Record<string, unknown> = { $type: 'color' };
  for (const [k, v] of Object.entries(p.colors)) color[k] = { $value: v };
  return { color };
}
