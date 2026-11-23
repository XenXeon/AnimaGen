// A brand kit from a company's website, read on this machine: its colours (theme colour,
// CSS custom properties, the colours its stylesheets use most), its fonts, and its logo.
// The result becomes an AnimaGen palette, so a generated video can wear the brand.
import { rgbToLab, dE, labHex, type Lab } from '../reverse/color.js';

export interface BrandKit {
  url: string; name?: string;
  colors: { hex: string; role: 'bg' | 'fg' | 'accent'; uses: number }[];
  fonts: string[]; logo?: string; themeColor?: string;
  tokens: Record<string, unknown>;
  note?: string;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AnimaGen-brand/1.0';

async function get(url: string, max = 2_000_000): Promise<string> {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,text/css,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const t = await r.text();
  return t.slice(0, max);
}

function toRgb(c: string): [number, number, number] | null {
  c = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    if (h.length === 8 && parseInt(h.slice(6, 8), 16) < 128) return null; // mostly transparent
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(c);
  if (m) {
    if (m[4] && parseFloat(m[4]) < (m[4].endsWith('%') ? 50 : 0.5)) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return null;
}

export async function brandFromSite(input: string): Promise<BrandKit> {
  const url = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  const html = await get(url);
  const base = new URL(url);
  const abs = (h: string) => { if (!h) return ''; try { return new URL(h, base).href; } catch { return ''; } };
  // Stylesheets (first few, same site or common CDNs).
  const sheets = [...html.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => /href=["']([^"']+)["']/i.exec(m[0])?.[1]).filter(Boolean).map((h) => abs(h!)).slice(0, 6);
  let css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  for (const s of sheets) { try { css += '\n' + await get(s, 1_500_000); } catch { /* skip */ } }
  const inline = [...html.matchAll(/style=["']([^"']+)["']/gi)].map((m) => m[1]).join(';');
  const all = `${css}\n${inline}`;

  // Colours, weighted: CSS variables named like brand colours count more than one-off uses.
  const counts = new Map<string, number>();
  const bump = (c: string, w: number) => { const rgb = toRgb(c); if (!rgb) return; const k = labHex(rgbToLab(...rgb)); counts.set(k, (counts.get(k) ?? 0) + w); };
  for (const m of all.matchAll(/--[\w-]*(?:brand|primary|accent|secondary|main|color|colour)[\w-]*\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\))/gi)) bump(m[1], 6);
  for (const m of all.matchAll(/(?:background(?:-color)?|color|fill|border-color)\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\))/gi)) bump(m[1], 1);
  const theme = /<meta[^>]+name=["']theme-color["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ?? /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']theme-color["']/i.exec(html)?.[1];
  if (theme) bump(theme, 12);
  // Merge near-identical colours.
  const merged: { lab: Lab; uses: number }[] = [];
  for (const [hx, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    const rgb = toRgb(hx)!;
    const lab = rgbToLab(...rgb);
    const near = merged.find((m) => dE(m.lab, lab) < 8);
    if (near) near.uses += n; else merged.push({ lab, uses: n });
  }
  const chroma = (l: Lab) => Math.hypot(l[1], l[2]);
  const neutrals = merged.filter((m) => chroma(m.lab) < 12);
  const colourful = merged.filter((m) => chroma(m.lab) >= 12).slice(0, 6);
  const light = neutrals.filter((m) => m.lab[0] > 85).sort((a, b) => b.uses - a.uses)[0];
  const darkN = neutrals.filter((m) => m.lab[0] < 30).sort((a, b) => b.uses - a.uses)[0];
  const bg = light ?? { lab: [98, 0, 0] as Lab, uses: 0 };
  const fg = darkN ?? { lab: [12, 0, 0] as Lab, uses: 0 };
  const accents = colourful.length ? colourful : [{ lab: rgbToLab(...(toRgb(theme ?? '') ?? [239, 79, 60])), uses: 1 }];

  // Fonts: font-family declarations and Google Fonts links, generic families dropped.
  const fams = new Map<string, number>();
  for (const m of all.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    const first = m[1].split(',')[0].trim().replace(/^["']|["']$/g, '');
    if (first && !/^(inherit|initial|var\(|-apple-system|system-ui|sans-serif|serif|monospace|ui-|blinkmacsystemfont)/i.test(first)) fams.set(first, (fams.get(first) ?? 0) + 1);
  }
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&]+)/gi)) for (const f of decodeURIComponent(m[1]).split('|')) fams.set(f.split(':')[0].replace(/\+/g, ' '), (fams.get(f) ?? 0) + 5);
  const fonts = [...fams.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f).slice(0, 3);

  // Logo: an <img> or <svg> named logo, else the icon, else the share image.
  const logoImg = /<img[^>]+(?:class|id|alt|src)=["'][^"']*logo[^"']*["'][^>]*>/i.exec(html)?.[0];
  const logo = (logoImg && abs(/src=["']([^"']+)["']/i.exec(logoImg)?.[1] ?? ''))
    || abs(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+\.svg)["']/i.exec(html)?.[1] ?? '')
    || abs(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ?? '') || undefined;
  const name = /<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ?? /<title>([^<]{1,60})/i.exec(html)?.[1]?.trim();

  const dark = bg.lab[0] < 50;
  const lift = (l: Lab, d: number): Lab => [Math.max(0, Math.min(100, l[0] + d)), l[1], l[2]];
  const color: Record<string, unknown> = { $type: 'color' };
  const set = (k: string, l: Lab) => { color[k] = { $value: labHex(l) }; };
  set('bg', bg.lab); set('bg2', lift(bg.lab, dark ? 8 : -6)); set('card', lift(bg.lab, dark ? 5 : 2)); set('line', lift(bg.lab, dark ? 16 : -14));
  set('fg', fg.lab); set('ink', fg.lab); set('muted', [(fg.lab[0] + bg.lab[0]) / 2, 0, 0]);
  ['accent', 'accent2', 'accent3', 'accent4', 'accent5'].forEach((k, i) => set(k, accents[i % accents.length].lab));
  const tokens: Record<string, unknown> = { color };
  if (fonts[0]) tokens.type = { family: { display: { $type: 'fontFamily', $value: `${fonts[0]}, Segoe UI, sans-serif` }, ...(fonts[1] ? { body: { $type: 'fontFamily', $value: `${fonts[1]}, Segoe UI, sans-serif` } } : {}) } };
  return {
    url, name, themeColor: theme, fonts, logo,
    colors: [{ hex: labHex(bg.lab), role: 'bg' as const, uses: bg.uses }, { hex: labHex(fg.lab), role: 'fg' as const, uses: fg.uses }, ...accents.map((a) => ({ hex: labHex(a.lab), role: 'accent' as const, uses: a.uses }))],
    tokens,
    ...(merged.length < 3 ? { note: 'The page showed few colours (it may draw itself with JavaScript). Check the kit, or set colours by hand.' } : {}),
  };
}
