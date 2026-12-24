"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SITE_URL } from "@/lib/autopsy-engine";
import { readBasket, writeBasket } from "@/lib/basket-storage";
import { formatDday, type EolCyclesFile } from "@/lib/eol-cycles";
import type { RepoSnapshot } from "@/lib/github-repo";
import { LiveFetchError, explainFetchError } from "@/lib/live-fetch";
import type { DeclaredPackage, ManifestAnalysis, ManifestFile } from "@/lib/manifest-parse";
import { buildBaselineCompose } from "@/lib/patch-generator";
import { readRepos, saveRepo, type WatchedRepo } from "@/lib/repo-watch";
import { acceptedPlans, assessStack, stackTotals, type StackItem } from "@/lib/stack-assess";
import type { ToolAutopsy } from "@/lib/types";
import { checkDeclaredVersions, isFlagged, type VersionReport } from "@/lib/version-check";
import { LedgerTable } from "./LedgerTable";
import { DocsPanel, GatePanel, PatchPanel, ReceiptPanel } from "./OutputPanels";
import { CopyButton, StatePanel, Tabs } from "./ui";

export interface AutopsyResult {
  /** Changes on every run so panels start fresh */
  id: number;
  origin: "example" | "sample" | "repo" | "paste" | "picked";
  target: string;
  files: ManifestFile[];
  analysis: ManifestAnalysis;
  repo: RepoSnapshot | null;
}

type OutputTab = "patch" | "gate" | "receipt" | "docs";

const OUTPUT_TABS: Array<{ key: OutputTab; label: string }> = [
  { key: "patch", label: "git diff 패치" },
  { key: "gate", label: "PR 게이트" },
  { key: "receipt", label: "영수증 PNG" },
  { key: "docs", label: "문서·일정" },
];

