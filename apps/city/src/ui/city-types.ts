export type BuildingId = 'punk_records' | 'shaka_dome' | 'york_vault' | 'sonarqube_harbor' | 'edison_workshop' | 'pythagoras_lab' | 'mainland_gate' | 'atlas_dock';
export type AgentId = 'shaka' | 'edison' | 'pythagoras' | 'york' | 'lilith' | 'atlas';
export type Dir = 'left' | 'right' | 'up' | 'down';
export type AgentStatus = 'idle' | 'walking' | 'working' | 'returning' | 'patrolling';

export interface LedgerEvent {
  seq: number; ts: string; type: string;
  agent?: AgentId; issue?: string; step?: string;
  payload?: Record<string, unknown>;
}
export interface AgentState {
  agentId: AgentId; currentBuilding: BuildingId; destinationBuilding: BuildingId | null;
  currentRoute: BuildingId[]; progress: number; status: AgentStatus;
  activeIssue: string | null; currentTask: string; direction: Dir;
  animationState: 'idle' | 'walk' | 'work';
}
/** Inject your project's existing implementations so routing stays identical. */
export interface Hooks {
  buildingForEvent(e: LedgerEvent): BuildingId | null;
  buildingForAgent(a: AgentId): BuildingId;
}
export interface Plan {
  moves: { agent: AgentId; stops: BuildingId[]; task: string; status?: AgentStatus }[];
  drone?: { issue: string; to: BuildingId; retire?: boolean };
  glow?: BuildingId; gate?: 'pass' | 'fail'; warn?: boolean;
}
