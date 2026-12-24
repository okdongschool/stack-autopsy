import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import { ToolActions } from "./ToolActions";
import { LiveLedgerVerifier } from "./LiveLedgerVerifier";

const STATUS_CLASS: Record<string, string> = {
  pass: "status-tag status-pass",
  warn: "status-tag status-warn",
  risk: "status-tag status-risk",
  unknown: "status-tag status-unknown",
};

function rankBarWidthPercent(rank: number | null): number {
  if (rank === null) return 0;
  const clamped = Math.max(1, Math.min(30, rank));
  // Rank 1 = 100% bar, Rank 30 = 10% bar (longer = stronger recommendation)
  return Math.round(((31 - clamped) / 30) * 90) + 10;
}

function extractEolSlug(apiUrl: string | undefined): string | null {
  if (!apiUrl) return null;
  const m = apiUrl.match(/\/api\/([a-z0-9._-]+)\.json/i);
  return m ? m[1] : null;
}

export function AutopsyView({
  autopsy,
  onSelectTool,
}: {
  autopsy: ToolAutopsy;
  onSelectTool?: (slug: string) => void;
}) {
  const {
    tool,
    category,
    ledger,
    axes,
    key_warnings,
    folded_ok_items,
    safe_alternatives,
    blindspot_score,
    eol_days_left,
    recommended_swap,
  } = autopsy;

  const primaryAxes = axes.filter((a) => a.id !== "docs_readiness");
  const docsAxis = axes.find((a) => a.id === "docs_readiness");

  const blindspotTone =
    blindspot_score >= 60 ? "risk" : blindspot_score >= 30 ? "warn" : "pass";

  const eolProductSlug = extractEolSlug(ledger.eol.api_url);
  const osvPackage =
    ledger.osv.status === "ok" && ledger.osv.ecosystem && ledger.osv.package_name
      ? { ecosystem: ledger.osv.ecosystem, name: ledger.osv.package_name }
      : null;

  return (
    <article className="autopsy-sheet" aria-label={`${tool.name} 부검 결과`}>
      <div className="ledger-header">
        <div className="ledger-title-group">
          <p className="hero-kicker">
            <Link href={`/categories/${category.key}`}>{category.name_ko}</Link> ·{" "}
            <a href={category.category_url_ko} rel="noopener noreferrer">
              GenRank 카테고리 ↗
            </a>
            {tool.genrank_entity_url ? (
              <>
                {" "}
                ·{" "}
                <a href={tool.genrank_entity_url} rel="noopener noreferrer">
                  GenRank {tool.name} 브랜드 ↗
                </a>
              </>
            ) : null}
          </p>
          <h2 className="ledger-title" tabIndex={-1}>
            <Link href={`/tools/${tool.slug}`} style={{ textDecoration: "none" }}>
              {tool.name}
            </Link>
          </h2>
          <p className="ledger-sub">
            측정 주 <span className="mono">{autopsy.edition_week_ko}</span> ({autopsy.edition_date_ko}) · 외부 원장 실측{" "}
            <span className="mono">{ledger.docs.checked_at ?? "최신"}</span> ·{" "}
            <a href={tool.official_pricing_url} rel="noopener noreferrer">
              공식 과금 ↗
            </a>{" "}
            ·{" "}
            <a href={tool.official_license_url} rel="noopener noreferrer">
              공식 라이선스 ↗
            </a>
          </p>
        </div>

        <div className="ledger-verdict-box">
          <div className="blindspot-meter">
            <div className="blindspot-meter-head">
              <span className="text-xs text-muted">AI 사각지대 지수</span>
              <strong className={`mono meter-num meter-${blindspotTone}`}>{blindspot_score} / 100</strong>
            </div>
            <div className="meter-track" aria-hidden="true">
              <div
                className={`meter-fill meter-fill-${blindspotTone}`}
                style={{ width: `${Math.max(6, blindspot_score)}%` }}
              />
            </div>
          </div>
          <span
            className={
              ledger.github.archived
                ? "status-tag status-risk"
                : key_warnings.length > 0
                ? "status-tag status-warn"
                : "status-tag status-pass"
            }
          >
            {ledger.github.archived
              ? "유지보수 중단"
              : key_warnings.length > 0
              ? `도입 전 경고 ${key_warnings.length}건`
              : "원장 경고 없음"}
          </span>
        </div>
      </div>

      {/* Visual evidence strip: 3 data-dense scannable panels with direct GenRank links */}
      <div className="evidence-strip" aria-label="핵심 실측 지표 요약">
        {/* Panel 1: Cross-language rank divergence with direct per-language GenRank links */}
        <div className="evidence-cell">
          <div className="evidence-label">
            <span>GenRank 언어별 순위 ({autopsy.edition_week_ko})</span>
            {autopsy.rank_spread !== null && autopsy.rank_spread >= 6 ? (
              <span className="status-tag status-warn status-xs">편차 {autopsy.rank_spread}계단</span>
            ) : null}
          </div>
          <div className="rank-links-row">
            <a href={tool.ranks.ko.genrank_category_url} rel="noopener noreferrer" className="rank-pill">
              <span className="rank-lang">ko 주간</span>
              <strong className="mono">{tool.ranks.ko.rank !== null ? `${tool.ranks.ko.rank}위` : "미포함"}</strong>
            </a>
            <a href={tool.ranks.en.genrank_category_url} rel="noopener noreferrer" className="rank-pill">
              <span className="rank-lang">en 월간</span>
              <strong className="mono">{tool.ranks.en.rank !== null ? `${tool.ranks.en.rank}위` : "미포함"}</strong>
            </a>
            <a href={tool.ranks.ja.genrank_category_url} rel="noopener noreferrer" className="rank-pill">
              <span className="rank-lang">ja 월간</span>
              <strong className="mono">{tool.ranks.ja.rank !== null ? `${tool.ranks.ja.rank}위` : "미포함"}</strong>
            </a>
          </div>
          <div className="divergence-lanes" aria-label="언어별 추천 강도 비교 (1위가 가장 길게 표시)">
            {(
              [
                { code: "ko", label: "ko", rank: tool.ranks.ko.rank },
                { code: "en", label: "en", rank: tool.ranks.en.rank },
                { code: "ja", label: "ja", rank: tool.ranks.ja.rank },
              ] as const
            ).map((lane) => (
              <div className="div-lane" key={lane.code}>
                <span className="div-lane-label mono">{lane.label}</span>
                <div className="div-lane-track">
                  {lane.rank !== null ? (
                    <div
                      className={`div-lane-fill div-lane-${lane.code}`}
                      style={{ width: `${rankBarWidthPercent(lane.rank)}%` }}
                    />
                  ) : null}
                </div>
                <span className="div-lane-val mono">
                  {lane.rank !== null ? `#${lane.rank}` : "미포함"}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Panel 2: EOL countdown & OSV / License reality */}
        <div className="evidence-cell">
          <div className="evidence-label">
            <span>원장 수명·보안·라이선스 실측</span>
            {eol_days_left !== null && eol_days_left <= 120 ? (
              <span className={eol_days_left <= 30 ? "status-tag status-risk status-xs" : "status-tag status-warn status-xs"}>
                EOL D-{eol_days_left}
              </span>
            ) : null}
          </div>
          <dl className="kv-mini">
            <div>
              <dt>라이선스</dt>
              <dd>
                <a href={tool.official_license_url} rel="noopener noreferrer">
                  {tool.official_license_note.split("(")[0].trim()}
                </a>
                {ledger.github.license === "NOASSERTION" ? (
                  <span className="mono text-xs text-muted"> (GitHub NOASSERTION)</span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>최근접 EOL</dt>
              <dd className="mono">
                {ledger.eol.status === "ok" ? (
                  ledger.eol.source_url ? (
                    <a href={ledger.eol.source_url} rel="noopener noreferrer">
                      {ledger.eol.nearest_active_eol_date ?? `최신 ${ledger.eol.latest_cycle}`}
                    </a>
                  ) : (
                    ledger.eol.nearest_active_eol_date ?? `최신 ${ledger.eol.latest_cycle}`
                  )
                ) : (
                  "미등재(연속/상용)"
                )}
              </dd>
            </div>
            <div>
              <dt>OSV 누적</dt>
              <dd className="mono">
                {ledger.osv.status === "ok" ? (
                  ledger.osv.source_url ? (
                    <a href={ledger.osv.source_url} rel="noopener noreferrer">
                      {ledger.osv.total_advisories}건 ({ledger.osv.package_name})
                    </a>
                  ) : (
                    `${ledger.osv.total_advisories}건`
                  )
                ) : (
                  "매핑 해당 없음"
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Panel 3: AI response omission matrix with direct GenRank question link */}
        <div className="evidence-cell">
          <div className="evidence-label">
            <span>AI 답변 리스크 언급 ({autopsy.edition_week_ko})</span>
            <a href={category.question_url_ko} rel="noopener noreferrer" className="text-xs">
              GenRank 질문 원문 ↗
            </a>
          </div>
          {tool.risk_signals.length > 0 ? (
            <div className="signal-matrix">
              {tool.risk_signals.map((sig) => (
                <a
                  key={sig.key}
                  href={category.question_url_ko}
                  rel="noopener noreferrer"
                  className={sig.mentioned_count === 0 ? "sig-pill sig-miss" : "sig-pill sig-hit"}
                >
                  <span>{sig.label}</span>
                  <strong className="mono">
                    {sig.mentioned_count}/{sig.total_answers}
                  </strong>
                </a>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted" style={{ margin: "6px 0 0" }}>
              한국어 대표 질문 답변({category.total_answers_ko}편)에서 {tool.name} 언급 0건.{" "}
              <a href={category.question_url_ko} rel="noopener noreferrer">
                질문 보기 ↗
              </a>
            </p>
          )}
        </div>
      </div>

      {key_warnings.length > 0 ? (
        <section className="warning-list" aria-label="결정에 영향을 주는 경고">
          <h3>도입·결재 전 반드시 확인해야 할 경고 ({key_warnings.length}건)</h3>
          <ul>
            {key_warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
          {recommended_swap ? (
            <div className="swap-callout">
              <span>
                <strong>원장 경고 감소 대안:</strong> {recommended_swap.name} ({recommended_swap.reason})
              </span>
              {onSelectTool ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onSelectTool(recommended_swap.slug)}
                >
                  {recommended_swap.name} 부검 결과 비교 →
                </button>
              ) : (
                <Link href={`/tools/${recommended_swap.slug}`} className="btn btn-secondary btn-sm">
                  {recommended_swap.name} 부검 결과 비교 →
                </Link>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      <ToolActions autopsy={autopsy} />

      <LiveLedgerVerifier
        mode="inline"
        defaultQuery={tool.slug}
        eolProductSlug={eolProductSlug}
        osvPackage={osvPackage}
      />

      <div className="axis-list">
        {primaryAxes.map((axis) => (
          <div className="axis-row" key={axis.id}>
            <div className="axis-label-col">
              <span className="axis-name">{axis.title}</span>
              <span className={STATUS_CLASS[axis.status] || "status-tag status-unknown"}>
                {axis.status_label}
              </span>
            </div>
            <div className="axis-body-col">
              <p className="axis-headline">{axis.headline}</p>
              <ul className="axis-details">
                {axis.details.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
              <p className="axis-source">
                출처:{" "}
                {axis.source_url ? (
                  <a href={axis.source_url} rel="noopener noreferrer">
                    {axis.source_label} ↗
                  </a>
                ) : (
                  axis.source_label
                )}
                {axis.id === "language_diff" ? (
                  <>
                    {" · "}
                    <a href={tool.ranks.ko.genrank_category_url} rel="noopener noreferrer">
                      ko 순위
                    </a>
                    {" · "}
                    <a href={tool.ranks.en.genrank_category_url} rel="noopener noreferrer">
                      en 순위
                    </a>
                    {" · "}
                    <a href={tool.ranks.ja.genrank_category_url} rel="noopener noreferrer">
                      ja 순위
                    </a>
                  </>
                ) : null}
              </p>
            </div>
          </div>
        ))}
      </div>

      {folded_ok_items.length > 0 ? (
        <details className="folded-details">
          <summary>정상 확인 항목 {folded_ok_items.length}건 펼치기</summary>
          <ul>
            {folded_ok_items.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {docsAxis ? (
        <details className="folded-details">
          <summary>
            부가 참고: 공식 문서 AI 크롤러 · llms.txt 점검 ({docsAxis.status_label})
          </summary>
          <p className="axis-headline">{docsAxis.headline}</p>
          <ul>
            {docsAxis.details.map((d, idx) => (
              <li key={idx}>{d}</li>
            ))}
          </ul>
          <p className="axis-source">
            출처:{" "}
            {docsAxis.source_url ? (
              <a href={docsAxis.source_url} rel="noopener noreferrer">
                {docsAxis.source_label} ↗
              </a>
            ) : (
              docsAxis.source_label
            )}
          </p>
        </details>
      ) : null}

      <section className="section-rule">
        <h3 className="section-heading">
          <span>동시 언급 비교 후보 ({autopsy.edition_week_ko})</span>
          <span className="section-meta">
            <a href={category.category_url_ko} rel="noopener noreferrer">
              GenRank 한국어 순위 열기 ↗
            </a>
          </span>
        </h3>
        <ul className="alt-list">
          {safe_alternatives.map((alt) => (
            <li className="alt-item" key={alt.slug}>
              <div>
                <Link href={`/tools/${alt.slug}`}>
                  <strong>{alt.name}</strong>
                </Link>{" "}
                <span className="alt-meta">
                  {alt.ko_rank !== null ? (
                    <>
                      ·{" "}
                      <a href={category.category_url_ko} rel="noopener noreferrer">
                        ko {alt.ko_rank}위
                      </a>
                    </>
                  ) : null}{" "}
                  · {alt.reason}
                </span>
              </div>
              <span className="mono alt-meta">{alt.license_label}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
