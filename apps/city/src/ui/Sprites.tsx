import { memo } from 'react';
import type { AgentId } from './city-types.js';

/** 10x14 pixel-art sprites. Letters: H hair/helmet, S skin, E eyes, B body, A accent, L legs, K boots. */
const BASE = ['..HHHHHH..', '.HHHHHHHH.', '.HSSSSSSH.', '.HSESSESH.', '..SSSSSS..', '...AAAA...', '.BBBBBBBB.', 'SBBABBABBS', 'SBBBBBBBBS', '.BBBBBBBB.', '..LLLLLL..'];
const ARMS: string[][] = [['SBBABBABB.', '.BBBBBBBBS'], ['.BBABBABBS', 'SBBBBBBBB.']];
const LEGS: string[][] = [['.LL....LL.', '.LL....LL.', '.KK....KK.'], ['..LL..LL..', '..LL..LL..', '..KK..KK..']];
interface Def { p: Record<string, string>; o?: Record<number, string> }
const DEF: Record<AgentId, Def> = {
  shaka: { p: { H: '#14141f', S: '#d9b48a', E: '#ffc83d', B: '#1a1a2b', A: '#ffc83d', L: '#14141f', K: '#ffc83d' }, o: { 2: '.HAAAAAAH.', 3: '.HAAAAAAH.', 4: '..HHHHHH..', 6: 'HBBBBBBBBH', 9: 'HBBBBBBBBH' } },
  edison: { p: { H: '#2f7bff', S: '#ffd9b0', E: '#102050', B: '#1d3fa8', A: '#f5f5ff', L: '#f5f5ff', K: '#ffc83d' }, o: { 0: 'H.HHHHHH.H' } },
  pythagoras: { p: { H: '#eeeef6', S: '#e8c9a0', E: '#222244', B: '#f4f4fa', A: '#33b5ff', L: '#25253a', K: '#111118' }, o: { 4: '.HHHHHHHH.', 5: '..HHHHHH..' } },
  york: { p: { H: '#ffd23f', S: '#ffd9b0', E: '#102050', B: '#d62f3a', A: '#ffd23f', L: '#d62f3a', K: '#8a1a22' }, o: { 0: '.AHHHHHHA.' } },
  lilith: { p: { H: '#ff5fb8', S: '#ffd9b0', E: '#ffffff', B: '#3a2466', A: '#ff5fb8', L: '#2a1850', K: '#6a3aa0' }, o: { 3: 'HHSESSESHH', 4: 'H.SSSSSS.H', 5: 'H..AAAA..H' } },
  atlas: { p: { H: '#f5c542', S: '#ffd9b0', E: '#102050', B: '#fff3c0', A: '#c98a1a', L: '#f5c542', K: '#ffffff' }, o: { 0: 'AAHHHHHHAA', 5: '..AAAAAA..' } },
};
const cache = new Map<string, { x: number; y: number; w: number; c: string }[]>();
function rects(id: AgentId, f: number, back: boolean) {
  const key = `${id}${f}${back}`, hit = cache.get(key);
  if (hit) return hit;
  const d = DEF[id], rows = BASE.map((r, i) => d.o?.[i] ?? r);
  rows[7] = ARMS[f]![0]!; rows[8] = ARMS[f]![1]!;
  rows.push(...LEGS[f]!);
  const out: { x: number; y: number; w: number; c: string }[] = [];
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; ) {
      let ch = r[x]; let n = 1;
      if (back && (ch === 'S' || ch === 'E')) ch = 'H';
      const same = (i: number) => { const c = r[i]; return (back && (c === 'S' || c === 'E') ? 'H' : c) === ch; };
      while (x + n < r.length && same(x + n)) n++;
      if (ch && ch !== '.') out.push({ x, y, w: n, c: d.p[ch] ?? '#fff' });
      x += n;
    }
  });
  cache.set(key, out);
  return out;
}
const G = ({ id, f, back, cls }: { id: AgentId; f: number; back: boolean; cls: string }) => (
  <g className={cls}>{rects(id, f, back).map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height="1" fill={r.c} />)}</g>
);
/** Four pre-built poses (front/back x 2 walk frames). CSS picks the pose from data-dir / data-anim. */
export const Sprite = memo(({ id }: { id: AgentId }) => (
  <g transform="translate(-6 -17) scale(1.2)">
    <G id={id} f={1} back={false} cls="front fr2" /><G id={id} f={0} back={false} cls="front fr1" />
    <G id={id} f={1} back cls="back fr2" /><G id={id} f={0} back cls="back fr1" />
  </g>
));
export const Portrait = memo(({ id, size = 32 }: { id: AgentId; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 10 10" shapeRendering="crispEdges" style={{ flex: 'none', background: '#0a1a5c', border: '2px solid #2a6bff' }}>
    {rects(id, 1, false).filter((r) => r.y < 10).map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height="1" fill={r.c} />)}
  </svg>
));
