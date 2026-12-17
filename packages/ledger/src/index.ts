import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  LedgerEventSchema,
  formatEventId,
  type AgentName,
  type EventType,
  type IssueState,
  type LedgerEvidence,
  type LedgerEvent,
} from "@vegapunk/contract";

export interface Heartbeat {
  pid: number;
  ts: string;
  shiftId: string;
}

export interface LedgerReadResult {
  events: LedgerEvent[];
  lastSeq: number;
  tornLastLineIgnored: boolean;
}

export interface NewLedgerEventInput {
  id?: string;
  subject?: string;
  attempt?: number | string;
  ts?: string;
  agent: AgentName;
  type: EventType;
  issueKey?: string;
  state?: IssueState;
  message: string;
  data?: Record<string, unknown>;
  evidence?: LedgerEvidence;
  synthetic?: true;
}

/** Formats a Date as ISO-8601 with local timezone offset (e.g. +05:30). */
export function formatIsoWithOffset(date: Date = new Date()): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, "0");
  const mm = String(absMin % 60).padStart(2, "0");

  const pad2 = (n: number) => String(n).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${hh}:${mm}`;
}

/** Formats a LedgerEvent into a single plain-text line for night-shift.log. */
export function formatLogLine(event: LedgerEvent): string {
  const scope = event.issueKey ? ` (${event.issueKey})` : "";
  const stateTag = event.state ? ` [${event.state}]` : "";
  const prefix = event.synthetic ? "[SIMULATED] " : "";
  return `${event.ts} #${String(event.seq).padStart(4, "0")} ${event.agent.padEnd(10)} ${event.type}${scope}${stateTag} | ${prefix}${event.message}`;
}

/**
 * Reads a JSONL ledger file, ignoring a torn (incomplete) trailing line if a crash
 * interrupted a write, and deduplicating events by `id`.
 */
export function readLedgerWithDiagnostics(filePath: string): LedgerReadResult {
  if (!existsSync(filePath)) {
    return { events: [], lastSeq: 0, tornLastLineIgnored: false };
  }

  const raw = readFileSync(filePath, "utf8");
  const rawLines = raw.split(/\r?\n/);
  // Trim trailing empty strings caused by ending newline
  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }

  const events: LedgerEvent[] = [];
  const seenIds = new Set<string>();
  let lastSeq = 0;
  let tornLastLineIgnored = false;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const line = rawLines[idx];
    if (!line || line.trim() === "") {
      continue;
    }
    const isLast = idx === rawLines.length - 1;
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(line);
    } catch (err) {
      if (isLast) {
        tornLastLineIgnored = true;
        break;
      }
      throw new Error(
        `Corrupt non-trailing JSONL line ${idx + 1} in ${filePath}: ${(err as Error).message}`
      );
    }

    const validated = LedgerEventSchema.safeParse(parsedJson);
    if (!validated.success) {
      if (isLast) {
        tornLastLineIgnored = true;
        break;
      }
      throw new Error(
        `Invalid LedgerEvent on line ${idx + 1} in ${filePath}: ${validated.error.message}`
      );
    }

    const ev = validated.data;
    if (ev.seq > lastSeq) {
      lastSeq = ev.seq;
    }
    if (!seenIds.has(ev.id)) {
      seenIds.add(ev.id);
      events.push(ev);
    }
  }

  return { events, lastSeq, tornLastLineIgnored };
}

/** Reads deduplicated valid events from a ledger JSONL file. */
export function readLedger(filePath: string): LedgerEvent[] {
  return readLedgerWithDiagnostics(filePath).events;
}

export interface LedgerWriterOptions {
  shiftDir: string;
  shiftId: string;
  synthetic?: boolean;
  now?: () => Date;
}

/**
 * Append-only ledger writer that tracks monotonic `seq` across restarts,
 * deduplicates event IDs, and mirrors readable lines to `night-shift.log`.
 */
export class LedgerWriter {
  readonly shiftDir: string;
  readonly shiftId: string;
  readonly ledgerPath: string;
  readonly logPath: string;
  readonly syntheticMode: boolean;
  private readonly now: () => Date;
  private seq: number;
  private readonly seenIds: Set<string>;

