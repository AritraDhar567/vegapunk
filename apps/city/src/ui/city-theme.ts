import type { AgentId, BuildingId } from './city-types.js';

export const BUILDING_LAYOUT: Record<BuildingId, { x: number; y: number }> = {
  sonarqube_harbor: { x: 110, y: 350 }, shaka_dome: { x: 300, y: 170 },
  punk_records: { x: 115, y: 120 }, york_vault: { x: 520, y: 105 },
  edison_workshop: { x: 300, y: 370 }, pythagoras_lab: { x: 520, y: 270 },
  mainland_gate: { x: 775, y: 215 }, atlas_dock: { x: 730, y: 410 },
};
export const BUILDINGS: Record<BuildingId, { name: string; color: string; purpose: string }> = {
  punk_records: { name: 'PUNK RECORDS', color: '#b45cff', purpose: 'System orchestrator and event archive.' },
  shaka_dome: { name: 'SHAKA DOME', color: '#4fc3ff', purpose: 'Triage, planning and merge decisions.' },
  york_vault: { name: 'YORK VAULT', color: '#ffc83d', purpose: 'Budget monitoring and resource governance.' },
  sonarqube_harbor: { name: 'SONARQUBE HARBOR', color: '#33d6ff', purpose: 'Incoming issues and code analysis.' },
  edison_workshop: { name: 'EDISON WORKSHOP', color: '#ff9f43', purpose: 'Code fixing and Tirion execution.' },
  pythagoras_lab: { name: 'PYTHAGORAS LAB', color: '#c06bff', purpose: 'Automated testing and verification.' },
  mainland_gate: { name: 'MAINLAND GATE', color: '#3dff9a', purpose: 'Quality Gate Bridge to the main branch.' },
  atlas_dock: { name: 'ATLAS DOCK', color: '#37e0ff', purpose: 'Post-merge monitoring and rollback.' },
};
export const AGENTS: Record<AgentId, { name: string; role: string; home: BuildingId; hair: string; body: string; color: string }> = {
  shaka: { name: 'Shaka', role: 'Triage', home: 'shaka_dome', hair: '#ffd23f', body: '#1b1f3a', color: '#3dff9a' },
  edison: { name: 'Edison', role: 'Fixer', home: 'edison_workshop', hair: '#2f7bff', body: '#1d3fa8', color: '#33b5ff' },
  pythagoras: { name: 'Pythagoras', role: 'Verifier', home: 'pythagoras_lab', hair: '#e8e8f0', body: '#f2f2f8', color: '#3dff9a' },
  york: { name: 'York', role: 'Budget', home: 'york_vault', hair: '#ffd23f', body: '#d62f3a', color: '#ffc83d' },
  lilith: { name: 'Lilith', role: 'Red Team', home: 'pythagoras_lab', hair: '#ff5fb8', body: '#3a2466', color: '#b45cff' },
  atlas: { name: 'Atlas', role: 'Patrol', home: 'atlas_dock', hair: '#ffb347', body: '#f5c542', color: '#3dff9a' },
};
/** Pipeline first, then support routes. Roads are drawn from these, and agents walk on them. */
export const EDGES: [BuildingId, BuildingId][] = [
  ['sonarqube_harbor', 'shaka_dome'], ['shaka_dome', 'edison_workshop'], ['edison_workshop', 'pythagoras_lab'],
  ['pythagoras_lab', 'mainland_gate'], ['shaka_dome', 'york_vault'], ['shaka_dome', 'punk_records'], ['mainland_gate', 'atlas_dock'],
];
export const door = (b: BuildingId) => ({ x: BUILDING_LAYOUT[b].x, y: BUILDING_LAYOUT[b].y + 28 });
export const edgePath = (a: BuildingId, b: BuildingId) => {
  const p = door(a), q = door(b), dx = q.x - p.x, dy = q.y - p.y;
  return `M${p.x} ${p.y}Q${(p.x + q.x) / 2 - dy * 0.15} ${(p.y + q.y) / 2 + dx * 0.15} ${q.x} ${q.y}`;
};
export const edgeMid = (a: BuildingId, b: BuildingId) => {
  const p = door(a), q = door(b), dx = q.x - p.x, dy = q.y - p.y;
  const cx = (p.x + q.x) / 2 - dy * 0.15, cy = (p.y + q.y) / 2 + dx * 0.15;
  return { x: 0.25 * p.x + 0.5 * cx + 0.25 * q.x, y: 0.25 * p.y + 0.5 * cy + 0.25 * q.y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
};
