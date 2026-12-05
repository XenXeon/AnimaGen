// Web layers: which moment of the page a frame shows, the page's layout size, and how the
// captured page fits the layer's box. Browser-safe (used by export and by Studio's preview).
import type { WebSpec } from '../schema/types.js';

/** Page seconds at a scene-local frame: offset + rate * local / fps, held within [0, duration]. */
export function webTime(spec: WebSpec, local: number, fps: number, duration: number): number {
  const t = (spec.offset ?? 0) + (spec.rate ?? 1) * (local / fps);
  return Math.min(Math.max(t, 0), Math.max(0, duration));
}

/** Index of the baked frame for a scene-local frame (bakes are sampled at the video's fps). */
export function webFrameIndex(spec: WebSpec, local: number, fps: number, duration: number): number {
  return Math.round(webTime(spec, local, fps, duration) * fps);
}

/** CSS pixels the page lays out in: the explicit viewport, or the box's shape with a long side of at least 1280. */
export function resolveViewport(spec: WebSpec, boxW: number, boxH: number): [number, number] {
  if (spec.viewport) return [spec.viewport[0], spec.viewport[1]];
  const long = Math.max(boxW, boxH), k = Math.max(1280, long) / long;
  return [Math.round(boxW * k), Math.round(boxH * k)];
}

export interface FitRect { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number }

/** Source crop and destination rectangle (relative to the box's top-left) for drawing a capture into a box. */
export function fitRect(fit: WebSpec['fit'], srcW: number, srcH: number, boxW: number, boxH: number): FitRect {
  if (fit === 'stretch') return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy: 0, dw: boxW, dh: boxH };
  if (fit === 'cover') {
    const k = Math.max(boxW / srcW, boxH / srcH), sw = boxW / k, sh = boxH / k;
    return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh, dx: 0, dy: 0, dw: boxW, dh: boxH };
  }
  const k = Math.min(boxW / srcW, boxH / srcH), dw = srcW * k, dh = srcH * k;
  return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: (boxW - dw) / 2, dy: (boxH - dh) / 2, dw, dh };
}
