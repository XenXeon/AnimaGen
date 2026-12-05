// Anchors (6x6 grid A1..F6, columns A-F left->right, rows 1-6 top->bottom),
// layer origins and screen-space bounding boxes for lint/inspect.
import type { Node, Props, SceneFrame } from './evaluate.js';
import { layoutText, type Measurer } from './text.js';
import { characterBox } from './character.js';

export function anchorPoint(anchor: string | undefined, W: number, H: number): [number, number] {
  if (!anchor) return [0, 0];
  if (anchor === 'center') return [W / 2, H / 2];
  const m = /^([A-F])([1-6])$/.exec(anchor);
  if (!m) return [0, 0];
  const col = m[1].charCodeAt(0) - 65, row = +m[2] - 1;
  return [((col + 0.5) / 6) * W, ((row + 0.5) / 6) * H];
}

/** Returns the grid cell name containing a point. */
export function cellAt(x: number, y: number, W: number, H: number): string {
  const col = Math.max(0, Math.min(5, Math.floor((x / W) * 6)));
  const row = Math.max(0, Math.min(5, Math.floor((y / H) * 6)));
  return String.fromCharCode(65 + col) + (row + 1);
}

export type Box = [number, number, number, number]; // x, y, w, h

/** Local (unscaled, unrotated) box of a node around its origin. */
export function localBox(n: Node, m: Measurer, imageSize?: (asset: string) => [number, number] | undefined): Box | null {
  const p = n.props;
  switch (n.type) {
    case 'rect': case 'ellipse': case 'web': {
      const w = Number(p.w ?? 100), h = Number(p.h ?? 100);
      return [-w / 2, -h / 2, w, h];
    }
    case 'character': return characterBox(p, n.char?.spec);
    case 'image': {
      const nat = n.layer.asset ? imageSize?.(n.layer.asset) : undefined;
      const w = Number(p.w ?? nat?.[0] ?? 100), h = Number(p.h ?? nat?.[1] ?? 100);
      return [-w / 2, -h / 2, w, h];
    }
    case 'text': {
      const lay = layoutText(m, p);
      const x = Math.min(...lay.lines.map((l) => l.x));
      return [x, -lay.height / 2, lay.width, lay.height];
    }
    case 'path': {
      const nums = String(p.d ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];
      if (nums.length < 2) return null;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]);
        y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]);
      }
      return [x0, y0, x1 - x0, y1 - y0];
    }
    default: return null;
  }
}

/** 2D affine matrix [a,b,c,d,e,f]. */
type Mat = [number, number, number, number, number, number];
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export function nodeMatrix(p: Props, anchor: string | undefined, W: number, H: number): Mat {
  const [ax, ay] = anchorPoint(anchor, W, H);
  const x = ax + Number(p.x ?? 0), y = ay + Number(p.y ?? 0);
  const r = (Number(p.rotation ?? 0) * Math.PI) / 180;
  const s = Number(p.scale ?? 1);
  const sx = s * Number(p.scaleX ?? 1), sy = s * Number(p.scaleY ?? 1);
  const c = Math.cos(r), sn = Math.sin(r);
  return [c * sx, sn * sx, -sn * sy, c * sy, x, y];
}

export function cameraMatrix(cam: SceneFrame['camera'], W: number, H: number): Mat {
  const r = (cam.rotation * Math.PI) / 180, z = cam.zoom;
  const c = Math.cos(r), s = Math.sin(r);
  // translate(W/2,H/2) * rotate * scale * translate(-W/2 - cam.x, -H/2 - cam.y)
  const tx = -W / 2 - cam.x, ty = -H / 2 - cam.y;
  return [c * z, s * z, -s * z, c * z, W / 2 + (c * z * tx - s * z * ty), H / 2 + (s * z * tx + c * z * ty)];
}

export interface PlacedBox { id: string; type: string; role?: string; box: Box; opacity: number; props: Props; depth: number }

/** Layers drawn in screen space, unaffected by the camera (captions). */
export const isScreenSpace = (n: Node) => n.layer.role === 'caption';

/** Screen-space axis-aligned boxes for every visible node in a scene frame. */
export function screenBoxes(sf: SceneFrame, W: number, H: number, m: Measurer, imageSize?: (asset: string) => [number, number] | undefined): PlacedBox[] {
  const out: PlacedBox[] = [];
  const walk = (nodes: Node[], parent: Mat, alpha: number, depth: number) => {
    for (const n of nodes) {
      const op = alpha * Number(n.props.opacity ?? 1);
      const mat = mul(parent, nodeMatrix(n.props, depth === 0 ? n.layer.anchor : undefined, W, H));
      const lb = localBox(n, m, imageSize);
      if (lb) {
        const pts = [apply(mat, lb[0], lb[1]), apply(mat, lb[0] + lb[2], lb[1]), apply(mat, lb[0], lb[1] + lb[3]), apply(mat, lb[0] + lb[2], lb[1] + lb[3])];
        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
        const x0 = Math.min(...xs), y0 = Math.min(...ys);
        out.push({ id: n.id, type: n.type, role: n.layer.role, box: [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0], opacity: op, props: n.props, depth });
      }
      if (n.children) walk(n.children, mat, op, depth + 1);
    }
  };
  // Captions live in screen space: the camera never moves them (see drawScene).
  walk(sf.nodes.filter((n) => !isScreenSpace(n)), cameraMatrix(sf.camera, W, H), 1, 0);
  walk(sf.nodes.filter(isScreenSpace), [1, 0, 0, 1, 0, 0], 1, 0);
  return out;
}

export function boxesOverlap(a: Box, b: Box, pad = 0): boolean {
  return a[0] < b[0] + b[2] - pad && b[0] < a[0] + a[2] - pad && a[1] < b[1] + b[3] - pad && b[1] < a[1] + a[3] - pad;
}
