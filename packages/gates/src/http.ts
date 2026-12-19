import {
  AdapterHttpError,
  AdapterParseError,
  sanitizeSecrets,
} from "./errors.js";

export type FetchLike = typeof globalThis.fetch;

export interface HttpJsonRequestOptions {
  adapter: string;
  url: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  secrets?: readonly (string | undefined)[];
  allowNotFound?: boolean;
  allowEmpty?: boolean;
}

export interface HttpJsonResult<T> {
  status: number;
  data: T | null;
}

const DEFAULT_HTTP_TIMEOUT_MS = 15_000;

function parseRetryAfterSeconds(headers: Headers): number | undefined {
  const retryAfter = headers.get("retry-after")?.trim();
  if (retryAfter) {
    const asNumber = Number(retryAfter);
    if (Number.isFinite(asNumber) && asNumber >= 0) {
      return Math.ceil(asNumber);
    }
  }
  const resetEpoch = headers.get("x-ratelimit-reset")?.trim();
  if (resetEpoch) {
    const epochSec = Number(resetEpoch);
    if (Number.isFinite(epochSec)) {
      return Math.max(0, Math.ceil(epochSec - Date.now() / 1000));
    }
  }
  return undefined;
}

/**
 * Executes an HTTP request and parses a JSON response body with explicit
 * handling for network errors, HTTP errors, rate limits, empty payloads, and malformed JSON.
 */
export async function requestJson<T>(
  options: HttpJsonRequestOptions
): Promise<HttpJsonResult<T>> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const secrets = options.secrets ?? [];

  let response: Response;
  try {
    response = await fetchImpl(options.url, {
      method: options.method ?? "GET",
      headers: options.headers,
      body: options.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const safeMsg = sanitizeSecrets(rawMsg, secrets);
    throw new AdapterHttpError({
      adapter: options.adapter,
      status: 0,
      statusText: "NETWORK_ERROR",
      url: options.url,
      bodySnippet: safeMsg,
      secrets,
    });
  }

  if (options.allowNotFound && response.status === 404) {
    return { status: 404, data: null };
  }

  const rawBody = await response.text();
  if (!response.ok) {
    const rateLimited =
      response.status === 429 ||
      (response.status === 403 &&
        response.headers.get("x-ratelimit-remaining") === "0");
    throw new AdapterHttpError({
      adapter: options.adapter,
      status: response.status,
      statusText: response.statusText || "HTTP_ERROR",
      url: options.url,
      bodySnippet: rawBody,
      secrets,
      rateLimited,
      retryAfterSeconds: rateLimited
        ? parseRetryAfterSeconds(response.headers)
        : undefined,
    });
  }

  const trimmed = rawBody.trim();
  if (!trimmed) {
    if (options.allowEmpty) {
      return { status: response.status, data: null };
    }
    throw new AdapterParseError(
      options.adapter,
      `Expected JSON body from ${sanitizeSecrets(options.url, secrets)} but received an empty response.`
    );
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return { status: response.status, data: parsed };
  } catch {
    throw new AdapterParseError(
      options.adapter,
      `Malformed JSON payload from ${sanitizeSecrets(options.url, secrets)}.`
    );
  }
}
