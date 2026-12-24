"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import { extractToolsFromText } from "@/lib/tool-extract";
import { generateIcsCalendar } from "@/lib/autopsy-engine";
import { readBasket, subscribeBasket, writeBasket } from "@/lib/basket-storage";
import { AutopsyView } from "./AutopsyView";
import { LiveLedgerVerifier } from "./LiveLedgerVerifier";

interface CategoryTab {
  key: string;
  name_ko: string;
}

interface Props {
  initialSlug: string;
  autopsies: ToolAutopsy[];
  categories: CategoryTab[];
}

const SCENARIO_PRESETS = [
  {
    id: "ai-saas",
    label: "AI 최다 추천 SaaS 스택",
    desc: "Terraform · Grafana · MongoDB · Redis · Cursor",
    slugs: ["terraform", "grafana", "mongodb", "redis", "cursor"],
  },
  {
    id: "backend-ops",
    label: "신규 백엔드 인프라",
    desc: "MySQL · Redis · Kubernetes · Prometheus",
    slugs: ["mysql", "redis", "kubernetes", "prometheus"],
  },
  {
    id: "startup-ai",
    label: "AI 코딩 스타트업",
    desc: "Cursor · Supabase · GitHub Actions · Sentry",
    slugs: ["cursor", "supabase", "github-actions", "sentry"],
  },
];

const SAMPLE_PACKAGE_JSON = `{
  "dependencies": {
    "mongoose": "^8.9.0",
    "ioredis": "^5.4.2",
    "@sentry/nextjs": "^8.40.0",
    "prom-client": "^15.1.3",
    "fastify": "^5.1.0"
  }
}`;

