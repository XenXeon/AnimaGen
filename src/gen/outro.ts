// End screens and channel profiles. A channel profile (name, logo, handles, call to action)
// is saved once in ~/.animagen/channels and reused for every video. The generator adds an
// end-screen scene from it: logo, name, a pulsing subscribe/follow button, the handles of
// each platform, the presenter waving, and on landscape videos two empty "watch next"
// slots where YouTube's end-screen elements go (YouTube shows them in the last 5-20 s).
import type { Layer } from '../schema/types.js';
import type { Builder } from './recipes.js';

export const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'x', 'facebook', 'linkedin', 'twitch', 'threads', 'website', 'email'] as const;
export type Platform = typeof PLATFORMS[number];

export interface ChannelProfile {
  name: string;
  tagline?: string;
  /** Logo: an absolute file in the library, or an asset id once in a project. */
  logo?: string;
  links?: { platform: Platform; handle: string }[];
  /** The call to action on the button ("Subscribe", "Follow", "Visit our site"…). */
  cta?: string;
  /** What the voice says at the end (default: a thank-you with the call to action). */
  outroLine?: string;
  /** Leave room for YouTube's "watch next" end-screen elements on landscape videos. */
  watchNext?: boolean;
  /** Seconds the end screen lasts (5-20; YouTube needs at least 5). */
  seconds?: number;
}

/** The sentence the voice says over the end screen. */
export function outroLine(p: ChannelProfile, portrait: boolean): string {
  if (p.outroLine?.trim()) return p.outroLine.trim();
  const cta = (p.cta ?? (portrait ? 'Follow' : 'Subscribe')).toLowerCase();
  return `Thanks for watching! ${cta.charAt(0).toUpperCase() + cta.slice(1)} to ${p.name} for more.`;
}

// ---- the end-screen scene ------------------------------------------------------------------
const BRAND: Record<Platform, { bg: string; glyph: string; label: string }> = {
  youtube: { bg: '#ff0033', glyph: 'play', label: 'YouTube' }, tiktok: { bg: '#111111', glyph: 'note', label: 'TikTok' },
  instagram: { bg: '#d62976', glyph: 'cam', label: 'Instagram' }, x: { bg: '#111111', glyph: 'X', label: 'X' },
  facebook: { bg: '#1877f2', glyph: 'f', label: 'Facebook' }, linkedin: { bg: '#0a66c2', glyph: 'in', label: 'LinkedIn' },
  twitch: { bg: '#9146ff', glyph: 'chat', label: 'Twitch' }, threads: { bg: '#111111', glyph: '@', label: 'Threads' },
  website: { bg: '#2e3a59', glyph: 'globe', label: 'Website' }, email: { bg: '#2e3a59', glyph: 'mail', label: 'Email' },
};

