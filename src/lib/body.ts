import type { BodyKind } from './person';

/**
 * One drawing serves every age. Its points are moved to the proportions of an infant or a child,
 * so the regions stay exactly on the body whatever its shape.
 */
type Knots = [number, number][];
const Y: Knots = [[0, 0], [14, 14], [105, 186], [125, 199], [404, 482], [704, 700], [720, 716]];
const WIDTH: Knots = [[14, 1.8], [72, 1.86], [100, 2.1], [112, 1.75], [128, 1.22], [150, 1.1], [202, 1.18], [270, 1.45], [330, 1.32], [380, 1.12], [450, 1.12], [528, 1.3], [600, 1.25], [648, 1.55], [672, 1.3], [704, 1.15]];
const ARM = 0.86;
const AGE: Record<BodyKind, number> = { adult: 0, child: 0.45, infant: 1 };

function at(k: Knots, v: number): number {
  const i = k.findIndex(([x]) => x >= v);
  if (i <= 0) return (i === 0 ? k[0] : k.at(-1))?.[1] ?? v;
  const [x0, y0] = k[i - 1]!, [x1, y1] = k[i]!;
  return y0 + ((y1 - y0) * (v - x0)) / (x1 - x0);
}
export function warpPoint(x: number, y: number, kind: BodyKind): [number, number] {
  const t = AGE[kind];
  if (!t) return [x, y];
  const dx = x - 160;
  let ny = at(Y, y), w = at(WIDTH, y);
  if (y > 125) {
    // Arms are shorter and keep their distance from the belly.
    const u = Math.min(1, Math.max(0, (Math.abs(dx) - 56) / 30)), arm = u * u * (3 - 2 * u);
    ny += (199 + (y - 125) * ARM - ny) * arm;
    w += (Math.min(w, 1.07) - w) * arm;
  }
  return [160 + dx * (1 + (w - 1) * t), y + (ny - y) * t];
}

/** Understands the commands used in this project's drawings: M L C H V v Z. */
export function warpPath(d: string, kind: BodyKind): string {
  if (kind === 'adult') return d;
  let x = 0, y = 0;
  const put = (a: number, b: number) => warpPoint(a, b, kind).map((n) => n.toFixed(1)).join(' ');
  return (d.match(/[a-z][^a-z]*/gi) ?? []).map((part) => {
    const c = part[0]!, n = (part.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (c === 'Z') return 'Z';
    if (c === 'H') x = n[0]!; else if (c === 'V') y = n[0]!; else if (c === 'v') y += n[0]!;
    if (c === 'H' || c === 'V' || c === 'v') return `L${put(x, y)}`;
    const out: string[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) { x = n[i]!; y = n[i + 1]!; out.push(put(x, y)); }
    return c + out.join(' ');
  }).join('');
}
