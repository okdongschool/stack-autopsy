/**
 * src/lib/genrank-client.ts
 * Server-only OpenAPI v2.13.1 client for GenRank.com API.
 * NEVER import this module into any Client Component ("use client").
 *
 * Implements:
 * - Authorization: Bearer <GENRANK_API_KEY> from server environment only
 * - ETag / If-None-Match -> 304 cache reuse
 * - X-GenRank-Stale detection & surfacing
 * - 429 RATE_LIMITED / QUOTA_EXCEEDED respecting Retry-After (no blind retry)
 * - 301 merged entity redirect following & 410 gone handling
 * - Quota budget ceiling (default <= 80 req/run for post-2027-01-20 & Sunday safety)
 */

export const GENRANK_BASE_URL = "https://www.genrank.com/api/v2";

export interface GenRankClientOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  maxRequests?: number;
  sleepImpl?: (ms: number) => Promise<void>;
  etagStore?: Map<string, { etag: string; body: unknown; staleAt: string | null }>;
}

export interface GenRankFetchResult<T = unknown> {
  status: number;
  data: T | null;
  etag: string | null;
  staleAt: string | null;
  fromCache: boolean;
  redirectedTo?: { id: string; slug: string };
  quotaRemainingDay: number | null;
  quotaRemainingMonth: number | null;
  rateLimitRemaining: number | null;
  errorCode?: string;
  errorMessage?: string;
  retryAfterSeconds?: number;
}

export class GenRankClientError extends Error {
  code: string;
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, code: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "GenRankClientError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseIntHeader(h: Headers, key: string): number | null {
  const val = h.get(key);
  if (!val) return null;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

export class GenRankClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly allowedOrigin: string;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRequests: number;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly etagStore: Map<string, { etag: string; body: unknown; staleAt: string | null }>;
  private readonly timeoutMs: number;
  private requestCount = 0;

  constructor(opts: GenRankClientOptions = {}) {
    if (typeof window !== "undefined") {
      throw new Error("GenRankClient는 서버 또는 빌드 스크립트에서만 실행할 수 있습니다 (CORS 미지원 · 키 보호).");
    }
    const key = (opts.apiKey ?? process.env.GENRANK_API_KEY ?? "").trim();
    if (!key) {
      throw new GenRankClientError(
        "GENRANK_API_KEY 환경 변수가 설정되지 않았습니다.",
        "MISSING_API_KEY",
        401
      );
    }
    this.apiKey = key;
    this.baseUrl = (opts.baseUrl ?? GENRANK_BASE_URL).replace(/\/+$/, "");
    this.allowedOrigin = new URL(this.baseUrl).origin;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.maxRequests = opts.maxRequests ?? 80;
    this.sleepImpl = opts.sleepImpl ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.etagStore = opts.etagStore ?? new Map();
    this.timeoutMs = 15_000;
  }

