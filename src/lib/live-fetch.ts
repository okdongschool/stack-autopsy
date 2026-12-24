/**
 * src/lib/live-fetch.ts
 * One fetch wrapper for every live request the browser makes (GitHub, endoflife.date, OSV.dev).
 * It turns "something went wrong" into a cause the screen can explain, and reports slowness
 * while the request is still running.
 */

export type LiveFetchErrorKind =
  | "not_found"
  | "rate_limited"
  | "timeout"
  | "offline"
  | "http_error"
  | "aborted";

export const DEFAULT_SLOW_THRESHOLD_MS = 2500;
export const DEFAULT_TIMEOUT_MS = 9000;

export class LiveFetchError extends Error {
  readonly kind: LiveFetchErrorKind;
  readonly url: string;
  /** HTTP status, or null when no response arrived */
  readonly status: number | null;
  /** When the rate limit lifts, if the server said so */
  readonly resetAt: Date | null;

  constructor(
    kind: LiveFetchErrorKind,
    message: string,
    info: { url: string; status?: number | null; resetAt?: Date | null }
  ) {
    super(message);
    this.name = "LiveFetchError";
    this.kind = kind;
    this.url = info.url;
    this.status = info.status ?? null;
    this.resetAt = info.resetAt ?? null;
  }
}

export interface FetchDiagnosticsOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  parse?: "json" | "text";
  slowThresholdMs?: number;
  timeoutMs?: number;
  /** Called once if the response is still pending after slowThresholdMs */
  onSlow?: () => void;
  /** User cancellation */
  signal?: AbortSignal;
  /** Test seam */
  fetchImpl?: typeof fetch;
}

/** Reads GitHub's `X-RateLimit-Reset` (epoch seconds) or the standard `Retry-After` header. */
export function parseRateLimitReset(headers: Headers, nowMs = Date.now()): Date | null {
  const reset = headers.get("x-ratelimit-reset");
  if (reset && /^\d+$/.test(reset)) return new Date(Number(reset) * 1000);
  const retryAfter = headers.get("retry-after");
  if (retryAfter && /^\d+$/.test(retryAfter)) return new Date(nowMs + Number(retryAfter) * 1000);
  return null;
}

/** Maps a non-2xx response to an error kind. */
export function classifyHttpError(res: Response, url: string): LiveFetchError {
  if (res.status === 404) {
    return new LiveFetchError("not_found", "HTTP 404", { url, status: 404 });
  }
  if (res.status === 429 || res.status === 403) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    // A 403 that still has quota left is a permission problem, not a limit.
    const hasQuotaLeft =
      res.status === 403 && remaining !== null && remaining !== "0" && !res.headers.get("retry-after");
    if (!hasQuotaLeft) {
      return new LiveFetchError("rate_limited", `HTTP ${res.status}`, {
        url,
        status: res.status,
        resetAt: parseRateLimitReset(res.headers),
      });
    }
  }
  return new LiveFetchError("http_error", `HTTP ${res.status}`, { url, status: res.status });
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export async function fetchWithDiagnostics<T>(
  url: string,
  options: FetchDiagnosticsOptions = {}
): Promise<T> {
  const {
    method = "GET",
    headers,
    body,
    parse = "json",
    slowThresholdMs = DEFAULT_SLOW_THRESHOLD_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    onSlow,
    signal,
    fetchImpl = fetch,
  } = options;

  if (signal?.aborted) throw new LiveFetchError("aborted", "cancelled before start", { url });
  if (isOffline()) throw new LiveFetchError("offline", "browser is offline", { url });

  const controller = new AbortController();
  let stoppedBy: "timeout" | "user" | null = null;

  const onUserAbort = () => {
    stoppedBy ??= "user";
    controller.abort();
  };
  signal?.addEventListener("abort", onUserAbort, { once: true });

  const slowTimer = onSlow ? setTimeout(onSlow, slowThresholdMs) : null;
  const timeoutTimer = setTimeout(() => {
    stoppedBy ??= "timeout";
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetchImpl(url, { method, headers, body, signal: controller.signal });
    if (!res.ok) throw classifyHttpError(res, url);
    // Body download counts toward the timeout as well.
    return (parse === "text" ? await res.text() : await res.json()) as T;
  } catch (err) {
    if (err instanceof LiveFetchError) throw err;
    if (stoppedBy === "timeout") {
      throw new LiveFetchError("timeout", `no response within ${timeoutMs}ms`, { url });
    }
    if (stoppedBy === "user") throw new LiveFetchError("aborted", "cancelled by user", { url });
    if (isOffline()) throw new LiveFetchError("offline", "browser went offline", { url });
    throw new LiveFetchError("http_error", err instanceof Error ? err.message : "network failure", { url });
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    clearTimeout(timeoutTimer);
    signal?.removeEventListener("abort", onUserAbort);
  }
}

export interface ErrorExplanation {
  title: string;
  detail: string;
}

/** Korean copy for each failure, shown in the red panel. */
export function explainFetchError(err: LiveFetchError, target: string): ErrorExplanation {
  switch (err.kind) {
    case "not_found":
      return {
        title: "404 · 저장소를 찾지 못했습니다",
        detail: `${target}: 없는 저장소이거나 비공개 저장소입니다. 철자를 확인하거나, 비공개라면 파일 내용을 직접 붙여넣어 주세요.`,
      };
    case "rate_limited": {
      const when = err.resetAt
        ? `${err.resetAt.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 이후 다시 조회할 수 있습니다.`
        : "잠시 뒤 다시 조회할 수 있습니다.";
      return {
        title: `${err.status ?? 403} · GitHub API 한도를 넘었습니다`,
        detail: `로그인하지 않은 조회는 같은 네트워크에서 시간당 60회까지입니다. ${when} 기다리지 않으려면 파일 내용을 붙여넣어 주세요.`,
      };
    }
    case "timeout":
      return {
        title: "시간 초과 · 응답이 오지 않았습니다",
        detail: `${DEFAULT_TIMEOUT_MS / 1000}초 안에 응답이 없어 요청을 끊었습니다. 네트워크를 확인하고 다시 시도해 주세요.`,
      };
    case "offline":
      return {
        title: "오프라인 · 인터넷에 연결되어 있지 않습니다",
        detail: "연결을 확인한 뒤 다시 시도하거나, 저장된 스냅샷으로 계속할 수 있습니다. 붙여넣기 부검은 오프라인에서도 됩니다.",
      };
    case "aborted":
      return { title: "조회를 취소했습니다", detail: "언제든 다시 실행할 수 있습니다." };
    default:
      return {
        title: err.status ? `${err.status} · 서버가 오류를 돌려줬습니다` : "연결 실패 · 서버에 닿지 못했습니다",
        detail: `${target} 조회 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.`,
      };
  }
}
