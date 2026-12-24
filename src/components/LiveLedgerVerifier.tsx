"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_TIMEOUT_MS,
  LiveFetchError,
  explainFetchError,
  fetchWithDiagnostics,
  type ErrorExplanation,
} from "@/lib/live-fetch";
import type { EolCycle } from "@/lib/eol-cycles";
import { StatePanel } from "./ui";

type Ecosystem = "npm" | "PyPI" | "Go";

interface LookupResult {
  query: string;
  ecosystem: string;
  checkedAt: string;
  /** null = not listed, Error = the service did not answer */
  eol: { latest: string; active: number; nearest: string | null; url: string } | null | LiveFetchError;
  osv: { total: number; latestId: string } | null | LiveFetchError;
}

interface Props {
  /** inline: re-check one tracked tool. lookup: free search for untracked names. */
  mode?: "inline" | "lookup";
  defaultQuery?: string;
  eolProductSlug?: string | null;
  osvPackage?: { ecosystem: string; name: string } | null;
}

type Phase = "idle" | "loading" | "slow" | "ready" | "empty" | "error";

/** 404 means "not listed", which is an answer. Everything else is a failure. */
async function orMissing<T>(run: Promise<T>): Promise<T | null | LiveFetchError> {
  try {
    return await run;
  } catch (err) {
    if (!(err instanceof LiveFetchError) || err.kind === "aborted") throw err;
    return err.kind === "not_found" || err.status === 400 ? null : err;
  }
}

function summarizeEol(rows: EolCycle[], slug: string) {
  const today = new Date().toISOString().slice(0, 10);
  const active = rows.filter((c) => c.eol === false || (typeof c.eol === "string" && c.eol >= today));
  const dates = active.flatMap((c) => (typeof c.eol === "string" ? [c.eol] : [])).sort();
  return {
    latest: String(rows[0].cycle),
    active: active.length,
    nearest: dates[0] ?? null,
    url: `https://endoflife.date/${encodeURIComponent(slug)}`,
  };
}

