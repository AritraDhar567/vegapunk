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
}

export interface HttpJsonResult<T> {
  status: number;
  data: T | null;
}

const DEFAULT_HTTP_TIMEOUT_MS = 15_000;

/**
 * Executes an HTTP request and parses a JSON response body with explicit
 * handling for network errors, HTTP errors, empty payloads, and malformed JSON.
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
    throw new AdapterHttpError({
      adapter: options.adapter,
      status: response.status,
      statusText: response.statusText || "HTTP_ERROR",
      url: options.url,
      bodySnippet: rawBody,
      secrets,
    });
  }

  const trimmed = rawBody.trim();
  if (!trimmed) {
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
