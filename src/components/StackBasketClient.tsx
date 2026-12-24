"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import { readBasket, subscribeBasket, writeBasket } from "@/lib/basket-storage";
import { generateIcsCalendar, generateStackAuditMarkdown } from "@/lib/autopsy-engine";

export function StackBasketClient({ autopsies }: { autopsies: ToolAutopsy[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setSelected(readBasket());
    setHydrated(true);
    return subscribeBasket((list) => setSelected(list));
  }, []);

  const bySlug = useMemo(() => {
    const m: Record<string, ToolAutopsy> = {};
    for (const a of autopsies) m[a.tool.slug] = a;
    return m;
  }, [autopsies]);

  const items = selected.map((s) => bySlug[s]).filter((x): x is ToolAutopsy => Boolean(x));

  function save(next: string[]) {
    const updated = writeBasket(next);
    setSelected(updated);
  }

  function downloadFile(content: string, filename: string, mime: string, msg: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback(msg);
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(generateStackAuditMarkdown(items));
      setFeedback("STACK-AUDIT.md 마크다운을 클립보드에 복사했습니다.");
    } catch {
      setFeedback("자동 복사가 차단되어 파일 내려받기를 이용하세요.");
    }
  }

  async function copyShareLink() {
    const url = `${window.location.origin}/?stack=${items.map((i) => i.tool.slug).join(",")}`;
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("스택 조합 공유 주소를 복사했습니다.");
    } catch {
      setFeedback(`공유 주소: ${url}`);
    }
  }

  if (!hydrated) {
    return <p className="text-muted">브라우저에 저장된 스택 워치를 확인하고 있습니다.</p>;
  }

  if (items.length === 0) {
    return (
      <section className="state-banner state-empty" role="status">
        <div>
          <strong>아직 담긴 도구가 없습니다.</strong>{" "}
          <Link href="/">부검실</Link>에서 도구를 담거나 아래 실전 조합을 불러와 주간 변동과 EOL 일정을 추적하세요.
        </div>
        <div className="state-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => save(["terraform", "grafana", "mongodb", "redis", "cursor"])}
          >
            AI 추천 SaaS 5종 담기
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => save(["postgresql", "redis", "docker", "grafana", "sentry"])}
          >
            기본 백엔드 5종 담기
          </button>
        </div>
      </section>
    );
  }

  const totalWarnings = items.reduce((sum, a) => sum + a.key_warnings.length, 0);
  const urgentEols = items
    .filter((a) => a.eol_days_left !== null && a.eol_days_left <= 90)
    .sort((a, b) => (a.eol_days_left ?? 999) - (b.eol_days_left ?? 999));

  return (
    <div>
      <div className="sim-metrics" style={{ marginBottom: 16 }}>
        <div className="sim-metric-box">
          <span className="text-xs text-muted">추적 중인 도구</span>
          <strong className="mono">{items.length}개</strong>
        </div>
        <div className="sim-metric-box">
          <span className="text-xs text-muted">원장 경고 합계</span>
          <strong className={totalWarnings > 0 ? "mono metric-risk" : "mono metric-ok"}>
            {totalWarnings}건
          </strong>
        </div>
        <div className="sim-metric-box">
          <span className="text-xs text-muted">90일 내 EOL 임박</span>
          <strong className={urgentEols.length > 0 ? "mono metric-risk" : "mono metric-ok"}>
            {urgentEols.length > 0
              ? urgentEols.map((a) => `${a.tool.name} D-${a.eol_days_left}`).join(", ")
              : "없음"}
          </strong>
        </div>
        <div className="sim-metric-box">
          <span className="text-xs text-muted">기준 측정 주</span>
          <strong className="mono">{items[0]?.edition_week_ko ?? "-"}</strong>
        </div>
      </div>

      <div className="action-bar">
        <button type="button" className="btn btn-primary" onClick={copyMarkdown}>
          STACK-AUDIT.md 복사
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadFile(
              generateStackAuditMarkdown(items),
              "STACK-AUDIT.md",
              "text/markdown;charset=utf-8",
              "STACK-AUDIT.md 파일을 내려받았습니다."
            )
          }
        >
          .md 내려받기
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadFile(
              generateIcsCalendar(items),
              "stack-autopsy-eol-watch.ics",
              "text/calendar;charset=utf-8",
              "통합 EOL 재검토 캘린더(.ics)를 내려받았습니다."
            )
          }
        >
          통합 EOL 캘린더(.ics)
        </button>
        <button type="button" className="btn btn-secondary" onClick={copyShareLink}>
          조합 URL 복사
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => save([])}>
          비우기
        </button>
      </div>
      {feedback ? (
        <p className="inline-feedback" role="status">
          {feedback}
        </p>
      ) : null}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>도구</th>
              <th>카테고리</th>
              <th>GenRank (ko/en/ja)</th>
              <th>라이선스</th>
              <th>최근접 EOL</th>
              <th className="num">OSV 누적</th>
              <th>경고</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.tool.slug}>
                <td>
                  <Link href={`/tools/${a.tool.slug}`}>
                    <strong>{a.tool.name}</strong>
                  </Link>
                </td>
                <td>{a.category.name_ko}</td>
                <td className="mono">
                  <a href={a.tool.ranks.ko.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.ko.rank ?? "-"}
                  </a>
                  {" / "}
                  <a href={a.tool.ranks.en.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.en.rank ?? "-"}
                  </a>
                  {" / "}
                  <a href={a.tool.ranks.ja.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.ja.rank ?? "-"}
                  </a>
                </td>
                <td className="mono">{a.ledger.github.license ?? "비공개/상용"}</td>
                <td className="mono">
                  {a.ledger.eol.nearest_active_eol_date
                    ? `${a.ledger.eol.nearest_active_eol_date}${a.eol_days_left !== null && a.eol_days_left <= 120 ? ` (D-${a.eol_days_left})` : ""}`
                    : a.ledger.eol.status === "ok"
                    ? `최신 ${a.ledger.eol.latest_cycle}`
                    : "해당 없음"}
                </td>
                <td className="num">{a.ledger.osv.status === "ok" ? a.ledger.osv.total_advisories : "-"}</td>
                <td>
                  <span className={a.key_warnings.length > 0 ? "status-tag status-warn status-xs" : "status-tag status-pass status-xs"}>
                    {a.key_warnings.length > 0 ? `${a.key_warnings.length}건` : "정상"}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => save(selected.filter((s) => s !== a.tool.slug))}
                  >
                    빼기
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
