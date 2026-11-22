// Shared screen zones, so captions, headlines and scene content never collide.
// Everything is centre-relative (x right, y down), in design pixels.

export interface Zones {
  /** Safe-area insets as fractions [top, right, bottom, left]. */
  safe: [number, number, number, number];
  /** Horizontal centre of the safe area and its usable width. */
  cx: number; cw: number;
  /** Caption block: centre y, font size, max width, and the y where content must stop. */
  caption: { y: number; size: number; maxWidth: number; top: number };
}

export function zones(W: number, H: number, safe: [number, number, number, number], withCaptions = true): Zones {
  const [t, r, b, l] = safe;
  const U = Math.min(W, H);
  const portrait = H > W * 1.1;
  const cw = W * (1 - l - r), cx = (W * (l - r)) / 2;
  // Captions sit just inside the bottom of the safe area; bigger on vertical (phone) frames.
  const size = Math.round(U * (portrait ? 0.052 : 0.044));
  const bottom = H / 2 - H * b;
  const y = Math.round(bottom - size * (portrait ? 1.35 : 1.25));
  const top = withCaptions ? y - size * (portrait ? 1.45 : 1.3) : bottom;
  void t;
  return { safe, cx, cw, caption: { y, size, maxWidth: Math.round(cw * 0.92), top } };
}
