"use client";

import { useState, useRef, useEffect } from "react";

interface LiveQueryResult {
  query: string;
  checkedAt: string;
  elapsedMs: number;
  eol: {
    status: "ok" | "empty" | "error";
    latestCycle?: string;
    activeCount?: number;
    nearestEol?: string | null;
    errorMessage?: string;
    sourceUrl?: string;
  };
  osv: {
    status: "ok" | "empty" | "error";
    ecosystem: string;
    totalCount?: number;
    latestId?: string | null;
    errorMessage?: string;
  };
  snapshotStatus?: {
    editionWeek?: string;
    liveSynced?: boolean;
  };
}

interface Props {
  /** Optional prefilled tool/package name from currently selected tool or unrecognized paste candidate */
  defaultQuery?: string;
  /** Optional endoflife.date product slug if known */
  eolProductSlug?: string | null;
  /** Optional OSV ecosystem/package if known */
  osvPackage?: { ecosystem: string; name: string } | null;
  /** Compact inline mode inside AutopsyView vs full lookup mode */
  mode?: "inline" | "lookup";
}

const SLOW_THRESHOLD_MS = 2500;
const TIMEOUT_MS = 9000;

function extractProductFromApiUrl(apiUrl: string | undefined): string | null {
  if (!apiUrl) return null;
  const m = apiUrl.match(/\/api\/([a-z0-9._-]+)\.json/i);
  return m ? m[1] : null;
}