/** A small platform badge (simple drawn glyphs, no downloaded logos). */
function badge(id: string, platform: Platform, size: number): Layer {
  const b = BRAND[platform];
  const s = size, k = s / 100;
  const glyph: Layer[] = [];
  const P = (d: string, o: Record<string, string | number> = {}): Layer => ({ id: `${id}_${glyph.length}`, type: 'path', props: { d, fill: '#ffffff', ...o } });
  switch (b.glyph) {
    case 'play': glyph.push(P(`M${-14 * k},${-18 * k} L${22 * k},0 L${-14 * k},${18 * k} Z`)); break;
    case 'cam': glyph.push({ id: `${id}_c0`, type: 'rect', props: { w: 56 * k, h: 56 * k, radius: 16 * k, fill: 'none', stroke: '#ffffff', strokeWidth: 7 * k } }, { id: `${id}_c1`, type: 'ellipse', props: { w: 26 * k, h: 26 * k, fill: 'none', stroke: '#ffffff', strokeWidth: 7 * k } }); break;
    case 'note': glyph.push(P(`M${4 * k},${-28 * k} L${14 * k},${-28 * k} C${16 * k},${-16 * k} ${24 * k},${-12 * k} ${30 * k},${-12 * k} L${30 * k},${-2 * k} C${22 * k},${-2 * k} ${17 * k},${-6 * k} ${14 * k},${-10 * k} L${14 * k},${12 * k} A${15 * k},${15 * k} 0 1 1 ${4 * k},${-2 * k} L${4 * k},${8 * k} A${6 * k},${6 * k} 0 1 0 ${4 * k},${12 * k} Z`)); break;
    case 'globe': glyph.push({ id: `${id}_g0`, type: 'ellipse', props: { w: 52 * k, h: 52 * k, fill: 'none', stroke: '#ffffff', strokeWidth: 6 * k } }, { id: `${id}_g1`, type: 'ellipse', props: { w: 22 * k, h: 52 * k, fill: 'none', stroke: '#ffffff', strokeWidth: 5 * k } }, P(`M${-26 * k},0 L${26 * k},0`, { fill: 'none', stroke: '#ffffff', strokeWidth: 5 * k })); break;
    case 'mail': glyph.push({ id: `${id}_m0`, type: 'rect', props: { w: 56 * k, h: 40 * k, radius: 6 * k, fill: 'none', stroke: '#ffffff', strokeWidth: 6 * k } }, P(`M${-26 * k},${-16 * k} L0,${4 * k} L${26 * k},${-16 * k}`, { fill: 'none', stroke: '#ffffff', strokeWidth: 6 * k })); break;
    case 'chat': glyph.push(P(`M${-24 * k},${-26 * k} L${26 * k},${-26 * k} L${26 * k},${10 * k} L${8 * k},${26 * k} L${-6 * k},${26 * k} L${-6 * k},${14 * k} L${-24 * k},${14 * k} Z`, { fill: 'none', stroke: '#ffffff', strokeWidth: 6 * k })); break;
    default: glyph.push({ id: `${id}_t`, type: 'text', props: { text: b.glyph, size: Math.round(54 * k), weight: 800, color: '#ffffff', align: 'center', y: Math.round(2 * k) } });
  }
  return { id, type: 'group', props: {}, children: [{ id: `${id}_bg`, type: 'rect', props: { w: s, h: s, radius: s * 0.24, fill: b.bg } }, ...glyph] };
}