export function AutopsyWorkbench({ initialSlug, autopsies, categories }: Props) {
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSlug);
  const [stackSlugs, setStackSlugs] = useState<string[]>(SCENARIO_PRESETS[0].slugs);
  const [activePresetId, setActivePresetId] = useState<string>(SCENARIO_PRESETS[0].id);
  const [safeSwapPreview, setSafeSwapPreview] = useState<boolean>(false);

  const [pasteText, setPasteText] = useState<string>("");
  const [scanResult, setScanResult] = useState<{
    matched: string[];
    unrecognized: string[];
    detectedFormat: "package_json" | "docker_compose" | "free_text";
    emptyError: boolean;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [onlyWarnings, setOnlyWarnings] = useState<boolean>(false);

  const [savedBasket, setSavedBasket] = useState<string[]>([]);
  const [simFeedback, setSimFeedback] = useState<string>("");
  const [liveLookupTerm, setLiveLookupTerm] = useState<string>("");

  const ledgerRef = useRef<HTMLDivElement>(null);
  const liveLookupRef = useRef<HTMLDivElement>(null);

  const bySlug = useMemo(() => {
    const m: Record<string, ToolAutopsy> = {};
    for (const a of autopsies) m[a.tool.slug] = a;
    return m;
  }, [autopsies]);

  // Sync saved basket from localStorage and check ?stack= shared query param
  useEffect(() => {
    setSavedBasket(readBasket());
    const unsub = subscribeBasket((list) => setSavedBasket(list));

    try {
      const params = new URLSearchParams(window.location.search);
      const qStack = params.get("stack");
      if (qStack) {
        const valid = qStack
          .split(",")
          .map((s) => s.trim())
          .filter((s) => Boolean(bySlug[s]));
        if (valid.length > 0) {
          setStackSlugs(Array.from(new Set(valid)));
          setActivePresetId("shared");
          setSelectedSlug(valid[0]);
        }
      }
    } catch {
      // ignore invalid URL params
    }
    return unsub;
  }, [bySlug]);

  const active = bySlug[selectedSlug] ?? autopsies[0];

  // Saved basket watch metrics (Retention loop!)
  const savedItems = useMemo(
    () => savedBasket.map((s) => bySlug[s]).filter((x): x is ToolAutopsy => Boolean(x)),
    [savedBasket, bySlug]
  );
  const savedUrgentEol = useMemo(
    () =>
      savedItems
        .filter((a) => a.eol_days_left !== null && a.eol_days_left <= 90)
        .sort((a, b) => (a.eol_days_left ?? 999) - (b.eol_days_left ?? 999)),
    [savedItems]
  );
  const savedTotalWarnings = useMemo(
    () => savedItems.reduce((sum, a) => sum + a.key_warnings.length, 0),
    [savedItems]
  );

  // Stack Simulator Before vs After Safe-Swap
  const currentStackItems = useMemo(
    () => stackSlugs.map((s) => bySlug[s]).filter((x): x is ToolAutopsy => Boolean(x)),
    [stackSlugs, bySlug]
  );

  const swappedStackItems = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ original: ToolAutopsy; effective: ToolAutopsy; swapped: boolean }> = [];
    for (const item of currentStackItems) {
      const swapTarget =
        item.recommended_swap && bySlug[item.recommended_swap.slug]
          ? bySlug[item.recommended_swap.slug]
          : null;
      if (swapTarget && !seen.has(swapTarget.tool.slug)) {
        seen.add(swapTarget.tool.slug);
        out.push({ original: item, effective: swapTarget, swapped: true });
      } else {
        seen.add(item.tool.slug);
        out.push({ original: item, effective: item, swapped: false });
      }
    }
    return out;
  }, [currentStackItems, bySlug]);

  const beforeStats = useMemo(() => {
    const warnings = currentStackItems.reduce((acc, a) => acc + a.key_warnings.length, 0);
    const imminentEol = currentStackItems.filter(
      (a) => a.eol_days_left !== null && a.eol_days_left <= 60
    ).length;
    const licenseRisks = currentStackItems.filter((a) => a.license_risk_tier !== "permissive").length;
    const missingSignals = currentStackItems.reduce((acc, a) => acc + a.missing_risk_keys.length, 0);
    return { warnings, imminentEol, licenseRisks, missingSignals };
  }, [currentStackItems]);

  const afterStats = useMemo(() => {
    const eff = swappedStackItems.map((x) => x.effective);
    const warnings = eff.reduce((acc, a) => acc + a.key_warnings.length, 0);
    const imminentEol = eff.filter((a) => a.eol_days_left !== null && a.eol_days_left <= 60).length;
    const licenseRisks = eff.filter((a) => a.license_risk_tier !== "permissive").length;
    const swappedCount = swappedStackItems.filter((x) => x.swapped).length;
    return { warnings, imminentEol, licenseRisks, swappedCount };
  }, [swappedStackItems]);

  // Filtered tool catalog
  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return autopsies.filter((a) => {
      if (categoryFilter !== "all" && a.category.key !== categoryFilter) return false;
      if (onlyWarnings && a.key_warnings.length === 0) return false;
      if (!q) return true;
      return (
        a.tool.name.toLowerCase().includes(q) ||
        a.tool.slug.includes(q) ||
        a.tool.aliases.some((al) => al.toLowerCase().includes(q)) ||
        a.tool.official_license_note.toLowerCase().includes(q)
      );
    });
  }, [autopsies, searchQuery, categoryFilter, onlyWarnings]);

  function selectTool(slug: string, shouldScroll = false) {
    setSelectedSlug(slug);
    if (shouldScroll && ledgerRef.current) {
      ledgerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function applyPreset(preset: (typeof SCENARIO_PRESETS)[number]) {
    setActivePresetId(preset.id);
    setStackSlugs(preset.slugs);
    setSafeSwapPreview(false);
    setSimFeedback("");
    if (preset.slugs[0]) setSelectedSlug(preset.slugs[0]);
  }

  function handleAnalyzePaste() {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setScanResult({
        matched: [],
        unrecognized: [],
        detectedFormat: "free_text",
        emptyError: true,
      });
      return;
    }
    const { matchedSlugs, unrecognizedCandidates, detectedFormat } = extractToolsFromText(
      trimmed,
      autopsies.map((a) => ({ slug: a.tool.slug, name: a.tool.name, aliases: a.tool.aliases }))
    );

    setScanResult({
      matched: matchedSlugs,
      unrecognized: unrecognizedCandidates,
      detectedFormat,
      emptyError: false,
    });
    if (matchedSlugs.length > 0) {
      setStackSlugs(matchedSlugs);
      setActivePresetId("custom");
      setSafeSwapPreview(false);
      // Prioritize showing the highest-blindspot matched tool first
      const highestRisk = [...matchedSlugs].sort(
        (a, b) => (bySlug[b]?.blindspot_score ?? 0) - (bySlug[a]?.blindspot_score ?? 0)
      )[0];
      setSelectedSlug(highestRisk ?? matchedSlugs[0]);
    }
  }

  function saveCurrentStackToBasket() {
    const targetSlugs = safeSwapPreview
      ? swappedStackItems.map((x) => x.effective.tool.slug)
      : stackSlugs;
    const next = writeBasket([...savedBasket, ...targetSlugs]);
    setSimFeedback(`스택 ${targetSlugs.length}종을 내 스택 워치에 저장했습니다. (총 ${next.length}개 추적 중)`);
  }

  async function copyShareUrl() {
    const targetSlugs = safeSwapPreview
      ? swappedStackItems.map((x) => x.effective.tool.slug)
      : stackSlugs;
    const url = `${window.location.origin}/?stack=${targetSlugs.join(",")}`;
    try {
      await navigator.clipboard.writeText(url);
      setSimFeedback("현재 스택 조합 공유 링크를 복사했습니다. 팀 슬랙·PR에 붙여넣으면 동일 조합이 바로 열립니다.");
    } catch {
      setSimFeedback(`공유 링크: ${url}`);
    }
  }

  function downloadStackCalendar() {
    const targetItems = safeSwapPreview
      ? swappedStackItems.map((x) => x.effective)
      : currentStackItems;
    const ics = generateIcsCalendar(targetItems);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stack-autopsy-eol-watch.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSimFeedback(`스택 ${targetItems.length}종의 EOL 재검토 캘린더(.ics)를 내려받았습니다.`);
  }

  function jumpToLiveLookup(term: string) {
    setLiveLookupTerm(term);
    liveLookupRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div>
      {/* Saved Stack Watch Bar (Clear retention & returning-user alert!) */}
      <section className="watch-banner" aria-label="내 저장 스택 알림">
        {savedItems.length > 0 ? (
          <div className="watch-banner-inner">
            <div>
              <strong>내 저장 스택 워치 ({savedItems.length}개 추적 중 · {autopsies[0]?.edition_week_ko} 주):</strong>{" "}
              원장 경고 <span className="mono">{savedTotalWarnings}건</span>
              {savedUrgentEol.length > 0 ? (
                <>
                  {" · "}
                  <span className="watch-alert">
                    임박 EOL {savedUrgentEol.map((a) => `${a.tool.name} D-${a.eol_days_left}`).join(", ")}
                  </span>
                </>
              ) : (
                " · 90일 내 임박 EOL 없음"
              )}
            </div>
            <div className="watch-banner-actions">
              <Link href="/stack" className="btn btn-secondary btn-sm">
                STACK-AUDIT 내보내기 →
              </Link>
            </div>
          </div>
        ) : (
          <div className="watch-banner-inner">
            <div>
              <strong>저장된 내 스택 없음:</strong> 아래 시나리오나 본인 프로젝트의 <span className="mono">package.json</span>·AI 답변을 넣어 3초 만에 부검하고, 내 스택에 담아 주간 GenRank 변동과 EOL D-day를 추적하세요.
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={saveCurrentStackToBasket}
            >
              현재 조합 바로 저장
            </button>
          </div>
        )}
      </section>

      {/* Stack Simulator + Safe-Swap Comparison */}
      <section className="simulator-card" aria-label="스택 조합 부검 및 안전 치환 시뮬레이터">
        <div className="simulator-head">
          <div>
            <p className="hero-kicker" style={{ marginBottom: 2 }}>
              STEP 1 · 스택 조합 단위 부검 &amp; 원클릭 안전 대안 시뮬레이션
            </p>
            <h2 className="section-heading" style={{ marginBottom: 4 }}>
              <span>AI가 권한 조합 그대로 배포하면 어디가 걸리나</span>
            </h2>
          </div>
          <div className="preset-row" role="group" aria-label="실전 스택 프리셋">
            {SCENARIO_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={activePresetId === p.id ? "chip active" : "chip"}
                onClick={() => applyPreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Before / After KPI strip */}
        <div className="sim-metrics">
          <div className="sim-metric-box">
            <span className="text-xs text-muted">원장 경고 합계</span>
            <div className="sim-metric-val">
              <strong className={beforeStats.warnings > 0 ? "mono metric-risk" : "mono metric-ok"}>
                {safeSwapPreview ? afterStats.warnings : beforeStats.warnings}건
              </strong>
              {safeSwapPreview && beforeStats.warnings > afterStats.warnings ? (
                <span className="status-tag status-pass status-xs">
                  {beforeStats.warnings}건 → {afterStats.warnings}건
                </span>
              ) : null}
            </div>
          </div>
          <div className="sim-metric-box">
            <span className="text-xs text-muted">60일 이내 EOL</span>
            <div className="sim-metric-val">
              <strong className={(safeSwapPreview ? afterStats.imminentEol : beforeStats.imminentEol) > 0 ? "mono metric-risk" : "mono metric-ok"}>
                {safeSwapPreview ? afterStats.imminentEol : beforeStats.imminentEol}개
              </strong>
              {safeSwapPreview && beforeStats.imminentEol > afterStats.imminentEol ? (
                <span className="status-tag status-pass status-xs">
                  -{beforeStats.imminentEol - afterStats.imminentEol}개 해소
                </span>
              ) : null}
            </div>
          </div>
          <div className="sim-metric-box">
            <span className="text-xs text-muted">비허용·상용 라이선스</span>
            <div className="sim-metric-val">
              <strong className={(safeSwapPreview ? afterStats.licenseRisks : beforeStats.licenseRisks) > 0 ? "mono metric-warn" : "mono metric-ok"}>
                {safeSwapPreview ? afterStats.licenseRisks : beforeStats.licenseRisks}개
              </strong>
              {safeSwapPreview && beforeStats.licenseRisks > afterStats.licenseRisks ? (
                <span className="status-tag status-pass status-xs">
                  {beforeStats.licenseRisks} → {afterStats.licenseRisks}
                </span>
              ) : null}
            </div>
          </div>
          <div className="sim-metric-box">
            <span className="text-xs text-muted">AI 답변 미검출 항목</span>
            <div className="sim-metric-val">
              <strong className="mono">{beforeStats.missingSignals}건</strong>
              <span className="text-xs text-muted">5대 리스크 기준</span>
            </div>
          </div>
        </div>

        {/* Stack tool pills showing swaps */}
        <div className="sim-stack-list">
          {swappedStackItems.map(({ original, effective, swapped }) => {
            const shown = safeSwapPreview ? effective : original;
            const isSelected = active.tool.slug === shown.tool.slug;
            return (
              <button
                key={`${original.tool.slug}-${shown.tool.slug}`}
                type="button"
                className={isSelected ? "sim-tool-pill sim-tool-pill-active" : "sim-tool-pill"}
                onClick={() => selectTool(shown.tool.slug, true)}
              >
                <span className="sim-tool-top">
                  {safeSwapPreview && swapped ? (
                    <>
                      <span className="strike-muted">{original.tool.name}</span>{" "}
                      <strong>→ {effective.tool.name}</strong>
                    </>
                  ) : (
                    <strong>{shown.tool.name}</strong>
                  )}
                  <span
                    className={
                      shown.key_warnings.length > 0
                        ? "status-dot status-dot-warn"
                        : "status-dot status-dot-pass"
                    }
                    aria-hidden="true"
                  />
                </span>
                <span className="sim-tool-sub mono">
                  {shown.eol_days_left !== null && shown.eol_days_left <= 60
                    ? `EOL D-${shown.eol_days_left}`
                    : shown.key_warnings.length > 0
                    ? `경고 ${shown.key_warnings.length}건`
                    : "경고 없음"}
                  {shown.tool.ranks.ko.rank ? ` · ko ${shown.tool.ranks.ko.rank}위` : ""}
                </span>
              </button>
            );
          })}
        </div>

        <div className="sim-actions">
          {afterStats.swappedCount > 0 ? (
            <button
              type="button"
              className={safeSwapPreview ? "btn btn-primary" : "btn btn-primary"}
              onClick={() => setSafeSwapPreview((v) => !v)}
            >
              {safeSwapPreview
                ? "원래 AI 추천 조합으로 되돌리기"
                : `원장 경고 최소 대안으로 치환 (${beforeStats.warnings}건 → ${afterStats.warnings}건)`}
            </button>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={saveCurrentStackToBasket}>
            이 조합 내 스택에 담기
          </button>
          <button type="button" className="btn btn-secondary" onClick={copyShareUrl}>
            조합 URL 공유
          </button>
          <button type="button" className="btn btn-secondary" onClick={downloadStackCalendar}>
            EOL 일정(.ics)
          </button>
        </div>
        {simFeedback ? (
          <p className="inline-feedback" role="status">
            {simFeedback}
          </p>
        ) : null}

        {/* Paste AI answer / package.json / docker-compose.yml */}
        <details className="paste-disclosure" open={Boolean(scanResult)}>
          <summary>내 AI 답변 · package.json · docker-compose.yml 직접 붙여넣어 부검하기</summary>
          <div className="paste-panel" style={{ marginTop: 12, marginBottom: 0 }}>
            <label htmlFor="ai-paste-input" className="sr-only">
              AI 추천 답변 또는 package.json / docker-compose.yml 붙여넣기
            </label>
            <div className="composer">
              <textarea
                id="ai-paste-input"
                className="paste-textarea"
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  if (scanResult) setScanResult(null);
                }}
                placeholder="AI 추천 답변 문장이나 package.json, docker-compose.yml을 그대로 붙여넣으세요 (브라우저 내부에서만 분석, 서버 전송 없음)"
              />
              <div className="paste-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPasteText(SAMPLE_PACKAGE_JSON);
                    setScanResult(null);
                  }}
                >
                  package.json 예시
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPasteText(
                      "백엔드 DB는 MongoDB와 Redis, 배포는 Terraform과 Kubernetes, 모니터링은 Grafana를 권장합니다."
                    );
                    setScanResult(null);
                  }}
                >
                  AI 답변 예시
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAnalyzePaste}>
                  도구 추출 후 부검
                </button>
              </div>
            </div>

            {scanResult?.emptyError ? (
              <p className="inline-error" role="alert">
                분석할 내용이 비어 있습니다. AI 답변이나 package.json을 입력하거나 위 프리셋을 고르세요.
              </p>
            ) : null}

            {scanResult && !scanResult.emptyError ? (
              <div className="scan-result-box" role="status">
                <div className="text-sm">
                  <strong>
                    감지된 도구 {scanResult.matched.length}개
                    {scanResult.detectedFormat === "package_json"
                      ? " (package.json 형식)"
                      : scanResult.detectedFormat === "docker_compose"
                      ? " (docker-compose 형식)"
                      : ""}
                    :
                  </strong>{" "}
                  {scanResult.matched.length > 0 ? (
                    scanResult.matched.map((slug, i) => (
                      <span key={slug}>
                        {i > 0 ? " " : ""}
                        <button
                          type="button"
                          className="chip"
                          style={{ marginBottom: 4 }}
                          aria-pressed={selectedSlug === slug}
                          onClick={() => selectTool(slug, true)}
                        >
                          {bySlug[slug]?.tool.name ?? slug}
                        </button>
                      </span>
                    ))
                  ) : (
                    <span>
                      현재 추적 중인 {autopsies.length}개 원장과 일치하는 도구가 없습니다. 아래 실시간 원장 조회에서 직접 검색해 보세요.
                    </span>
                  )}
                </div>
                {scanResult.unrecognized.length > 0 ? (
                  <div className="text-xs text-muted" style={{ marginTop: 8 }}>
                    <span>원장 미등록 후보 (클릭 시 실시간 원장 조회): </span>
                    {scanResult.unrecognized.map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        className="chip chip-xs"
                        style={{ marginRight: 4, marginTop: 4 }}
                        onClick={() => jumpToLiveLookup(cand)}
                      >
                        {cand} 조회 ↗
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
      </section>

      {/* Compact Mobile-First Tool Finder + Category Filter */}
      <section className="finder-section" aria-label="추적 도구 검색 및 선택">
        <div className="finder-bar">
          <div className="finder-search-wrap">
            <label htmlFor="tool-filter-input" className="sr-only">
              도구 이름 또는 라이선스 검색
            </label>
            <input
              id="tool-filter-input"
              type="search"
              className="text-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="18개 도구·라이선스 검색 (예: AGPL, Redis, BSL)"
            />
          </div>
          <label className="warn-toggle">
            <input
              type="checkbox"
              checked={onlyWarnings}
              onChange={(e) => setOnlyWarnings(e.target.checked)}
            />
            <span>경고 도구만</span>
          </label>
        </div>

        <div className="chip-group chip-scroll-mobile" role="tablist" aria-label="카테고리 필터">
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === "all"}
            className={categoryFilter === "all" ? "chip active" : "chip"}
            onClick={() => setCategoryFilter("all")}
          >
            전체 ({autopsies.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={categoryFilter === c.key}
              className={categoryFilter === c.key ? "chip active" : "chip"}
              onClick={() => setCategoryFilter(c.key)}
            >
              {c.name_ko}
            </button>
          ))}
        </div>

        {filteredTools.length > 0 ? (
          <div className="tool-rail">
            {filteredTools.map((a) => (
              <button
                key={a.tool.slug}
                type="button"
                className="tool-chip"
                aria-pressed={active.tool.slug === a.tool.slug}
                onClick={() => selectTool(a.tool.slug)}
              >
                <span
                  className={
                    a.eol_days_left !== null && a.eol_days_left <= 30
                      ? "status-dot status-dot-risk"
                      : a.key_warnings.length > 0
                      ? "status-dot status-dot-warn"
                      : "status-dot status-dot-pass"
                  }
                  aria-hidden="true"
                />
                <span>{a.tool.name}</span>
                {a.key_warnings.length > 0 ? (
                  <span className="tool-chip-count mono">{a.key_warnings.length}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : (
          <div className="state-banner state-empty" role="status">
            <div>
              <strong>빈 결과:</strong> &quot;{searchQuery || "선택한 조건"}&quot;에 해당하는 추적 도구가 없습니다.
            </div>
            <div className="state-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("all");
                  setOnlyWarnings(false);
                }}
              >
                필터 초기화
              </button>
              {searchQuery.trim() ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => jumpToLiveLookup(searchQuery.trim())}
                >
                  &quot;{searchQuery.trim()}&quot; 실시간 원장 조회 →
                </button>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {/* Active Tool Autopsy Report */}
      <div ref={ledgerRef} className="ledger">
        <AutopsyView autopsy={active} onSelectTool={(slug) => selectTool(slug, true)} />
      </div>

      <p className="text-xs text-muted" style={{ marginTop: 16 }}>
        이 도구 고정 주소: <Link href={`/tools/${active.tool.slug}`}>/tools/{active.tool.slug}</Link>
      </p>

      {/* Unregistered Package Live Lookup */}
      <div ref={liveLookupRef} style={{ marginTop: 28 }}>
        <LiveLedgerVerifier mode="lookup" defaultQuery={liveLookupTerm} />
      </div>
    </div>
  );
}