export function LiveLedgerVerifier({
  defaultQuery = "",
  eolProductSlug = null,
  osvPackage = null,
  mode = "lookup",
}: Props) {
  const [query, setQuery] = useState(defaultQuery);
  const [ecosystem, setEcosystem] = useState<"npm" | "PyPI" | "Go">(
    (osvPackage?.ecosystem as "npm" | "PyPI" | "Go") || "npm"
  );
  const [phase, setPhase] = useState<"idle" | "loading" | "slow" | "success" | "empty" | "error">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [result, setResult] = useState<LiveQueryResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setQuery(defaultQuery);
    setPhase("idle");
    setResult(null);
    setErrorDetail("");
  }, [defaultQuery, eolProductSlug, osvPackage?.name]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function clearTimers() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function cancelRequest() {
    abortRef.current?.abort();
    clearTimers();
    setPhase("idle");
    setErrorDetail("");
  }

  async function runVerification(overrideTerm?: string) {
    const rawTerm = (overrideTerm ?? query).trim();
    if (!rawTerm) {
      setPhase("error");
      setErrorDetail("조회할 오픈소스 또는 패키지 이름을 입력해 주세요. (예: nginx, django, fastify)");
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase("error");
      setErrorDetail("현재 오프라인 상태입니다. 네트워크 연결을 확인한 뒤 다시 시도하거나, 저장된 스냅샷 결과를 계속 확인하세요.");
      return;
    }

    abortRef.current?.abort();
    clearTimers();

    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();
    setPhase("loading");
    setElapsedSec(0);
    setErrorDetail("");
    setResult(null);

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setElapsedSec(Math.floor(elapsed / 1000));
      if (elapsed >= SLOW_THRESHOLD_MS) {
        setPhase((prev) => (prev === "loading" ? "slow" : prev));
      }
    }, 400);

    const timeoutHandle = setTimeout(() => {
      controller.abort("timeout");
    }, TIMEOUT_MS);

    try {
      const normalized = rawTerm.toLowerCase().replace(/[^a-z0-9._/@-]/g, "");
      const eolSlug =
        mode === "inline"
          ? eolProductSlug || extractProductFromApiUrl(undefined) || normalized
          : normalized.replace(/^@[^/]+\//, "");
      const osvPkgName = mode === "inline" && osvPackage ? osvPackage.name : rawTerm;
      const osvEco = mode === "inline" && osvPackage ? osvPackage.ecosystem : ecosystem;

      const [eolRes, osvRes, statusRes] = await Promise.allSettled([
        fetch(`https://endoflife.date/api/${encodeURIComponent(eolSlug)}.json`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        }),
        fetch("https://api.osv.dev/v1/query", {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ package: { name: osvPkgName, ecosystem: osvEco } }),
        }),
        fetch("/api/status", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        }),
      ]);

      clearTimeout(timeoutHandle);
      clearTimers();

      let eolOut: LiveQueryResult["eol"] = { status: "empty" };
      let osvOut: LiveQueryResult["osv"] = { status: "empty", ecosystem: osvEco };
      let networkFailureCount = 0;

      // Parse endoflife.date
      if (eolRes.status === "fulfilled") {
        if (eolRes.value.status === 200) {
          const cycles = (await eolRes.value.json()) as Array<{
            cycle?: string;
            eol?: string | boolean;
          }>;
          if (Array.isArray(cycles) && cycles.length > 0) {
            const today = new Date().toISOString().slice(0, 10);
            const active = cycles.filter(
              (c) => c.eol === false || (typeof c.eol === "string" && c.eol >= today)
            );
            const datedActive = active
              .map((c) => (typeof c.eol === "string" ? c.eol : null))
              .filter((d): d is string => Boolean(d))
              .sort();
            eolOut = {
              status: "ok",
              latestCycle: String(cycles[0].cycle ?? "-"),
              activeCount: active.length,
              nearestEol: datedActive[0] ?? null,
              sourceUrl: `https://endoflife.date/${encodeURIComponent(eolSlug)}`,
            };
          } else {
            eolOut = { status: "empty" };
          }
        } else if (eolRes.value.status === 404) {
          eolOut = { status: "empty" };
        } else {
          networkFailureCount += 1;
          eolOut = {
            status: "error",
            errorMessage: `endoflife.date HTTP ${eolRes.value.status}`,
          };
        }
      } else {
        networkFailureCount += 1;
        eolOut = { status: "error", errorMessage: "endoflife.date 연결 실패" };
      }

      // Parse OSV.dev
      if (osvRes.status === "fulfilled") {
        if (osvRes.value.status === 200) {
          const data = (await osvRes.value.json()) as {
            vulns?: Array<{ id?: string }>;
          };
          const vulns = Array.isArray(data.vulns) ? data.vulns : [];
          if (vulns.length > 0) {
            osvOut = {
              status: "ok",
              ecosystem: osvEco,
              totalCount: vulns.length,
              latestId: vulns[0]?.id ?? null,
            };
          } else {
            osvOut = { status: "empty", ecosystem: osvEco, totalCount: 0 };
          }
        } else if (osvRes.value.status === 400 || osvRes.value.status === 404) {
          osvOut = { status: "empty", ecosystem: osvEco };
        } else {
          networkFailureCount += 1;
          osvOut = {
            status: "error",
            ecosystem: osvEco,
            errorMessage: `OSV.dev HTTP ${osvRes.value.status}`,
          };
        }
      } else {
        networkFailureCount += 1;
        osvOut = { status: "error", ecosystem: osvEco, errorMessage: "OSV.dev 연결 실패" };
      }

      let snapStatus: LiveQueryResult["snapshotStatus"];
      if (statusRes.status === "fulfilled" && statusRes.value.ok) {
        const s = (await statusRes.value.json()) as {
          genrank?: { edition_week_ko?: string; live_synced?: boolean };
        };
        snapStatus = {
          editionWeek: s.genrank?.edition_week_ko,
          liveSynced: s.genrank?.live_synced,
        };
      }

      if (networkFailureCount >= 2) {
        setPhase("error");
        setErrorDetail(
          `외부 원장 API 호출에 실패했습니다 (${eolOut.errorMessage ?? ""} / ${osvOut.errorMessage ?? ""}). 잠시 후 다시 시도하거나 저장된 스냅샷 결과를 이용하세요.`
        );
        return;
      }

      const nextResult: LiveQueryResult = {
        query: rawTerm,
        checkedAt: new Date().toLocaleTimeString("ko-KR", { hour12: false }),
        elapsedMs: Date.now() - startedAt,
        eol: eolOut,
        osv: osvOut,
        snapshotStatus: snapStatus,
      };
      setResult(nextResult);

      if (eolOut.status === "empty" && osvOut.status === "empty") {
        setPhase("empty");
      } else {
        setPhase("success");
      }
    } catch (err) {
      clearTimeout(timeoutHandle);
      clearTimers();
      const reason = String(controller.signal.reason || (err instanceof Error ? err.message : ""));
      if (reason === "timeout") {
        setPhase("error");
        setErrorDetail(
          `외부 원장 API 응답 시간이 ${TIMEOUT_MS / 1000}초를 초과했습니다. 네트워크 상태를 확인하거나 저장된 스냅샷 결과를 먼저 확인하세요.`
        );
      } else if (err instanceof DOMException && err.name === "AbortError") {
        setPhase("idle");
      } else {
        setPhase("error");
        setErrorDetail(
          `실시간 원장 조회 중 오류가 발생했습니다 (${reason || "네트워크 오류"}). 다시 시도하거나 저장된 스냅샷 결과를 확인하세요.`
        );
      }
    }
  }

  if (mode === "inline") {
    return (
      <div className="live-inline-box">
        <div className="live-inline-head">
          <div className="text-xs text-muted">
            <strong>실시간 원장 검증:</strong> 브라우저에서 endoflife.date · OSV.dev · 배포 상태를 직접 재조회합니다.
          </div>
          <div className="live-inline-btns">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={phase === "loading" || phase === "slow"}
              onClick={() => runVerification(defaultQuery)}
            >
              {phase === "loading" || phase === "slow" ? "원장 조회 중..." : "외부 원장 실시간 재확인"}
            </button>
            {(phase === "loading" || phase === "slow") && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={cancelRequest}>
                취소
              </button>
            )}
          </div>
        </div>

        {phase === "loading" && (
          <div className="state-banner state-loading" role="status" aria-busy="true">
            <span className="spinner-dot" aria-hidden="true" />
            <span>endoflife.date 및 OSV.dev 공개 원장에서 최신 상태를 확인하고 있습니다 ({elapsedSec}초)...</span>
          </div>
        )}

        {phase === "slow" && (
          <div className="state-banner state-slow" role="status" aria-busy="true">
            <strong>응답 지연 안내 ({elapsedSec}초 경과):</strong> 외부 공개 원장 서버 응답이 평소보다 느립니다. 계속 기다리거나 취소 후 저장된 스냅샷 결과를 바로 사용할 수 있습니다.
          </div>
        )}

        {phase === "error" && (
          <div className="state-banner state-error" role="alert">
            <div>
              <strong>API 조회 실패:</strong> {errorDetail}
            </div>
            <div className="state-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => runVerification(defaultQuery)}>
                다시 시도
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhase("idle")}>
                스냅샷으로 계속 보기
              </button>
            </div>
          </div>
        )}

        {phase === "empty" && result && (
          <div className="state-banner state-empty" role="status">
            <strong>빈 결과 안내:</strong> 실시간 조회({result.checkedAt}, {result.elapsedMs}ms)에서{" "}
            <span className="mono">{result.query}</span>에 해당하는 endoflife.date 주기 및 OSV 권고가 확인되지 않았습니다. 아래 저장된 공식 원장 메모를 기준으로 확인하세요.
          </div>
        )}

        {phase === "success" && result && (
          <div className="state-banner state-ok" role="status">
            <strong>실시간 확인 완료 ({result.checkedAt} · {result.elapsedMs}ms):</strong>{" "}
            {result.eol.status === "ok"
              ? `endoflife.date 최신 ${result.eol.latestCycle} (활성 ${result.eol.activeCount}개${result.eol.nearestEol ? `, 최근접 EOL ${result.eol.nearestEol}` : ""})`
              : "endoflife.date 미등재"}{" "}
            ·{" "}
            {result.osv.status === "ok"
              ? `OSV(${result.osv.ecosystem}) 누적 ${result.osv.totalCount}건${result.osv.latestId ? ` (${result.osv.latestId})` : ""}`
              : `OSV(${result.osv.ecosystem}) 권고 0건/미매핑`}
            {result.snapshotStatus?.editionWeek ? ` · 서버 스냅샷 ${result.snapshotStatus.editionWeek} 정상` : ""}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="live-lookup-card" aria-label="미등록 오픈소스·패키지 실시간 원장 조회">
      <div className="section-heading" style={{ marginBottom: 8 }}>
        <span>원장 미등록 도구·패키지 실시간 조회</span>
        <span className="section-meta">endoflife.date + OSV.dev 직접 조회</span>
      </div>
      <p className="text-sm text-soft" style={{ margin: "0 0 12px" }}>
        추적 중인 18개 도구 외에 AI가 추천한 패키지(예: <span className="mono">nginx</span>, <span className="mono">django</span>, <span className="mono">fastify</span>)의 지원 주기(EOL)와 누적 보안 권고를 브라우저에서 즉시 확인합니다.
      </p>

      <form
        className="live-lookup-form"
        onSubmit={(e) => {
          e.preventDefault();
          runVerification();
        }}
      >
        <label htmlFor="live-pkg-input" className="sr-only">
          조회할 오픈소스 또는 패키지 이름
        </label>
        <input
          id="live-pkg-input"
          type="text"
          className="text-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="도구/패키지명 입력 (예: nginx, django, fastify)"
        />
        <label htmlFor="live-eco-select" className="sr-only">
          패키지 생태계
        </label>
        <select
          id="live-eco-select"
          className="select-input"
          value={ecosystem}
          onChange={(e) => setEcosystem(e.target.value as "npm" | "PyPI" | "Go")}
        >
          <option value="npm">npm</option>
          <option value="PyPI">PyPI</option>
          <option value="Go">Go</option>
        </select>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={phase === "loading" || phase === "slow"}
        >
          {phase === "loading" || phase === "slow" ? "조회 중..." : "실시간 조회"}
        </button>
      </form>

      <div className="chip-group" style={{ marginTop: 8, marginBottom: 0 }}>
        {["nginx", "django", "fastify", "prisma"].map((sample) => (
          <button
            key={sample}
            type="button"
            className="chip"
            onClick={() => {
              setQuery(sample);
              if (sample === "django") setEcosystem("PyPI");
              else setEcosystem("npm");
              runVerification(sample);
            }}
          >
            {sample} 바로 조회
          </button>
        ))}
      </div>

      {phase === "loading" && (
        <div className="state-banner state-loading" role="status" aria-busy="true">
          <span className="spinner-dot" aria-hidden="true" />
          <span>
            <strong className="mono">{query}</strong>의 endoflife.date · OSV.dev 원장을 조회하고 있습니다 ({elapsedSec}초)...
          </span>
        </div>
      )}

      {phase === "slow" && (
        <div className="state-banner state-slow" role="status" aria-busy="true">
          <div>
            <strong>느린 응답 안내 ({elapsedSec}초 경과):</strong> 외부 공개 API 응답이 지연되고 있습니다. 최대 {TIMEOUT_MS / 1000}초까지 기다린 뒤 자동으로 오류를 안내합니다.
          </div>
          <div className="state-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={cancelRequest}>
              요청 취소
            </button>
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className="state-banner state-error" role="alert">
          <div>
            <strong>조회 오류:</strong> {errorDetail}
          </div>
          <div className="state-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => runVerification()}>
              다시 시도
            </button>
          </div>
        </div>
      )}

      {phase === "empty" && result && (
        <div className="state-banner state-empty" role="status">
          <div>
            <strong>검색 결과 없음:</strong> <span className="mono">{result.query}</span>은(는) endoflife.date 등재 목록과 OSV.dev({result.osv.ecosystem}) 권고 데이터베이스에서 일치하는 항목을 찾지 못했습니다. 생태계(npm/PyPI/Go)를 바꾸거나 정확한 패키지 이름으로 다시 검색해 보세요.
          </div>
        </div>
      )}

      {phase === "success" && result && (
        <div className="state-banner state-ok" role="status">
          <div>
            <strong>
              <span className="mono">{result.query}</span> 실시간 원장 결과
            </strong>{" "}
            <span className="text-xs text-muted">({result.checkedAt} · {result.elapsedMs}ms)</span>
          </div>
          <ul className="live-result-list">
            <li>
              <strong>지원 주기(endoflife.date):</strong>{" "}
              {result.eol.status === "ok" ? (
                <>
                  최신 <span className="mono">{result.eol.latestCycle}</span> · 활성 주기 {result.eol.activeCount}개
                  {result.eol.nearestEol ? ` · 최근접 EOL ${result.eol.nearestEol}` : ""}{" "}
                  {result.eol.sourceUrl && (
                    <a href={result.eol.sourceUrl} rel="noopener noreferrer">
                      원문 ↗
                    </a>
                  )}
                </>
              ) : (
                "미등재(해당 없음)"
              )}
            </li>
            <li>
              <strong>보안 권고(OSV.dev / {result.osv.ecosystem}):</strong>{" "}
              {result.osv.status === "ok"
                ? `누적 ${result.osv.totalCount}건 (최근 ID: ${result.osv.latestId ?? "-"}, 버전 미지정 참고치)`
                : "누적 권고 0건 또는 미매핑"}
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
