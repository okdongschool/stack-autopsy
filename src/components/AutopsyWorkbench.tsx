"use client";

import { useState, useMemo, useRef } from "react";
import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import { extractToolsFromText } from "@/lib/tool-extract";
import { AutopsyView } from "./AutopsyView";

interface Props {
  initialSlug: string;
  autopsies: ToolAutopsy[];
}

export function AutopsyWorkbench({ initialSlug, autopsies }: Props) {
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSlug);
  const [pasteText, setPasteText] = useState<string>("");
  const [scanResult, setScanResult] = useState<{
    matched: string[];
    unrecognized: string[];
    emptyError: boolean;
  } | null>(null);
  const ledgerRef = useRef<HTMLDivElement>(null);

  const bySlug = useMemo(() => {
    const m: Record<string, ToolAutopsy> = {};
    for (const a of autopsies) m[a.tool.slug] = a;
    return m;
  }, [autopsies]);

  const active = bySlug[selectedSlug] ?? autopsies[0];

  function selectTool(slug: string, shouldScroll = false) {
    setSelectedSlug(slug);
    if (shouldScroll && ledgerRef.current) {
      ledgerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleAnalyzePaste() {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setScanResult({ matched: [], unrecognized: [], emptyError: true });
      return;
    }
    const { matchedSlugs, unrecognizedCandidates } = extractToolsFromText(
      trimmed,
      autopsies.map((a) => ({ slug: a.tool.slug, name: a.tool.name, aliases: a.tool.aliases }))
    );

    setScanResult({ matched: matchedSlugs, unrecognized: unrecognizedCandidates, emptyError: false });
    if (matchedSlugs.length > 0) setSelectedSlug(matchedSlugs[0]);
  }

  return (
    <div>
      <section className="paste-panel" aria-label="AI 추천 답변 붙여넣기 분석">
        <label htmlFor="ai-paste-input" className="paste-label">
          AI에게 받은 기술 추천 답변을 붙여 넣으세요 (브라우저 안에서만 분석, 서버 전송 없음)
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
            placeholder="예: 새 백엔드 서비스에는 PostgreSQL과 Redis를 쓰고, 모니터링은 Grafana와 Prometheus, 배포는 Docker와 Terraform을 권장합니다."
          />
          <div className="paste-actions">
            <button type="button" className="btn btn-primary" onClick={handleAnalyzePaste}>
              답변 속 도구 추출
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPasteText("백엔드 DB는 PostgreSQL과 Redis, MongoDB를 비교해 보세요. 배포는 Docker와 Terraform, 모니터링은 Grafana를 추천합니다.");
                setScanResult(null);
              }}
            >
              예시 문장 넣기
            </button>
          </div>
        </div>

        {scanResult?.emptyError ? (
          <p className="inline-error" role="alert">
            분석할 문장이 비어 있습니다. AI 답변 문장을 입력하거나 아래 도구 버튼을 직접 고르세요.
          </p>
        ) : null}

        {scanResult && !scanResult.emptyError ? (
          <div className="text-sm" style={{ marginTop: 12 }} role="status">
            <div>
              <strong>감지된 도구 ({scanResult.matched.length}개):</strong>{" "}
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
                <span>현재 원장에 등록된 {autopsies.length}개 도구와 일치하는 이름이 없습니다.</span>
              )}
            </div>
            {scanResult.unrecognized.length > 0 ? (
              <p className="text-muted" style={{ margin: "8px 0 0" }}>
                원장 미등록 후보 (건너뛰지 않고 표시):{" "}
                <span className="mono">{scanResult.unrecognized.join(", ")}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-label="도구 직접 선택" style={{ marginBottom: 20 }}>
        <h2 className="section-heading">
          <span>등록된 개발 도구 {autopsies.length}개</span>
          <span className="section-meta">클릭 즉시 교체 · 개별 주소 제공</span>
        </h2>
        <div className="chip-group">
          {autopsies.map((a) => (
            <button
              key={a.tool.slug}
              type="button"
              className="chip"
              aria-pressed={active.tool.slug === a.tool.slug}
              onClick={() => selectTool(a.tool.slug)}
            >
              {a.tool.name}
            </button>
          ))}
        </div>
      </section>

      <div ref={ledgerRef} className="ledger">
        <AutopsyView autopsy={active} />
      </div>

      <p className="text-xs text-muted" style={{ marginTop: 24 }}>
        고유 주소로 공유하기: <Link href={`/tools/${active.tool.slug}`}>/tools/{active.tool.slug}</Link>
      </p>
    </div>
  );
}