export function LiveLedgerVerifier({
  mode = "lookup",
  defaultQuery = "",
  eolProductSlug = null,
  osvPackage = null,
}: Props) {
  const [query, setQuery] = useState(defaultQuery);
  const [ecosystem, setEcosystem] = useState<Ecosystem>("npm");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<ErrorExplanation | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setQuery(defaultQuery);
    setPhase("idle");
    setResult(null);
  }, [defaultQuery]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function run(term = query, eco: string = ecosystem) {
    const name = term.trim();
    if (!name) {
      setError({ title: "이름이 비어 있습니다", detail: "조회할 도구나 패키지 이름을 적어 주세요. 예: nginx, django, fastify" });
      setPhase("error");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("loading");
    setResult(null);

    const slug =
      mode === "inline" ? eolProductSlug : name.toLowerCase().replace(/^@[^/]+\//, "").replace(/[^a-z0-9._-]/g, "");
    const pkg = mode === "inline" ? osvPackage : { ecosystem: eco, name };
    const opts = {
      signal: controller.signal,
      onSlow: () => setPhase((p) => (p === "loading" ? "slow" : p)),
    };

    try {
      const [eolRows, osvRows] = await Promise.all([
        slug
          ? orMissing(
              fetchWithDiagnostics<EolCycle[]>(`https://endoflife.date/api/${encodeURIComponent(slug)}.json`, opts)
            )
          : null,
        pkg
          ? orMissing(
              fetchWithDiagnostics<{ vulns?: Array<{ id: string }> }>("https://api.osv.dev/v1/query", {
                ...opts,
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ package: pkg }),
              })
            )
          : null,
      ]);
      if (abortRef.current !== controller) return;

      if (eolRows instanceof LiveFetchError && (osvRows instanceof LiveFetchError || !pkg)) {
        setError(explainFetchError(eolRows, "endoflife.date와 OSV.dev"));
        setPhase("error");
        return;
      }
      const next: LookupResult = {
        query: name,
        ecosystem: pkg?.ecosystem ?? "",
        checkedAt: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
        eol: Array.isArray(eolRows) && eolRows.length > 0 ? summarizeEol(eolRows, slug!) : eolRows instanceof LiveFetchError ? eolRows : null,
        osv:
          osvRows instanceof LiveFetchError
            ? osvRows
            : osvRows?.vulns?.length
            ? { total: osvRows.vulns.length, latestId: osvRows.vulns[0].id }
            : null,
      };
      setResult(next);
      setPhase(next.eol || next.osv ? "ready" : "empty");
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err instanceof LiveFetchError && err.kind === "aborted") {
        setPhase("idle");
        return;
      }
      setError(
        explainFetchError(
          err instanceof LiveFetchError ? err : new LiveFetchError("http_error", String(err), { url: "" }),
          "외부 원장"
        )
      );
      setPhase("error");
    }
  }

  const busy = phase === "loading" || phase === "slow";
  const cancel = (
    <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
      요청 취소
    </button>
  );

  return (
    <section
      className={mode === "inline" ? "live live-inline" : "live"}
      aria-label={mode === "inline" ? "외부 원장 다시 확인" : "추적하지 않는 도구 조회"}
      data-fetch-state={phase}
    >
      {mode === "inline" ? (
        <div className="live-head">
          <p>저장된 값이 지금도 맞는지 endoflife.date와 OSV.dev에 직접 물어봅니다.</p>
          <button type="button" className="btn" disabled={busy} onClick={() => run(defaultQuery)}>
            {busy ? "확인 중" : "지금 다시 확인"}
          </button>
        </div>
      ) : (
        <>
          <h3 className="sub-title">목록에 없는 도구 조회</h3>
          <form
            className="live-form"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <label htmlFor="live-pkg-input" className="sr-only">
              도구 또는 패키지 이름
            </label>
            <input
              id="live-pkg-input"
              className="field"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="nginx, django, fastify"
              autoCapitalize="none"
              spellCheck={false}
            />
            <label htmlFor="live-eco-select" className="sr-only">
              패키지 저장소
            </label>
            <select
              id="live-eco-select"
              className="field field-select"
              value={ecosystem}
              onChange={(e) => setEcosystem(e.target.value as Ecosystem)}
            >
              <option value="npm">npm</option>
              <option value="PyPI">PyPI</option>
              <option value="Go">Go</option>
            </select>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "조회 중" : "조회"}
            </button>
          </form>
        </>
      )}

      {phase === "loading" ? (
        <StatePanel kind="loading" title="endoflife.date와 OSV.dev를 조회하고 있습니다" actions={cancel} />
      ) : null}
      {phase === "slow" ? (
        <StatePanel kind="slow" title="응답이 2.5초 넘게 늦어지고 있습니다" actions={cancel}>
          최대 {DEFAULT_TIMEOUT_MS / 1000}초까지 기다린 뒤 자동으로 멈춥니다.
        </StatePanel>
      ) : null}
      {phase === "error" && error ? (
        <StatePanel
          kind="error"
          title={error.title}
          actions={
            <>
              <button type="button" className="btn" onClick={() => run(mode === "inline" ? defaultQuery : query)}>
                다시 시도
              </button>
              {mode === "inline" ? (
                <button type="button" className="btn" onClick={() => setPhase("idle")}>
                  저장된 스냅샷으로 계속
                </button>
              ) : null}
            </>
          }
        >
          {error.detail}
        </StatePanel>
      ) : null}
      {phase === "empty" && result ? (
        <StatePanel kind="empty" title={`${result.query}: 등재된 기록이 없습니다`}>
          {mode === "inline"
            ? "두 원장 모두 이 도구를 다루지 않습니다. 이 화면의 공식 문서 링크로 확인하세요."
            : "endoflife.date에도 OSV.dev에도 없습니다. 철자나 패키지 저장소(npm, PyPI, Go)를 바꿔 보세요."}
        </StatePanel>
      ) : null}
      {phase === "ready" && result ? (
        <dl className="live-result" role="status">
          <div>
            <dt>지원 주기</dt>
            <dd>
              {result.eol instanceof LiveFetchError ? (
                "endoflife.date가 응답하지 않았습니다"
              ) : result.eol ? (
                <>
                  최신 {result.eol.latest}, 지원 중인 버전 {result.eol.active}개
                  {result.eol.nearest ? `, 가장 가까운 종료일 ${result.eol.nearest}` : ""}{" "}
                  <a href={result.eol.url} rel="noopener noreferrer">
                    endoflife.date
                  </a>
                </>
              ) : (
                "등재 안 됨"
              )}
            </dd>
          </div>
          <div>
            <dt>보안 권고</dt>
            <dd>
              {result.osv instanceof LiveFetchError
                ? "OSV.dev가 응답하지 않았습니다"
                : result.osv
                ? `${result.ecosystem} 누적 ${result.osv.total}건 (${result.osv.latestId}). 버전을 지정하지 않은 전체 기록입니다.`
                : "OSV.dev에 기록 없음"}
            </dd>
          </div>
          <div>
            <dt>확인 시각</dt>
            <dd>{result.checkedAt}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
}
