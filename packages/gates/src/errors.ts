/** Masks a secret string so tokens are never exposed in logs or error messages. */
export function redactSecret(value: string | undefined): string {
  if (!value) {
    return "<unset>";
  }
  if (value.length <= 6) {
    return "***";
  }
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

/** Replaces any known secret substrings inside an arbitrary message with `***`. */
export function sanitizeSecrets(
  text: string,
  secrets: readonly (string | undefined)[]
): string {
  let sanitized = text;
  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      sanitized = sanitized.split(secret).join("***");
    }
  }
  return sanitized;
}

/** Thrown when required adapter configuration or environment variables are missing or invalid. */
export class AdapterConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdapterConfigError";
  }
}

/** Thrown when an external SonarQube or GitHub HTTP request fails or returns a non-OK status. */
export class AdapterHttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly bodySnippet: string;
  readonly rateLimited: boolean;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    adapter: string;
    status: number;
    statusText: string;
    url: string;
    bodySnippet?: string;
    secrets?: readonly (string | undefined)[];
    rateLimited?: boolean;
    retryAfterSeconds?: number;
  }) {
    const safeBody = sanitizeSecrets(
      (params.bodySnippet ?? "").slice(0, 240),
      params.secrets ?? []
    );
    const safeUrl = sanitizeSecrets(params.url, params.secrets ?? []);
    const detail = safeBody ? `: ${safeBody}` : "";
    const rateNote = params.rateLimited ? " [rate-limited]" : "";
    super(
      `${params.adapter} HTTP ${params.status} (${params.statusText})${rateNote} at ${safeUrl}${detail}`
    );
    this.name = "AdapterHttpError";
    this.status = params.status;
    this.url = safeUrl;
    this.bodySnippet = safeBody;
    this.rateLimited = Boolean(params.rateLimited);
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

/** Thrown when a git, worktree, or container subprocess fails. */
export class AdapterCommandError extends Error {
  readonly command: string;
  readonly exitCode: number;
  readonly stderrSnippet: string;
  readonly timedOut: boolean;

  constructor(params: {
    adapter: string;
    command: string;
    exitCode: number;
    stderr?: string;
    timedOut?: boolean;
    secrets?: readonly (string | undefined)[];
  }) {
    const safeStderr = sanitizeSecrets(
      (params.stderr ?? "").trim().slice(0, 320),
      params.secrets ?? []
    );
    const reason = params.timedOut
      ? "timed out"
      : `exited with code ${params.exitCode}`;
    const detail = safeStderr ? `: ${safeStderr}` : "";
    super(`${params.adapter} command '${params.command}' ${reason}${detail}`);
    this.name = "AdapterCommandError";
    this.command = params.command;
    this.exitCode = params.exitCode;
    this.stderrSnippet = safeStderr;
    this.timedOut = Boolean(params.timedOut);
  }
}

/** Thrown when an API response is unexpectedly empty or does not match the expected JSON shape. */
export class AdapterParseError extends Error {
  constructor(adapter: string, message: string) {
    super(`${adapter} response parse error: ${message}`);
    this.name = "AdapterParseError";
  }
}

/** Thrown when a port method intentionally deferred past Day 1 is invoked before implementation. */
export class AdapterNotImplementedError extends Error {
  readonly portName: string;
  readonly methodName: string;
  readonly plannedDay: string;

  constructor(portName: string, methodName: string, plannedDay = "Day 2") {
    super(
      `${portName}.${methodName}() is scaffolded for ${plannedDay} and not enabled in Day 1.`
    );
    this.name = "AdapterNotImplementedError";
    this.portName = portName;
    this.methodName = methodName;
    this.plannedDay = plannedDay;
  }
}
