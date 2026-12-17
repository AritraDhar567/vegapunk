# Vegapunk Shared Contracts (`contract-v0.1`)

All external side effects live behind hexagonal ports in `@vegapunk/contract`.
Once tagged `contract-v0.1`, changes must be additive only (new optional fields or event types; no renames or removals).

## Design Rules
1. **LLMs propose, code disposes**: `decide()` is pure deterministic TypeScript. No LLM holds merge, push, or PR tools.
2. **State machine**:
   - `QUEUED -> CLAIMED -> FIXING -> FIXED_LOCAL -> VERIFIED -> PR_OPEN -> GATE_PASSED -> MERGED`
   - Any non-terminal state may transition to `NEEDS_HUMAN` or `REJECTED`.
   - Only agent `atlas` may transition `MERGED -> ROLLED_BACK`.
   - `NEEDS_HUMAN`, `REJECTED`, and `ROLLED_BACK` are terminal.
3. **Decision rules (`decide`)**:
   - Empty gate results -> `NEEDS_HUMAN`
   - Any gate `fail` -> `REJECT`
   - Any gate `inconclusive` -> `NEEDS_HUMAN`
   - Issue type in `policy.neverAutoMerge` (`VULNERABILITY`, `SECURITY_HOTSPOT`) -> `NEEDS_HUMAN`
   - All pass and `policy.autoMerge === true` -> `MERGE` (else `NEEDS_HUMAN`)
4. **Ledger events (`LedgerEvent`)**:
   - Idempotent event ID: `${shiftId}:${subject}:${type}:${attempt}`
   - Monotonic `seq` per shift; resumes after restart
   - Synthetic dev events must carry `synthetic: true`