  private constructor(
    options: LedgerWriterOptions,
    initialSeq: number,
    seenIds: Set<string>
  ) {
    this.shiftDir = options.shiftDir;
    this.shiftId = options.shiftId;
    this.ledgerPath = join(options.shiftDir, "ledger.jsonl");
    this.logPath = join(options.shiftDir, "night-shift.log");
    this.syntheticMode = options.synthetic ?? false;
    this.now = options.now ?? (() => new Date());
    this.seq = initialSeq;
    this.seenIds = seenIds;
  }

  static open(options: LedgerWriterOptions): LedgerWriter {
    mkdirSync(options.shiftDir, { recursive: true });
    const ledgerPath = join(options.shiftDir, "ledger.jsonl");
    const { events, lastSeq } = readLedgerWithDiagnostics(ledgerPath);

    if (options.synthetic && events.some((e) => e.synthetic !== true)) {
      throw new Error(
        `Refusing to write synthetic events into real shift directory: ${options.shiftDir}`
      );
    }
    if (!options.synthetic && events.some((e) => e.synthetic === true)) {
      throw new Error(
        `Refusing to write real shift events into synthetic directory: ${options.shiftDir}`
      );
    }

    const seenIds = new Set(events.map((e) => e.id));
    return new LedgerWriter(options, lastSeq, seenIds);
  }

  currentSeq(): number {
    return this.seq;
  }

  hasEvent(id: string): boolean {
    return this.seenIds.has(id);
  }

  append(input: NewLedgerEventInput): LedgerEvent | null {
    const subject = input.subject ?? input.issueKey ?? "shift";
    const id =
      input.id ??
      formatEventId(this.shiftId, subject, input.type, input.attempt ?? 1);

    if (this.seenIds.has(id)) {
      return null;
    }

    const nextSeq = this.seq + 1;
    const candidate: LedgerEvent = {
      v: 1,
      id,
      seq: nextSeq,
      ts: input.ts ?? formatIsoWithOffset(this.now()),
      shiftId: this.shiftId,
      agent: input.agent,
      type: input.type,
      message: input.message,
      ...(input.issueKey !== undefined ? { issueKey: input.issueKey } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.data !== undefined ? { data: input.data } : {}),
      ...(input.evidence !== undefined ? { evidence: input.evidence } : {}),
      ...(this.syntheticMode || input.synthetic ? { synthetic: true as const } : {}),
    };

    const validated = LedgerEventSchema.parse(candidate);
    appendFileSync(this.ledgerPath, `${JSON.stringify(validated)}\n`, "utf8");
    appendFileSync(this.logPath, `${formatLogLine(validated)}\n`, "utf8");

    this.seq = nextSeq;
    this.seenIds.add(validated.id);
    return validated;
  }
}

/** Convenience helper to append a single event to a shift directory. */
export function appendEvent(
  options: LedgerWriterOptions,
  input: NewLedgerEventInput
): LedgerEvent | null {
  return LedgerWriter.open(options).append(input);
}

/** Atomically writes `.vegapunk/heartbeat.json` via temp file + rename. */
export function writeHeartbeat(filePath: string, heartbeat: Heartbeat): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(heartbeat)}\n`, "utf8");
  renameSync(tmpPath, filePath);
}

/** Reads `.vegapunk/heartbeat.json`, returning null if missing or malformed. */
export function readHeartbeat(filePath: string): Heartbeat | null {
  if (!existsSync(filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<Heartbeat>;
    if (
      typeof parsed.pid === "number" &&
      typeof parsed.ts === "string" &&
      typeof parsed.shiftId === "string"
    ) {
      return { pid: parsed.pid, ts: parsed.ts, shiftId: parsed.shiftId };
    }
    return null;
  } catch {
    return null;
  }
}

/** Returns true if heartbeat is missing or older than `staleAfterMs` (default 15s). */
export function isHeartbeatStale(
  heartbeat: Heartbeat | null,
  now: Date = new Date(),
  staleAfterMs = 15_000
): boolean {
  if (!heartbeat) {
    return true;
  }
  const tsMs = Date.parse(heartbeat.ts);
  if (Number.isNaN(tsMs)) {
    return true;
  }
  return now.getTime() - tsMs > staleAfterMs;
}