  private resolveSafeUrl(pathOrUrl: string): string {
    const candidate = pathOrUrl.startsWith("http")
      ? pathOrUrl
      : `${this.baseUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new GenRankClientError(`잘못된 API URL: ${pathOrUrl}`, "INVALID_URL", 400);
    }
    if (parsed.origin !== this.allowedOrigin || !parsed.pathname.startsWith("/api/v2/")) {
      throw new GenRankClientError(
        `허용되지 않은 리다이렉트/호스트입니다: ${parsed.origin}${parsed.pathname}`,
        "DISALLOWED_ORIGIN",
        403
      );
    }
    return parsed.toString();
  }

  getRequestsUsed(): number {
    return this.requestCount;
  }

  getRemainingBudget(): number {
    return Math.max(0, this.maxRequests - this.requestCount);
  }

  async get<T = unknown>(
    pathWithQuery: string,
    opts: { allowRetryOnce?: boolean; followRedirectOnce?: boolean } = {}
  ): Promise<GenRankFetchResult<T>> {
    if (this.requestCount >= this.maxRequests) {
      throw new GenRankClientError(
        `호출 예산 상한(${this.maxRequests}건)에 도달해 요청을 중단했습니다.`,
        "BUDGET_EXCEEDED",
        429
      );
    }

    const url = this.resolveSafeUrl(pathWithQuery);

    const cached = this.etagStore.get(url);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    if (cached?.etag) {
      headers["If-None-Match"] = cached.etag;
    }

    this.requestCount += 1;
    const res = await this.fetchImpl(url, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(this.timeoutMs) : undefined,
    });

    const quotaRemainingDay = parseIntHeader(res.headers, "X-Quota-Remaining");
    const quotaRemainingMonth = parseIntHeader(res.headers, "X-Quota-Month-Remaining");
    const rateLimitRemaining = parseIntHeader(res.headers, "X-RateLimit-Remaining");
    const staleAt = res.headers.get("X-GenRank-Stale");
    const responseEtag = res.headers.get("ETag");

    if (res.status === 304 && cached) {
      return {
        status: 304,
        data: cached.body as T,
        etag: cached.etag,
        staleAt: staleAt ?? cached.staleAt,
        fromCache: true,
        quotaRemainingDay,
        quotaRemainingMonth,
        rateLimitRemaining,
      };
    }

    if (res.status === 301 && (opts.followRedirectOnce ?? true)) {
      const body = (await res.json().catch(() => ({}))) as {
        redirected_to?: { id: string; slug: string };
      };
      const location = res.headers.get("Location");
      if (location) {
        const nextUrl = location.startsWith("http") ? location : `${this.baseUrl}${location.replace(/^\/api\/v2/, "")}`;
        const redirected = await this.get<T>(nextUrl, {
          allowRetryOnce: opts.allowRetryOnce,
          followRedirectOnce: false,
        });
        return { ...redirected, redirectedTo: body.redirected_to };
      }
      throw new GenRankClientError("엔티티가 병합(301)되었으나 Location 헤더가 없습니다.", "MERGED_NO_LOCATION", 301);
    }

    if (res.status === 410) {
      return {
        status: 410,
        data: null,
        etag: null,
        staleAt: null,
        fromCache: false,
        quotaRemainingDay,
        quotaRemainingMonth,
        rateLimitRemaining,
        errorCode: "GONE",
        errorMessage: "해당 엔티티는 GenRank 지수에서 삭제되었습니다.",
      };
    }

    if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        retry_after_seconds?: number;
      };
      const retryHeader = parseIntHeader(res.headers, "Retry-After");
      const waitSec = retryHeader ?? body.retry_after_seconds ?? 60;
      const code = body.code ?? "RATE_LIMITED";

      // Only wait & retry once for short per-minute RATE_LIMITED (never retry QUOTA_EXCEEDED!)
      if (code === "RATE_LIMITED" && (opts.allowRetryOnce ?? true) && waitSec > 0 && waitSec <= 65) {
        await this.sleepImpl(waitSec * 1000);
        return this.get<T>(pathWithQuery, {
          allowRetryOnce: false,
          followRedirectOnce: opts.followRedirectOnce,
        });
      }
      throw new GenRankClientError(
        body.error ?? `요청 한도 초과(${code}): ${waitSec}초 후 재시도하세요.`,
        code,
        429,
        waitSec
      );
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      throw new GenRankClientError(
        body.error ?? `GenRank API 오류 (HTTP ${res.status})`,
        body.code ?? `HTTP_${res.status}`,
        res.status
      );
    }

    const data = (await res.json()) as T;
    if (responseEtag) {
      this.etagStore.set(url, { etag: responseEtag, body: data, staleAt });
    }
    return {
      status: res.status,
      data,
      etag: responseEtag,
      staleAt,
      fromCache: false,
      quotaRemainingDay,
      quotaRemainingMonth,
      rateLimitRemaining,
    };
  }
}
