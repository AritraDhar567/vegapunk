import { AGENTS } from './city-theme.js';
import type { AgentId, AgentStatus, BuildingId, Hooks, LedgerEvent, Plan } from './city-types.js';

export const STEP_BUILDING: Record<string, BuildingId> = {
  claim: 'shaka_dome', prepare_wt: 'edison_workshop', fix: 'edison_workshop', local_checks: 'pythagoras_lab',
  sonar_gate: 'pythagoras_lab', commit_push: 'mainland_gate', open_pr: 'mainland_gate',
  merge_or_queue: 'mainland_gate', decide: 'shaka_dome', record: 'punk_records',
};
const STEP_AGENT: Record<string, AgentId | null> = {
  claim: 'shaka', prepare_wt: 'edison', fix: 'edison', local_checks: 'pythagoras', sonar_gate: 'pythagoras',
  commit_push: 'edison', open_pr: 'edison', merge_or_queue: 'shaka', decide: 'shaka', record: null,
};
/** Fallbacks only. Pass your project's real buildingForEvent / buildingForAgent via the `hooks` prop. */
export const defaultHooks: Hooks = {
  buildingForEvent: (e) => (e.step ? STEP_BUILDING[e.step] ?? null : null),
  buildingForAgent: (a) => AGENTS[a].home,
};

/** Pure mapping: ledger event -> what should move, glow or flash. Rendering never decides workflow. */
export function planEvent(e: LedgerEvent, h: Hooks): Plan {
  const P: Plan = { moves: [] }, I = e.issue, pl = e.payload ?? {};
  const mv = (agent: AgentId, stops: BuildingId[], task: string, status?: AgentStatus) => P.moves.push({ agent, stops, task, status });
  const drone = (to: BuildingId, retire = false) => { if (I) P.drone = { issue: I, to, retire }; };
  switch (e.type) {
    case 'batch_selected': {
      const n = typeof pl.total === 'number' ? pl.total : '?';
      mv('shaka', ['sonarqube_harbor'], `Queued ${n} issues`);
      P.glow = 'sonarqube_harbor';
      drone('sonarqube_harbor');
      break;
    }
    case 'issue_claimed':
      mv('shaka', ['shaka_dome'], `Claimed ${I ?? ''}`);
      drone('shaka_dome');
      P.glow = 'shaka_dome';
      break;
    case 'fix_started':
      mv('edison', ['edison_workshop'], `Fixing ${I ?? ''}`);
      drone('edison_workshop');
      P.glow = 'edison_workshop';
      break;
    case 'fix_produced':
      mv('edison', ['edison_workshop'], `Fixed ${I ?? ''} locally`);
      mv('pythagoras', ['pythagoras_lab'], `Verifying ${I ?? ''}`);
      drone('pythagoras_lab');
      P.glow = 'edison_workshop';
      break;
    case 'gate_result': {
      const failed = pl.passed === false;
      const gateId = typeof pl.gateId === 'string' ? pl.gateId : 'gate';
      const isRedTeam = pl.tier === 2 || e.agent === 'lilith' || gateId === 'adversarial_check';
      P.gate = failed ? 'fail' : 'pass';
      P.glow = 'pythagoras_lab';
      if (failed) P.warn = true;
      if (isRedTeam) {
        mv('lilith', ['pythagoras_lab'], `Red-team ${gateId}: ${failed ? 'fail' : 'pass'}`);
      } else {
        mv('pythagoras', ['pythagoras_lab'], `${gateId}: ${failed ? 'fail' : 'pass'}`);
      }
      drone('pythagoras_lab');
      break;
    }
    case 'pr_opened':
      mv('edison', ['mainland_gate'], `Opening PR for ${I ?? ''}`);
      drone('mainland_gate');
      P.glow = 'mainland_gate';
      break;
    case 'pr_merged':
      P.gate = 'pass';
      P.glow = 'mainland_gate';
      drone('mainland_gate', true);
      mv('shaka', ['mainland_gate'], `Merge approved ${I ?? ''}`);
      break;
    case 'queued_for_human':
      mv('shaka', ['mainland_gate'], `Queued ${I ?? ''} for human`);
      drone('mainland_gate');
      P.glow = 'mainland_gate';
      break;
    case 'issue_rejected': {
      const verifier: AgentId = e.agent ?? 'pythagoras';
      const home = h.buildingForAgent(verifier);
      mv(verifier, ['mainland_gate', home], `Rejected ${I ?? ''}`, 'returning');
      drone('sonarqube_harbor', true);
      P.glow = 'mainland_gate';
      P.warn = true;
      P.gate = 'fail';
      break;
    }
    case 'budget_update': {
      const spentStr = typeof pl.spent === 'number' ? pl.spent.toFixed(2) : String(pl.spent ?? '?');
      P.glow = 'york_vault';
      mv('york', ['york_vault'], `Budget $${spentStr} / $${pl.cap ?? '?'}`);
      break;
    }
    case 'patrol_tick':
      mv('atlas', ['mainland_gate', 'atlas_dock'], 'Post-merge patrol', 'patrolling');
      P.glow = 'atlas_dock';
      break;
    case 'rollback':
      mv('atlas', ['mainland_gate', 'atlas_dock'], `Rollback ${I ?? ''}`, 'returning');
      drone('atlas_dock', true);
      P.glow = 'atlas_dock';
      P.warn = true;
      break;
    case 'shift_started': case 'shift_resumed': case 'shift_ended': case 'report_written':
      P.glow = 'punk_records';
      break;
    case 'crash_detected': case 'chaos_injected': case 'step_retried_after_crash': {
      const b = h.buildingForEvent(e) ?? 'punk_records';
      const actor: AgentId = e.agent ?? 'shaka';
      mv(actor, [b], `Recovery: ${e.type}${I ? ` (${I})` : ''}`);
      P.glow = b;
      P.warn = true;
      break;
    }
    case 'step_started': {
      const b = h.buildingForEvent(e), a = e.step ? STEP_AGENT[e.step] : null;
      if (b && a) mv(a, [b], `${e.step} ${I ?? ''}`);
      if (b) { P.glow = b; drone(b); }
      break;
    }
    case 'step_completed':
      if (e.step === 'record') P.glow = 'punk_records';
      break;
  }
  return P;
}

const SCRIPT: [string, Partial<LedgerEvent>][] = [
  ['shift_started', { payload: { shift: 'DEMO', total: 31 } }], ['batch_selected', {}], ['issue_claimed', { agent: 'shaka' }],
  ['fix_started', { agent: 'edison' }], ['fix_produced', { agent: 'edison' }],
  ['gate_result', { agent: 'pythagoras', payload: { passed: true, tier: 2 } }],
  ['budget_update', { agent: 'york', payload: { spent: 12.4, cap: 25 } }], ['pr_opened', { agent: 'edison' }],
  ['pr_merged', { agent: 'shaka', payload: { debt_minutes: 20 } }], ['patrol_tick', { agent: 'atlas' }], ['report_written', {}],
];
/** DEMO ONLY: scripted events for previewing the movement engine. Never shown as real data. */
export function demoEvent(i: number): LedgerEvent {
  const entry = SCRIPT[i % SCRIPT.length]!;
  const [type, extra] = entry;
  return { seq: i, ts: new Date().toLocaleTimeString([], { hour12: false }), type, issue: `S${1481 + Math.floor(i / SCRIPT.length)}`, ...extra };
}