/** The end-screen recipe (called by buildScene for the outro scene). */
export function outro(b: Builder, p: ChannelProfile, o: { presenter: boolean }) {
  const { W, H } = b.c;
  const portrait = b.portrait, U = b.U;
  const watch = !portrait && p.watchNext !== false;
  const colX = portrait ? 0 : watch ? -W * 0.3 : o.presenter ? -W * 0.18 : 0;
  const colW = portrait ? W * 0.84 : W * 0.34;
  const top = -H / 2 + H * b.c.safe[0];
  const links = (p.links ?? []).slice(0, 6);
  // Compact when there are many handles, so everything stays inside the safe area.
  const dense = portrait ? o.presenter && links.length > 2 : links.length > 3;
  let y = portrait ? top + H * (o.presenter ? 0.03 : 0.1) : -H * (dense ? 0.33 : 0.27);
  const colOff = portrait ? W * 0.21 : watch ? W * 0.082 : W * 0.16, colTxt = portrait ? W * 0.3 : watch ? W * 0.115 : W * 0.25;
  const at0 = 6;
  // Logo (or a monogram when there is none).
  const logoSize = Math.round(U * (portrait ? (o.presenter ? 0.17 : 0.24) : dense ? 0.17 : 0.22));
  const logoY = y + logoSize / 2;
  const lid = b.id('logo');
  if (p.logo) b.layers.push({ id: lid, type: 'image', asset: p.logo, anchor: 'center', props: { x: Math.round(colX), y: Math.round(logoY), w: logoSize, h: logoSize } });
  else b.layers.push({ id: lid, type: 'group', anchor: 'center', props: { x: Math.round(colX), y: Math.round(logoY) }, children: [
    { id: `${lid}_c`, type: 'ellipse', props: { w: logoSize, h: logoSize, fill: '{color.accent}' } },
    { id: `${lid}_t`, type: 'text', props: { text: p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), size: Math.round(logoSize * 0.42), weight: 800, color: '#ffffff', align: 'center' } },
  ] });
  b.motion('enter.scaleSettle', lid, at0, { fromScale: 0.5 });
  y += logoSize + U * 0.05;
  const name = b.text('chn', p.name, colX, y, U * (portrait ? 0.07 : 0.062), { weight: 800, maxWidth: colW });
  b.motion('enter.maskUp', name, at0 + 8);
  y += U * 0.06;
  if (p.tagline) { const t = b.text('tag', p.tagline, colX, y, U * 0.032, { color: '{color.muted}', maxWidth: colW }); b.motion('enter.slide', t, at0 + 14); y += U * 0.06; }
  // The call-to-action button, pulsing twice.
  const cta = p.cta ?? (portrait ? 'Follow' : 'Subscribe');
  const bw = Math.round(Math.max(U * 0.3, cta.length * U * 0.032 + U * 0.1)), bh = Math.round(U * 0.085);
  const btn = b.id('cta');
  b.layers.push({ id: btn, type: 'group', anchor: 'center', props: { x: Math.round(colX), y: Math.round(y + bh / 2) }, children: [
    { id: `${btn}_bg`, type: 'rect', props: { w: bw, h: bh, radius: bh / 2, fill: '#d4002b' } },
    { id: `${btn}_t`, type: 'text', props: { text: cta, size: Math.round(bh * 0.42), weight: 800, color: '#ffffff', align: 'center' } },
  ] });
  b.motion('enter.popIn', btn, at0 + 18);
  b.motion('accent.pop', btn, at0 + 48);
  b.motion('accent.pop', btn, at0 + 96);
  y += bh + U * 0.06;
  // Handles, one row each (two columns on wide frames when there are many).
  const rowH = U * 0.062, bs = Math.round(rowH * 0.82);
  const cols = dense ? 2 : 1;
  links.forEach((l, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const cx = colX + (cols === 2 ? (c ? 1 : -1) * colOff : 0) - U * (cols === 2 ? 0.1 : 0.13);
    const cy = y + r * rowH * 1.15;
    const bid = b.id(`lk${i}`);
    b.layers.push({ ...badge(bid, l.platform, bs), anchor: 'center', props: { x: Math.round(cx), y: Math.round(cy) } });
    const t = b.text(`lkt${i}`, l.handle, cx + bs * 0.75, cy, U * (cols === 2 ? 0.028 : 0.034), { weight: 650, align: 'left', maxWidth: cols === 2 ? colTxt : W * 0.32 });
    b.motion('enter.popIn', bid, at0 + 26 + i * 4);
    b.motion('enter.slide', t, at0 + 28 + i * 4);
  });
  // "Watch next" slots where YouTube's end-screen elements go.
  if (watch) {
    const sw = Math.round(W * 0.3), sh = Math.round((sw * 9) / 16);
    [-1, 1].forEach((k, i) => {
      const sid = b.id(`slot${i}`);
      b.layers.push({ id: sid, type: 'rect', anchor: 'center', props: { x: Math.round(W * 0.2), y: Math.round(k * sh * 0.58 - H * 0.04), w: sw, h: sh, radius: Math.round(U * 0.02), fill: '{color.card}', stroke: '{color.line}', strokeWidth: 3, opacity: 0.85 } });
      b.motion('enter.scaleSettle', sid, at0 + 10 + i * 6, { fromScale: 0.85 });
    });
    const wt = b.text('wn', 'Watch next', W * 0.2, -H * 0.04 - sh * 1.15 - U * 0.02, U * 0.034, { weight: 700, color: '{color.muted}' });
    b.motion('enter.slide', wt, at0 + 8);
  }
}

