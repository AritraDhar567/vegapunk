import type { DecisionOutcome, GateResult, SonarIssue } from "@vegapunk/contract";

const SEVERITY_RANK: Readonly<Record<string, number>> = {
  BLOCKER: 0,
  CRITICAL: 1,
  MAJOR: 2,
  MINOR: 3,
  INFO: 4,
};

/**
 * Shaka — deterministic issue triage. Prioritizes open issues by severity,
 * then smaller effortMinutes (higher overnight win-rate), then key.
 */
export function selectBatch(
  issues: readonly SonarIssue[],
  excludedKeys: ReadonlySet<string>,
  limit: number
): SonarIssue[] {
  return issues
    .filter((issue) => !excludedKeys.has(issue.key))
    .slice()
    .sort((a, b) => {
      const rankA = SEVERITY_RANK[a.severity.toUpperCase()] ?? 99;
      const rankB = SEVERITY_RANK[b.severity.toUpperCase()] ?? 99;
      if (rankA !== rankB) {
        return rankA - rankB;
      }
      if (a.effortMinutes !== b.effortMinutes) {
        return a.effortMinutes - b.effortMinutes;
      }
      return a.key.localeCompare(b.key);
    })
    .slice(0, limit);
}

/** Formats an auditable PR body with required commit/PR trailers. */
export function formatPrBody(params: {
  issue: SonarIssue;
  shiftId: string;
  fixSummary: string;
  gateResults?: readonly GateResult[];
  decision?: DecisionOutcome;
}): string {
  const { issue, shiftId, fixSummary, gateResults = [], decision } = params;
  const gateLines =
    gateResults.length > 0
      ? gateResults
          .map((g) => `- **${g.gateId}**: \`${g.status}\` — ${g.reason}`)
          .join("\n")
      : "- Local checks passed; awaiting SonarQube PR gate.";

  const decisionLine = decision
    ? `\n**Policy Decision**: \`${decision.decision}\` (${decision.reasons.join("; ")})\n`
    : "";

  return [
    `## Vegapunk Automated Fix for \`${issue.key}\``,
    "",
    `- **Rule**: \`${issue.rule}\` (${issue.type} / ${issue.severity})`,
    `- **Location**: \`${issue.file}${issue.line ? `:${issue.line}` : ""}\``,
    `- **Message**: ${issue.message}`,
    `- **Fixer Summary**: ${fixSummary}`,
    "",
    "### Evidence Gates",
    gateLines,
    decisionLine,
    `Vegapunk-Issue: ${issue.key}`,
    `Vegapunk-Shift: ${shiftId}`,
  ].join("\n");
}
