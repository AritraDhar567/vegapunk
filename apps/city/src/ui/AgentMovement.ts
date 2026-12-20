import { EDGES, door, edgePath } from './city-theme.js';
import type { BuildingId, Dir } from './city-types.js';

interface Seg { el: SVGPathElement; rev: boolean; lo: number; hi: number; b: BuildingId }
export interface Mover {
  id: string; at: BuildingId; to: BuildingId | null; segs: Seg[];
  total: number; d: number; t0: number; dur: number; progress: number; x: number; y: number; dir: Dir;
}
const NS = 'http://www.w3.org/2000/svg';
let host: SVGSVGElement | null = null;
const els = new Map<string, SVGPathElement>();

function edgeEl(a: BuildingId, b: BuildingId) {
  const fwd = EDGES.some(([x, y]) => x === a && y === b);
  const [p, q] = fwd ? [a, b] : [b, a], key = `${p}|${q}`;
  let el = els.get(key);
  if (!el) {
    if (!host) {
      host = document.createElementNS(NS, 'svg');
      host.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
      document.body.appendChild(host);
    }
    el = document.createElementNS(NS, 'path');
    el.setAttribute('d', edgePath(p, q));
    host.appendChild(el);
    els.set(key, el);
  }
  return { el, rev: !fwd };
}
const seg = (a: BuildingId, b: BuildingId): Seg => { const e = edgeEl(a, b); return { ...e, lo: 0, hi: e.el.getTotalLength(), b }; };

/** Breadth-first route over the road graph. */
export function findRoute(from: BuildingId, to: BuildingId): BuildingId[] {
  const prev = new Map<BuildingId, BuildingId | null>([[from, null]]), q = [from];
  while (q.length) {
    const n = q.shift()!;
    if (n === to) break;
    for (const [a, b] of EDGES) {
      const o = a === n ? b : b === n ? a : null;
      if (o && !prev.has(o)) { prev.set(o, n); q.push(o); }
    }
  }
  const path: BuildingId[] = [];
  for (let n: BuildingId | null | undefined = to; n; n = prev.get(n)) path.unshift(n);
  return path[0] === from ? path : [from];
}
export const routeDistance = (r: BuildingId[]) => r.slice(1).reduce((s, n, i) => s + seg(r[i]!, n).hi, 0);

export function createMover(id: string, at: BuildingId): Mover {
  const p = door(at);
  return { id, at, to: null, segs: [], total: 0, d: 0, t0: 0, dur: 1, progress: 0, x: p.x, y: p.y, dir: 'down' };
}
function sample(m: Mover, d: number) {
  let s = d;
  for (let i = 0; i < m.segs.length; i++) {
    const g = m.segs[i]!;
    const l = g.hi - g.lo;
    if (s <= l || i === m.segs.length - 1) { const c = Math.min(s, l); return g.el.getPointAtLength(g.rev ? g.hi - c : g.lo + c); }
    s -= l;
  }
  return { x: m.x, y: m.y };
}
/** Replaces any move in flight: the mover finishes its current road segment, then continues (no teleporting). */
export function startMove(m: Mover, to: BuildingId, now: number, speed = 110): boolean {
  const segs: Seg[] = [];
  let from = m.at;
  if (m.to) {
    let s = m.d;
    for (const g of m.segs) {
      const l = g.hi - g.lo;
      if (s < l) { segs.push(g.rev ? { ...g, hi: g.hi - s } : { ...g, lo: g.lo + s }); from = g.b; break; }
      s -= l;
    }
  }
  const r = findRoute(from, to);
  for (let i = 0; i < r.length - 1; i++) segs.push(seg(r[i]!, r[i + 1]!));
  if (!segs.length) return false;
  m.segs = segs; m.to = to; m.d = 0; m.t0 = now;
  m.total = segs.reduce((s, g) => s + g.hi - g.lo, 0);
  m.dur = Math.max(500, (m.total / speed) * 1000);
  return true;
}
/** Frame-independent: position derives from elapsed time with smoothstep easing. Returns true on arrival. */
export function stepMover(m: Mover, now: number): boolean {
  if (!m.to) return false;
  const t = Math.min(1, (now - m.t0) / m.dur);
  m.d = t * t * (3 - 2 * t) * m.total;
  const p = sample(m, m.d), q = sample(m, Math.min(m.total, m.d + 3));
  const dx = q.x - p.x, dy = q.y - p.y;
  if (Math.abs(dx) + Math.abs(dy) > 0.01) m.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
  m.x = p.x; m.y = p.y; m.progress = t;
  if (t < 1) return false;
  m.at = m.to; m.to = null; m.segs = [];
  return true;
}
