import type { ReactNode } from 'react';
import { BUILDING_LAYOUT, BUILDINGS, EDGES, door, edgeMid, edgePath } from './city-theme.js';
import type { BuildingId } from './city-types.js';

const ISLAND = '20,60 140,30 300,40 480,25 640,60 650,200 640,330 600,430 420,470 220,480 60,440 10,300';
const MAIN = '700,80 880,70 890,300 880,470 700,480 705,300';
const snow = Array.from({ length: 48 }, (_, i) => ({ x: (i * 97) % 900, d: (i % 9) * 0.9, s: 6 + (i % 5) * 2, z: 1 + (i % 3) * 0.6 }));
const trees: [number, number][] = [[60, 200], [200, 60], [420, 220], [380, 90], [610, 160], [180, 300], [830, 330], [850, 130], [450, 430], [90, 260], [640, 330], [260, 270], [720, 300]];
type P = [string, string, string]; // left, right, top
const Box = ({ x = 0, y = 0, w, h, p, win = 'wWarm' }: { x?: number; y?: number; w: number; h: number; p: P; win?: string }) => (
  <g transform={`translate(${x} ${y})`} stroke="#0a1030" strokeWidth=".8" strokeLinejoin="round">
    <polygon points={`${-w},0 0,${w / 2} 0,${w / 2 - h} ${-w},${-h}`} fill={p[0]} />
    <polygon points={`0,${w / 2} ${w},0 ${w},${-h} 0,${w / 2 - h}`} fill={p[1]} />
    <polygon points={`${-w},${-h} 0,${w / 2 - h} ${w},${-h} 0,${-w / 2 - h}`} fill={p[2]} />
    <g transform={`matrix(1 .5 0 1 ${-w} 0)`} stroke="none"><rect x="2" y={-h + 3} width={w - 4} height={h - 6} fill={`url(#${win})`} /></g>
    <g transform={`matrix(1 -.5 0 1 0 ${w / 2})`} stroke="none"><rect x="2" y={-h + 3} width={w - 4} height={h - 6} fill={`url(#${win})`} /></g>
  </g>
);
const slate: P = ['#2a3578', '#3d4c9c', '#6a7cd0'], violet: P = ['#3a2178', '#5a34b0', '#9a6bff'], gold: P = ['#6b5420', '#a8832c', '#e6c04d'];
const steel: P = ['#27407a', '#3d62b0', '#7fa4f0'], orange: P = ['#5a3a22', '#8f5a2c', '#e09a4a'], purple: P = ['#4a2278', '#7a3ab8', '#c27bff'], teal: P = ['#1f4a6a', '#2f78a8', '#6fd0ff'];

