import { AGENTS } from './city-theme.js';
import type { AgentId } from './city-types.js';
import { Sprite } from './Sprites.js';

export function AgentSprite({ id, selected, onClick, reg }: { id: AgentId; selected: boolean; onClick: () => void; reg: (el: SVGGElement | null) => void }) {
  const a = AGENTS[id];
  return (
    <g ref={reg} className="agent" data-dir="down" data-anim="idle" onClick={onClick} style={{ cursor: 'pointer' }}>
      <ellipse cx="0" cy="1" rx="7" ry="2.4" fill="#000" opacity=".45" />
      {selected && <ellipse className="selring" cx="0" cy="1" rx="10" ry="4" fill="none" stroke={a.color} strokeWidth="1.5" />}
      <g className="body"><g className="flip"><Sprite id={id} /></g></g>
      <g className="lbl"><rect x="-18" y="-31" width="36" height="8" fill="#070d3a" stroke={a.color} /><text y="-25" textAnchor="middle" className="plate-t" fill="#fff">{a.name}</text></g>
    </g>
  );
}
/** Issue drone: hovering pixel capsule with spinning rotors, lamp and issue id tag. */
export function DroneSprite({ issue, reg }: { issue: string; reg: (el: SVGGElement | null) => void }) {
  return (
    <g ref={reg} className="drone">
      <ellipse cx="0" cy="2" rx="6" ry="2" fill="#000" opacity=".35" />
      <g className="hover">
        <rect x="-6" y="-14" width="12" height="7" fill="#ff7bd5" stroke="#fff" strokeWidth=".6" /><rect x="-4" y="-16" width="8" height="2" fill="#ffd1f3" />
        <rect x="-2" y="-12" width="4" height="3" fill="#33e0ff" className="core" />
        <rect x="-11" y="-15" width="7" height="1.5" fill="#fff" className="prop" /><rect x="4" y="-15" width="7" height="1.5" fill="#fff" className="prop" />
        <rect x="-8" y="-24" width="16" height="7" fill="#070d3a" stroke="#ff7bd5" strokeWidth=".6" /><text y="-18.8" textAnchor="middle" className="plate-t" fill="#fff">{issue}</text>
      </g>
    </g>
  );
}
