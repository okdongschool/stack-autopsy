import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import { ToolActions } from "./ToolActions";

const STATUS_CLASS: Record<string, string> = {
  pass: "status-tag status-pass",
  warn: "status-tag status-warn",
  risk: "status-tag status-risk",
  unknown: "status-tag status-unknown",
};

export function AutopsyView({ autopsy }: { autopsy: ToolAutopsy }) {
  const { tool, category, ledger, axes, key_warnings, folded_ok_items, safe_alternatives } = autopsy;
  const primaryAxes = axes.filter((a) => a.id !== "docs_readiness");
  const docsAxis = axes.find((a) => a.id === "docs_readiness");

  return (
    <article aria-label={`${tool.name} 부검 결과`}>
      <div className="ledger-header">
        <div>
          <p className="hero-kicker">
            <Link href={`/categories/${category.key}`}>{category.name_ko}</Link> · {category.key}
          </p>
          <h2 className="ledger-title" tabIndex={-1}>
            <Link href={`/tools/${tool.slug}`} style={{ textDecoration: "none" }}>
              {tool.name}
            </Link>
          </h2>
          <p className="ledger-sub">
            측정 주: <span className="mono">{autopsy.edition_week_ko}</span> ({autopsy.edition_date_ko}) · 외부 원장 확인일:{" "}
            <span className="mono">{ledger.docs.checked_at ?? "최신"}</span> ·{" "}
            <a href={tool.official_pricing_url} rel="noopener noreferrer">
              공식 과금
            </a>{" "}
            ·{" "}
            <a href={tool.official_license_url} rel="noopener noreferrer">
              공식 라이선스
            </a>
            {tool.genrank_entity_url ? (
              <>
                {" "}
                ·{" "}
                <a href={tool.genrank_entity_url} rel="noopener noreferrer">
                  GenRank 브랜드 페이지
                </a>
              </>
            ) : null}
          </p>
        </div>
        <div>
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
              ? `확인 필요 ${key_warnings.length}건`
              : "특이 경고 없음"}
          </span>
        </div>
      </div>

      {key_warnings.length > 0 ? (
        <section className="warning-list" aria-label="결정에 영향을 주는 경고">
          <h3>도입 전 확인이 필요한 경고</h3>
          <ul>
            {key_warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <ToolActions
        slug={tool.slug}
        name={tool.name}
        adrMarkdown={autopsy.adr_markdown}
        counterPrompt={autopsy.counter_prompt}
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
                    {axis.source_label}
                  </a>
                ) : (
                  axis.source_label
                )}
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
          <p className="axis-headline">
            {docsAxis.headline}
          </p>
          <ul>
            {docsAxis.details.map((d, idx) => (
              <li key={idx}>{d}</li>
            ))}
          </ul>
          <p className="axis-source">
            출처:{" "}
            {docsAxis.source_url ? (
              <a href={docsAxis.source_url} rel="noopener noreferrer">
                {docsAxis.source_label}
              </a>
            ) : (
              docsAxis.source_label
            )}
          </p>
        </details>
      ) : null}

      <section className="section-rule">
        <h3 className="section-heading">
          <span>동시 언급 비교 후보</span>
          <span className="section-meta">
            <a href={category.category_url_ko} rel="noopener noreferrer">
              GenRank 한국어 순위 열기 →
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
                  {alt.ko_rank !== null ? `· ko ${alt.ko_rank}위` : ""} · {alt.reason}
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