export function StackReport({
  result,
  bySlug,
  products,
  week,
  refMs,
  onLookup,
}: {
  result: AutopsyResult;
  bySlug: Record<string, ToolAutopsy>;
  products: EolCyclesFile["products"];
  week: string;
  refMs: number;
  onLookup: (term: string) => void;
}) {
  const items = useMemo(
    () => assessStack(result.analysis.tools, bySlug, products, refMs),
    [result, bySlug, products, refMs]
  );
  const slugs = useMemo(() => items.map((i) => i.slug), [items]);
  const swappable = useMemo(() => items.filter((i) => i.swap).map((i) => i.slug), [items]);
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<OutputTab>("patch");

  const [versionReport, setVersionReport] = useState<VersionReport | null>(null);
  const flaggedVersions = versionReport?.rows.filter(isFlagged).length ?? 0;

  const accepted = useMemo(() => new Set(swappable.filter((s) => !rejected.has(s))), [swappable, rejected]);
  const plans = useMemo(() => acceptedPlans(items, accepted), [items, accepted]);
  const totals = useMemo(() => stackTotals(items, accepted), [items, accepted]);

  const isBaseline = result.origin === "picked" || result.files.every((f) => f.path === "붙여넣은 글");
  const patchFiles = useMemo(() => {
    if (!isBaseline) return result.files;
    const baseline = buildBaselineCompose(slugs);
    return baseline ? [baseline] : [];
  }, [isBaseline, result.files, slugs]);
  const sourceNames = useMemo(
    () => (result.origin === "picked" ? [] : result.analysis.readFiles),
    [result]
  );

  return (
    <section className="report" aria-labelledby="report-title">
      <ReportHead result={result} items={items} totals={totals} week={week} acceptedCount={accepted.size} flaggedVersions={flaggedVersions} />

      {items.length > 0 ? <LedgerTable items={items} week={week} /> : null}

      <Mentions result={result} bySlug={bySlug} onLookup={onLookup} />

      {result.analysis.packages.length > 0 ? (
        <VersionCheck
          packages={result.analysis.packages}
          autoStart={result.origin !== "example"}
          refMs={refMs}
          onReport={setVersionReport}
        />
      ) : null}

      <div className="outputs">
        <h3 className="sub-title">저장소에 넣을 결과물</h3>
        <Tabs tabs={OUTPUT_TABS} active={tab} onChange={setTab} label="결과물 종류" idPrefix="out" />
        <div id="out-panel" role="tabpanel" aria-labelledby={`out-tab-${tab}`} className="output-panel">
          {tab === "patch" ? (
            <PatchPanel
              items={items}
              bySlug={bySlug}
              files={patchFiles}
              isBaseline={isBaseline}
              plans={plans}
              accepted={accepted}
              totals={totals}
              week={week}
              flaggedVersions={flaggedVersions}
              onToggle={(slug) =>
                setRejected((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(slug)) next.add(slug);
                  return next;
                })
              }
              onToggleAll={() => setRejected(accepted.size === swappable.length ? new Set(swappable) : new Set())}
            />
          ) : tab === "gate" ? (
            <GatePanel slugs={slugs} />
          ) : tab === "receipt" ? (
            <ReceiptPanel
              target={result.target}
              sources={sourceNames}
              week={week}
              items={items}
              plans={plans}
              totals={totals}
            />
          ) : items.length > 0 ? (
            <DocsPanel items={items} />
          ) : (
            <p className="panel-empty">추적하는 도구가 없어 만들 문서가 없습니다.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- slip header ---------- */

function ReportHead({
  result,
  items,
  totals,
  week,
  acceptedCount,
  flaggedVersions,
}: {
  result: AutopsyResult;
  items: StackItem[];
  totals: { before: number; after: number };
  week: string;
  acceptedCount: number;
  /** Declared packages with an advisory or ended support; 0 until the live check has answered */
  flaggedVersions: number;
}) {
  const { repo } = result;
  const [message, setMessage] = useState("");
  const [previous, setPrevious] = useState<WatchedRepo | null>(null);

  useEffect(() => {
    setMessage("");
    setPrevious(repo ? readRepos().find((r) => r.repo.toLowerCase() === repo.fullName.toLowerCase()) ?? null : null);
  }, [repo, result.id]);

  function save() {
    const slugs = items.map((i) => i.slug);
    if (repo) {
      const ok = saveRepo({
        repo: repo.fullName,
        slugs,
        warnings: totals.before,
        week,
        savedAt: new Date().toLocaleDateString("sv-SE"),
      });
      setMessage(
        ok
          ? "이 브라우저에 저장했습니다. 다음에 오면 경고가 늘었는지 바로 비교해 드립니다."
          : "이 브라우저가 저장을 막고 있습니다. 대신 결과 링크를 복사해 두세요."
      );
    } else {
      const list = writeBasket([...readBasket(), ...slugs]);
      setMessage(`내 스택에 담았습니다. 지금 ${list.length}개를 지켜보고 있습니다.`);
    }
  }

  const share = repo ? `${SITE_URL}/?repo=${repo.fullName}` : `${SITE_URL}/?stack=${items.map((i) => i.slug).join(",")}`;
  const change = previous ? totals.before - previous.warnings : 0;

  // GenRank.com API-driven blindspot summary for the detected stack
  const koRanks = items.map((i) => i.autopsy.tool.ranks.ko.rank).filter((r): r is number => r !== null);
  const avgKoRank = koRanks.length > 0 ? (koRanks.reduce((a, b) => a + b, 0) / koRanks.length).toFixed(1) : null;
  const maxSpreadItem = items
    .map((i) => ({ name: i.autopsy.tool.name, spread: i.autopsy.rank_spread, ranks: i.autopsy.tool.ranks }))
    .filter((x): x is { name: string; spread: number; ranks: ToolAutopsy["tool"]["ranks"] } => x.spread !== null && x.spread >= 5)
    .sort((a, b) => b.spread - a.spread)[0];
  const zeroMentionCount = items.reduce(
    (sum, i) => sum + i.autopsy.tool.risk_signals.filter((s) => s.mentioned_count === 0).length,
    0
  );
  const totalAnalyzedAnswers = items.reduce(
    (sum, i) => sum + (i.autopsy.tool.risk_signals[0]?.total_answers ?? 0),
    0
  );

  return (
    <header className="slip-head">
      <div className="verdict">
        <p className="slip-label">{result.origin === "example" ? "예시 결과" : "부검 결과"}</p>
        <h2 id="report-title" className="slip-target">
          {repo ? (
            <a href={repo.htmlUrl} rel="noopener noreferrer">
              {repo.fullName}
            </a>
          ) : (
            result.target
          )}
        </h2>
        <p className="verdict-line">
          {items.length === 0 ? (
            <>추적하는 18개 도구는 없습니다. 아래에서 선언된 패키지를 버전별로 대조했습니다.</>
          ) : totals.before === 0 ? (
            <>
              추적 도구 {items.length}개에는 <strong className="num-pine">경고가 없습니다</strong>
            </>
          ) : (
            <>
              도구 {items.length}개에서 <strong className="num-risk">경고 {totals.before}건</strong>
              {acceptedCount > 0 && totals.after < totals.before ? (
                <>
                  , 교체 {acceptedCount}개를 적용하면 <strong className="num-pine">{totals.after}건</strong>
                </>
              ) : null}
            </>
          )}
        </p>
        {items.length > 0 && (avgKoRank || zeroMentionCount > 0) ? (
          <p className="genrank-verdict">
            <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
              GenRank.com {week} 주
            </a>{" "}
            실측:
            {avgKoRank ? <> 한국어 AI 평균 <strong className="num">{avgKoRank}위</strong> 추천</> : null}
            {maxSpreadItem ? (
              <>
                {" · "}언어권 최대 <strong className="num">{maxSpreadItem.spread}계단</strong> 격차 ({maxSpreadItem.name}{" "}
                <span className="num">
                  ko {maxSpreadItem.ranks.ko.rank ?? "-"}위 / ja {maxSpreadItem.ranks.ja.rank ?? "-"}위
                </span>
                )
              </>
            ) : null}
            {zeroMentionCount > 0 ? (
              <>
                {" · "}AI 답변 <span className="num">{totalAnalyzedAnswers}편</span> 중 핵심 위험{" "}
                <strong className="num-ochre">{zeroMentionCount}개 항목 0회 언급</strong>
              </>
            ) : null}
          </p>
        ) : null}
        {flaggedVersions > 0 ? (
          <p className="slip-change">
            적어 둔 패키지 <strong className="num-risk">{flaggedVersions}개</strong>는 버전을 올려야 합니다. 아래에 버전별 권고를 적었습니다.
          </p>
        ) : null}
        {previous ? (
          <p className="slip-change">
            {previous.savedAt}에 저장할 때는 {previous.warnings}건이었습니다.{" "}
            {change > 0 ? `그 뒤로 ${change}건 늘었습니다.` : change < 0 ? `그 뒤로 ${-change}건 줄었습니다.` : "그대로입니다."}
          </p>
        ) : null}
        {repo?.archived ? <p className="slip-change num-risk">이 저장소는 보관 처리되어 더 이상 관리되지 않습니다.</p> : null}
        {repo && repo.failedFiles.length > 0 ? (
          <p className="slip-change num-ochre">내려받지 못한 파일: {repo.failedFiles.join(", ")}. 이 파일의 도구는 빠져 있습니다.</p>
        ) : null}
      </div>
      <div className="slip-side">
        <dl className="facts">
          <div>
            <dt>읽은 파일</dt>
            <dd className="mono">
              {result.origin === "picked" ? "직접 고른 조합" : result.analysis.readFiles.join(", ") || "없음 (설정 폴더만 확인)"}
            </dd>
          </div>
          <div>
            <dt>측정 주</dt>
            <dd>
              <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
                GenRank.com
              </a>{" "}
              {week}
            </dd>
          </div>
        </dl>
        {items.length > 0 ? (
          <div className="actions">
            <button type="button" className="btn" onClick={save}>
              {repo ? "이 저장소 지켜보기" : "내 스택에 담기"}
            </button>
            <CopyButton text={share} label="결과 링크 복사" />
          </div>
        ) : null}
        <p className="fine" role="status">
          {message}
        </p>
      </div>
    </header>
  );
}

function Mentions({
  result,
  bySlug,
  onLookup,
}: {
  result: AutopsyResult;
  bySlug: Record<string, ToolAutopsy>;
  onLookup: (term: string) => void;
}) {
  const { readmeMentions, unrecognized } = result.analysis;
  if (readmeMentions.length === 0 && unrecognized.length === 0) return null;
  return (
    <div className="mentions">
      {readmeMentions.length > 0 ? (
        <p>
          README에는 {readmeMentions.map((s) => bySlug[s]?.tool.name ?? s).join(", ")}도 나오지만, 의존성 파일에는 없어 경고에 넣지 않았습니다.
        </p>
      ) : null}
      {unrecognized.length > 0 ? (
        <p>
          목록에 없는 이름:{" "}
          {unrecognized.map((name) => (
            <button key={name} type="button" className="link-btn" onClick={() => onLookup(name)}>
              {name} 조회
            </button>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- live check of declared versions ---------- */

function VersionCheck({
  packages,
  autoStart,
  refMs,
  onReport,
}: {
  packages: DeclaredPackage[];
  autoStart: boolean;
  refMs: number;
  onReport: (report: VersionReport | null) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "loading" | "slow" | "error" | "ready">("idle");
  const [report, setReport] = useState<VersionReport | null>(null);
  const [failure, setFailure] = useState<{ title: string; detail: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function run() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("loading");
    setReport(null);
    onReport(null);
    try {
      const next = await checkDeclaredVersions(packages, {
        signal: controller.signal,
        refMs,
        onSlow: () => setPhase((p) => (p === "loading" ? "slow" : p)),
      });
      if (abortRef.current !== controller) return;
      const nothingAnswered = next.failures.length > 0 && next.rows.every((r) => r.osv.status !== "ok" && r.eol.status !== "ok");
      if (nothingAnswered) {
        setFailure(explainFetchError(next.failures[0].error, next.failures.map((f) => f.source).join("와 ")));
        setPhase("error");
        return;
      }
      setReport(next);
      onReport(next);
      setPhase("ready");
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err instanceof LiveFetchError && err.kind === "aborted") {
        setPhase("idle");
        return;
      }
      setFailure({ title: "대조하지 못했습니다", detail: "잠시 뒤 다시 시도해 주세요." });
      setPhase("error");
    }
  }

  useEffect(() => {
    setShowAll(false);
    if (autoStart) run();
    else setPhase("idle");
    return () => abortRef.current?.abort();
    // Runs once per result: `packages` is a new array for every autopsy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packages, autoStart]);

  const flagged = report?.rows.filter(isFlagged) ?? [];
  const rows = showAll ? report?.rows ?? [] : flagged;
  const cancel = (
    <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
      요청 취소
    </button>
  );

  return (
    <div className="versions" data-fetch-state={phase}>
      <h3 className="sub-title">적어 둔 버전 그대로 대조</h3>
      {phase === "idle" ? (
        <div className="versions-idle">
          <p>선언된 패키지 {packages.length}개를 OSV.dev와 endoflife.date에서 버전별로 확인합니다.</p>
          <button type="button" className="btn" onClick={run}>
            실시간 대조 실행
          </button>
        </div>
      ) : null}
      {phase === "loading" ? (
        <StatePanel kind="loading" title={`패키지 ${packages.length}개를 OSV.dev와 endoflife.date에서 확인하고 있습니다`} actions={cancel} />
      ) : null}
      {phase === "slow" ? (
        <StatePanel kind="slow" title="응답이 2.5초 넘게 늦어지고 있습니다" actions={cancel}>
          위 판정표는 저장된 원장 기준이라 기다리지 않고 바로 볼 수 있습니다.
        </StatePanel>
      ) : null}
      {phase === "error" && failure ? (
        <StatePanel
          kind="error"
          title={failure.title}
          actions={
            <>
              <button type="button" className="btn" onClick={run}>
                다시 시도
              </button>
              <button type="button" className="btn" onClick={() => setPhase("idle")}>
                저장된 스냅샷으로 계속
              </button>
            </>
          }
        >
          {failure.detail}
        </StatePanel>
      ) : null}
      {phase === "ready" && report ? (
        <>
          <p className="versions-sum">
            {report.rows.length}개 가운데 <strong className={flagged.length > 0 ? "num-ochre" : "num-pine"}>{flagged.length}개</strong>에서
            권고나 지원 종료를 찾았습니다. 범위로 적힌 버전은 가장 낮은 버전으로 계산했으니, 잠금 파일의 실제 설치 버전은 더 안전할 수 있습니다.
          </p>
          {report.failures.map((f) => (
            <p key={f.source} className="num-ochre">
              {f.source}가 응답하지 않아 그 항목은 비워 뒀습니다.{" "}
              <button type="button" className="link-btn" onClick={run}>
                다시 시도
              </button>
            </p>
          ))}
          {rows.length > 0 ? (
            <ul className="version-list">
              {rows.map((r) => (
                <li key={`${r.pkg.path}:${r.pkg.line}:${r.pkg.name}`}>
                  <span className="v-name">
                    <code>{r.pkg.name}</code> <span className="num">{r.pkg.version ?? "버전 없음"}</span>
                    {r.pkg.dev ? <span className="muted"> 개발용</span> : null}
                  </span>
                  <span className="v-where">
                    {r.pkg.path}
                    {r.pkg.line ? `:${r.pkg.line}` : ""}
                  </span>
                  <span className="v-osv">
                    {r.osv.ids.length > 0 ? (
                      <a href={`https://osv.dev/vulnerability/${r.osv.ids[0]}`} rel="noopener noreferrer" className="num-risk">
                        권고 {r.osv.ids.length}
                        {r.osv.more ? "+" : ""}건
                      </a>
                    ) : r.osv.status === "ok" ? (
                      "권고 없음"
                    ) : r.osv.status === "failed" ? (
                      "확인 못 함"
                    ) : (
                      <span className="muted">권고 대조 안 함</span>
                    )}
                  </span>
                  <span className="v-eol">
                    {r.eol.status === "ok" && r.eol.sourceUrl ? (
                      <a
                        href={r.eol.sourceUrl}
                        rel="noopener noreferrer"
                        className={r.eol.ended ? "num-risk" : r.eol.days !== null && r.eol.days <= 120 ? "num-ochre" : undefined}
                      >
                        {r.eol.date
                          ? `${r.eol.cycle} 버전 지원 ${r.eol.date}까지 (${formatDday(r.eol.days!)})`
                          : r.eol.ended
                          ? `${r.eol.cycle} 지원 끝남`
                          : `${r.eol.cycle} 종료일 미정`}
                      </a>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="actions">
            {report.rows.length > flagged.length ? (
              <button type="button" className="btn" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "문제 있는 것만 보기" : `전체 ${report.rows.length}개 보기`}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={run}>
              다시 확인
            </button>
          </div>
          {report.skipped > 0 ? <p className="fine">한 번에 60개까지 확인합니다. 개발용 패키지 위주로 {report.skipped}개가 빠졌습니다.</p> : null}
        </>
      ) : null}
    </div>
  );
}