const Plate = ({ y, c, children }: { y: number; c: string; children: string }) => (
  <g transform={`translate(0 ${y})`}><rect x="-48" y="-9" width="96" height="15" fill="#070d3a" stroke={c} strokeWidth="2" /><rect x="-46" y="-7" width="92" height="11" fill="none" stroke="#2a6bff" strokeWidth=".6" /><text y="2" textAnchor="middle" className="plate-t" fill="#fff">{children}</text></g>
);
const body: Record<BuildingId, { ly: number; el: ReactNode }> = {
  shaka_dome: { ly: -78, el: <>
    <Box x={-48} y={8} w={14} h={26} p={steel} win="wCool" /><Box x={48} y={8} w={14} h={20} p={steel} win="wCool" />
    <Box w={40} h={12} p={slate} win="wCool" />
    <ellipse cx="0" cy="-12" rx="40" ry="14" fill="none" stroke="#33e0ff" strokeWidth="2" className="ring" />
    <path d="M-32,-14 A32 40 0 0 1 32,-14 Z" fill="url(#glass)" stroke="#9fe8ff" strokeWidth="1.5" />
    <ellipse className="ring" cx="0" cy="-22" rx="20" ry="7" fill="none" stroke="#33e0ff" /><ellipse className="ring d2" cx="0" cy="-32" rx="12" ry="4" fill="none" stroke="#bff" />
    <polygon className="core" points="0,-30 5,-24 0,-18 -5,-24" fill="#bff3ff" /><rect x="-3" y="-8" width="6" height="8" fill="#9fe8ff" className="core" />
    <polygon points="-7,-58 -4,-64 0,-58 4,-64 7,-58 7,-54 -7,-54" fill="#ffc83d" stroke="#6b5420" /></> },
  punk_records: { ly: -82, el: <>
    <Box x={-38} y={4} w={16} h={34} p={violet} win="wPink" /><Box x={40} y={0} w={14} h={24} p={slate} win="wCool" />
    <Box w={28} h={26} p={violet} win="wPink" />
    <Box y={-26} w={16} h={26} p={['#5ad0ff', '#8be4ff', '#d9f7ff']} win="wCool" />
    <rect className="core" x="-6" y="-48" width="12" height="14" fill="#33e0ff" opacity=".8" /><path d="M-4,-45 h8 v8 h-8 z M0,-45 v8" fill="none" stroke="#fff" strokeWidth=".8" />
    {[-14, 12, 20].map((px, i) => <rect key={px} className="float" style={{ animationDelay: `${i * 0.9}s` }} x={px} y="-30" width="2" height="2" fill="#ff7bd5" />)}</> },
  york_vault: { ly: -68, el: <>
    <Box x={-46} y={8} w={14} h={26} p={gold} win="wGold" /><Box x={46} y={4} w={14} h={30} p={slate} win="wGold" />
    <Box w={38} h={30} p={gold} win="wGold" />
    <path d="M-20,12 v-14 a20 20 0 0 1 40 0 v14 z" fill="#2a2230" stroke="#ffc83d" strokeWidth="2" transform="translate(0 4) scale(.7)" />
    <ellipse cx="0" cy="8" rx="9" ry="9" fill="#17402a" stroke="#3dff9a" strokeWidth="2" className="ring" /><circle className="spin" cx="0" cy="8" r="6" fill="none" stroke="#ffc83d" strokeWidth="2" strokeDasharray="3 3" />
    <circle cx="-30" cy="-40" r="4" fill="#ffd23f" stroke="#a8832c" className="float" /><circle cx="30" cy="-36" r="4" fill="#ffd23f" stroke="#a8832c" className="float d2" /></> },
  sonarqube_harbor: { ly: -56, el: <>
    <ellipse cx="0" cy="12" rx="52" ry="20" fill="#27407a" stroke="#33d6ff" strokeWidth="2" />
    <Box x={34} y={2} w={14} h={22} p={teal} win="wCool" /><Box x={-8} y={4} w={26} h={14} p={teal} win="wCool" />
    <ellipse cx="-8" cy="-24" rx="18" ry="7" fill="#12306e" stroke="#33d6ff" strokeWidth="2" />
    <g transform="translate(-8 -24)"><polygon className="spin" points="0,0 -18,-6 -18,6" fill="#33d6ff" opacity=".35" /><line className="spin" x1="0" y1="0" x2="18" y2="0" stroke="#bff" strokeWidth="2" /></g>
    <line x1="30" y1="-20" x2="30" y2="-46" stroke="#9fe8ff" strokeWidth="2" /><rect className="warnlight" x="28" y="-48" width="4" height="4" fill="#ff4d4d" /></> },
  edison_workshop: { ly: -62, el: <>
    <Box x={-44} y={6} w={16} h={34} p={orange} win="wGold" /><Box x={44} y={8} w={14} h={22} p={slate} win="wGold" />
    <Box w={34} h={26} p={orange} win="wGold" /><Box x={-10} y={-26} w={14} h={14} p={steel} win="wCool" />
    <rect x="-52" y="-48" width="6" height="14" fill="#4a3a6a" /><rect className="steam" x="-52" y="-54" width="8" height="8" fill="#dfe8ff" />
    <polyline className="arm" points="22,-18 32,-34 42,-26" fill="none" stroke="#ffb347" strokeWidth="3" />
    <rect className="spark" x="8" y="14" width="3" height="3" fill="#ffd23f" /><rect className="spark d2" x="14" y="17" width="3" height="3" fill="#fff" /><rect className="core" x="-8" y="4" width="16" height="8" fill="#33e0ff" opacity=".7" /></> },
  pythagoras_lab: { ly: -82, el: <>
    <Box x={-42} y={8} w={14} h={24} p={teal} win="wCool" /><Box x={44} y={6} w={14} h={30} p={violet} win="wPink" />
    <Box w={34} h={26} p={purple} win="wPink" /><Box y={-26} w={18} h={12} p={teal} win="wCool" />
    <rect x="-7" y="-62" width="14" height="36" fill="#6a1fb0" stroke="#e0b0ff" strokeWidth="1.5" /><rect className="core" x="-4" y="-58" width="8" height="28" fill="#ff5fe0" />
    <rect className="float" x="-2" y="-44" width="3" height="3" fill="#fff" /><rect className="scan" x="-40" y="-20" width="80" height="2" fill="#33e0ff" opacity=".6" /></> },
  mainland_gate: { ly: -70, el: <>
    <Box w={30} h={14} p={slate} win="wCool" />
    <Box x={-40} y={10} w={9} h={50} p={steel} win="wCool" /><Box x={40} y={10} w={9} h={50} p={steel} win="wCool" />
    <polygon className="core" points="-34,8 34,8 34,-14 -34,-14" fill="url(#beam)" opacity=".85" />
    <rect className="warnlight" x="-42" y="-52" width="5" height="4" fill="#3dff9a" /><rect className="warnlight" x="38" y="-52" width="5" height="4" fill="#3dff9a" /></> },
  atlas_dock: { ly: -66, el: <>
    <ellipse cx="-10" cy="22" rx="46" ry="16" fill="#27407a" stroke="#37e0ff" strokeWidth="1.5" /><ellipse cx="-10" cy="22" rx="14" ry="5" fill="none" stroke="#ffc83d" strokeWidth="1.5" />
    <Box x={14} y={4} w={24} h={26} p={teal} win="wCool" /><Box x={-34} y={2} w={12} h={18} p={slate} win="wCool" />
    <line x1="46" y1="-4" x2="46" y2="-54" stroke="#ffb347" strokeWidth="3" /><line x1="46" y1="-54" x2="6" y2="-54" stroke="#ffb347" strokeWidth="3" /><line className="arm" x1="10" y1="-54" x2="10" y2="-32" stroke="#fff" />
    <circle className="spin" cx="-30" cy="-18" r="9" fill="none" stroke="#37e0ff" strokeDasharray="3 3" strokeWidth="2" /><rect className="warnlight" x="-44" y="10" width="4" height="4" fill="#ff4d4d" /></> },
};
export function Building({ id, active, warn, selected, onClick }: { id: BuildingId; active: boolean; warn: boolean; selected: boolean; onClick: () => void }) {
  const { x, y } = BUILDING_LAYOUT[id], b = BUILDINGS[id], c = warn ? '#ff4d4d' : b.color, d = body[id];
  return (
    <g transform={`translate(${x} ${y})`} className={`bldg${active ? ' active' : ''}${selected ? ' sel' : ''}`} onClick={onClick} style={{ cursor: 'pointer', ['--c' as string]: c }}>
      <ellipse cx="0" cy="18" rx="62" ry="24" fill="#1e2a66" opacity=".55" />
      {d.el}
      {active && <ellipse className="ring" cx="0" cy="18" rx="50" ry="18" fill="none" stroke={c} strokeWidth="2" />}
      <Plate y={d.ly} c={c}>{b.name}</Plate>
    </g>
  );
}
const Lamp = ({ x, y }: { x: number; y: number }) => <g><rect x={x} y={y - 7} width="1.5" height="7" fill="#9fb4ff" /><circle className="lamp" cx={x + .7} cy={y - 8} r="2.2" fill="#ffe9a0" /></g>;

export function Scene({ active, warn, gate, selected, onBuilding }: { active: Set<BuildingId>; warn: Set<BuildingId>; gate: 'idle' | 'pass' | 'fail'; selected: BuildingId | null; onBuilding: (b: BuildingId) => void }) {
  const bridge = edgeMid('pythagoras_lab', 'mainland_gate'), gc = gate === 'pass' ? '#3dff9a' : gate === 'fail' ? '#ff4d4d' : '#33b5ff';
  const ids = (Object.keys(BUILDING_LAYOUT) as BuildingId[]).sort((a, b) => BUILDING_LAYOUT[a].y - BUILDING_LAYOUT[b].y);
  const win = (id: string, c: string) => <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse"><rect x="2" y="2" width="3" height="3" fill={c} /></pattern>;
  return (
    <g shapeRendering="crispEdges">
      <defs>
        <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b2a7a" /><stop offset="1" stopColor="#06133f" /></linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bff3ff" stopOpacity=".75" /><stop offset="1" stopColor="#2a7bff" stopOpacity=".45" /></linearGradient>
        <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#33e0ff" stopOpacity=".2" /><stop offset=".5" stopColor="#bff" /><stop offset="1" stopColor="#33e0ff" stopOpacity=".2" /></linearGradient>
        {win('wWarm', '#ffd36b')}{win('wCool', '#7fe8ff')}{win('wPink', '#ff8be8')}{win('wGold', '#ffe08a')}
      </defs>
      <rect x="-300" y="-200" width="1500" height="920" fill="url(#sea)" />
      {[40, 90, 150, 210, 270, 330, 390, 450, 510].map((wy, i) => <rect key={wy} className="wave" style={{ animationDelay: `${i * 0.5}s` }} x="-300" y={wy} width="1500" height={i % 2 ? 2 : 3} fill="#3a78f0" opacity=".35" />)}
      <ellipse cx="150" cy="500" rx="34" ry="10" fill="#3a4a8f" /><ellipse cx="560" cy="500" rx="22" ry="7" fill="#3a4a8f" /><ellipse cx="840" cy="40" rx="26" ry="8" fill="#3a4a8f" />
      {[ISLAND, MAIN].map((pts, i) => (
        <g key={i}>
          <polygon points={pts} transform="translate(0 18)" fill="#161f5c" stroke="#0a1030" strokeWidth="2" />
          <polygon points={pts} fill="#4a5aa8" stroke="#eaf0ff" strokeWidth="3" /><polygon points={pts} className="shore" fill="none" stroke="#9fd4ff" strokeWidth="2" strokeDasharray="10 14" transform="translate(0 2)" />
          <polygon points={pts} fill="#6b7fc4" opacity=".5" transform={`translate(${i ? 70 : 40} ${i ? 40 : 30}) scale(.9)`} />
        </g>
      ))}
      <g transform={`translate(${bridge.x} ${bridge.y}) rotate(${bridge.angle * 0.3})`}>
        <rect x="-50" y="-17" width="100" height="40" fill="#0a1030" opacity=".5" transform="translate(0 6)" /><rect x="-50" y="-17" width="100" height="34" fill="#1a2260" stroke="#8fb4ff" strokeWidth="2" />
        <line x1="-50" y1="-14" x2="50" y2="-14" stroke="#33e0ff" strokeWidth="2" /><line x1="-50" y1="14" x2="50" y2="14" stroke="#33e0ff" strokeWidth="2" /><line x1="-46" y1="0" x2="46" y2="0" stroke="#ffd23f" strokeWidth="1.5" strokeDasharray="6 6" />
      </g>
      {EDGES.map(([a, b]) => {
        const d = edgePath(a, b);
        return <g key={a + b} fill="none"><path d={d} stroke="#9fb0f0" strokeWidth="19" /><path d={d} stroke="#33b5ff" strokeWidth="15" /><path d={d} stroke="#0a1030" strokeWidth="11" /><path d={d} stroke="#cfe6ff" strokeWidth="1" strokeDasharray="8 8" opacity=".6" /><path d={d} className="lane" stroke="#7fe8ff" strokeWidth="2.5" strokeDasharray="3 15" /></g>;
      })}
      {ids.map((id) => { const p = door(id); return <g key={id}><rect x={p.x - 8} y={p.y - 3} width="16" height="6" fill="#0a1030" stroke={BUILDINGS[id].color} strokeWidth="1.5" /><Lamp x={p.x - 14} y={p.y} /><Lamp x={p.x + 13} y={p.y} /></g>; })}
      {trees.map(([tx, ty]) => <g key={`${tx}${ty}`} className="tree"><rect x={tx + 3} y={ty + 6} width="4" height="6" fill="#3a2a1a" /><polygon points={`${tx - 4},${ty + 8} ${tx + 5},${ty - 6} ${tx + 14},${ty + 8}`} fill="#1f6b43" /><polygon points={`${tx - 2},${ty + 2} ${tx + 5},${ty - 12} ${tx + 12},${ty + 2}`} fill="#2a8a58" /><polygon points={`${tx + 1},${ty - 8} ${tx + 5},${ty - 12} ${tx + 9},${ty - 8}`} fill="#fff" /></g>)}
      {([[250, 440], [560, 420], [90, 60], [610, 80], [830, 440]] as [number, number][]).map(([rx, ry]) => <polygon key={`${rx}${ry}`} points={`${rx},${ry} ${rx + 6},${ry - 8} ${rx + 14},${ry - 4} ${rx + 18},${ry}`} fill="#6a78b8" stroke="#2a3578" />)}
      {ids.map((id) => <Building key={id} id={id} active={active.has(id)} warn={warn.has(id)} selected={selected === id} onClick={() => onBuilding(id)} />)}
      <g transform={`translate(${bridge.x} ${bridge.y})`} className={`barrier ${gate}`}><rect x="-3" y="-34" width="6" height="64" fill={gc} /><rect className="scan" x="-16" y="-34" width="32" height="2" fill="#fff" /></g>
      <g className="boats"><polygon points="40,478 80,478 72,490 48,490" fill="#dfe8ff" stroke="#0a1030" /><rect x="52" y="466" width="14" height="12" fill="#ff9f43" stroke="#0a1030" /><rect x="58" y="458" width="3" height="8" fill="#fff" /></g>
      <g className="boats b2"><polygon points="640,500 690,500 680,512 650,512" fill="#9fb4ff" stroke="#0a1030" /><rect x="656" y="490" width="16" height="10" fill="#3a78f0" stroke="#0a1030" /></g>
      <g className="snow" fill="#fff">{snow.map((s, i) => <rect key={i} x={s.x} y="-10" width={s.z} height={s.z} style={{ animationDelay: `-${s.d}s`, animationDuration: `${s.s}s` }} />)}</g>
    </g>
  );
}
