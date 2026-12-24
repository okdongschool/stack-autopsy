import Link from "next/link";
import { loadExternalLedger, loadGenRankSnapshot, getAllCategories } from "@/lib/data";
import { buildBlindspotReport, buildToolAutopsy } from "@/lib/autopsy-engine";
import { AutopsyWorkbench } from "@/components/AutopsyWorkbench";
import type { ToolAutopsy } from "@/lib/types";

export default function HomePage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const categories = getAllCategories();

  const autopsies = Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => Boolean(x));

  const report = buildBlindspotReport(autopsies);
  const isBootstrap = snapshot.sync_mode === "bootstrap_sample";
  const topWarningRatio =
    report.top5_tool_count > 0
      ? Math.round((report.top5_with_warnings_count / report.top5_tool_count) * 100)
      : 0;

  return (
    <div className="shell">
      <section className="hero-block">
        <p className="hero-kicker">
          도입·결재 직전 3분 부검 · 측정 주 {snapshot.edition_week_ko} ({snapshot.edition_date_ko}) · {categories.length}개 카테고리 {autopsies.length}개 도구 실측
        </p>
        <h1 className="hero-title">AI가 권한 개발 도구, 도입 전에 공식 원장으로 대조합니다.</h1>
        <p className="hero-lead">
          {isBootstrap
            ? "AI 추천을 그대로 믿고 DB·DevOps·모니터링·IDE를 도입하기 전, endoflife.date·GitHub SPDX·OSV.dev 공식 원장으로 라이선스 제약과 임박한 지원 종료를 대조하고 팀 ADR·PR 체크리스트로 내보냅니다."
            : "AI가 상위권으로 추천하는 도구라도 지원 종료(EOL)가 보름 남았거나 AGPL·BSL·SSPL 라이선스 제약이 숨어 있습니다. GenRank.com 지수와 공식 원장을 대조해 도입 결정을 뒤집는 사각지대를 찾아내고 팀 ADR·PR 체크리스트로 바로 내보냅니다."}
        </p>
      </section>

      {/* Evidence-backed Blindspot Discovery Strip */}
      <section className="discovery-section" aria-label="실측에서 드러난 AI 추천 사각지대">
        <div className="section-heading">
          <span>{snapshot.edition_week_ko} 주 실측에서 확인된 AI 추천 사각지대</span>
          <Link href="/findings" className="section-meta">
            전체 근거·표본 보기 →
          </Link>
        </div>
        <div className="discovery-grid">
          <div className="discovery-card">
            <p className="discovery-kicker">발견 1 · Top 5 추천 vs 원장 경고</p>
            <p className="discovery-stat">
              <strong className="mono">{report.top5_with_warnings_count}/{report.top5_tool_count}개</strong>{" "}
              <span className="mono text-soft">({topWarningRatio}%)</span>
            </p>
            <p className="text-sm text-soft" style={{ margin: "6px 0 8px" }}>
              GenRank 상위 5위 진입 도구 중 <strong>{report.top5_with_warnings_count}개</strong>가 라이선스 제약(AGPL·BSL·SSPL·GPL·상용) 또는 임박한 EOL 경고를 동반합니다.
            </p>
            <div className="discovery-links">
              {report.license_trap_tools.slice(0, 3).map((t) => (
                <span key={t.slug} className="discovery-tag-pair">
                  <Link href={`/tools/${t.slug}`}>{t.name}</Link>
                  <a href={t.category_url_ko} rel="noopener noreferrer" className="mono text-xs">
                    ko {t.ko_rank ?? "-"}위 ↗
                  </a>
                </span>
              ))}
            </div>
          </div>

          <div className="discovery-card">
            <p className="discovery-kicker">발견 2 · 90일 내 지원 종료(EOL) 임박</p>
            <ul className="eol-timeline-mini">
              {report.imminent_eol_tools.slice(0, 4).map((item) => {
                const urgencyPct = Math.max(12, Math.min(100, Math.round(((120 - item.days_left) / 120) * 100)));
                return (
                  <li key={item.slug}>
                    <div className="eol-tl-head">
                      <span>
                        <Link href={`/tools/${item.slug}`}>
                          <strong>{item.name}</strong>
                        </Link>{" "}
                        <a href={item.category_url_ko} rel="noopener noreferrer" className="mono text-xs">
                          ko {item.ko_rank ?? "-"}위
                        </a>
                      </span>
                      <span className={item.days_left <= 30 ? "mono metric-risk" : "mono metric-warn"}>
                        D-{item.days_left} ({item.eol_date})
                      </span>
                    </div>
                    <div className="eol-tl-track" aria-hidden="true">
                      <div
                        className={item.days_left <= 30 ? "eol-tl-fill eol-tl-risk" : "eol-tl-fill eol-tl-warn"}
                        style={{ width: `${urgencyPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="discovery-card">
            <p className="discovery-kicker">발견 3 · 언어권 급락 &amp; AI 답변 미검출</p>
            <p className="text-sm text-soft" style={{ margin: "0 0 8px" }}>
              한국·북미 상위권이지만 일본(ja)에서 크게 밀리거나, AI 답변에서 <strong>벤더 락인({report.zero_mention_lockin_count}개) · 과금({report.zero_mention_pricing_count}개)</strong>이 0회 언급된 도구들입니다.
            </p>
            <ul className="div-mini-list">
              {report.divergence_tools.slice(0, 3).map((d) => (
                <li key={d.slug}>
                  <Link href={`/tools/${d.slug}`}>
                    <strong>{d.name}</strong>
                  </Link>{" "}
                  <span className="mono text-xs">
                    <a href={d.category_url_ko} rel="noopener noreferrer">
                      ko {d.ko_rank ?? "-"}
                    </a>
                    {" · "}
                    <a href={d.category_url_en} rel="noopener noreferrer">
                      en {d.en_rank ?? "-"}
                    </a>
                    {" · "}
                    <a href={d.category_url_ja} rel="noopener noreferrer">
                      ja {d.ja_rank ?? "-"}
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <AutopsyWorkbench
        initialSlug="grafana"
        autopsies={autopsies}
        categories={categories.map((c) => ({ key: c.key, name_ko: c.name_ko }))}
      />

      <section className="section-rule">
        <h2 className="section-heading">
          <span>추적 카테고리 및 GenRank 공식 원장 바로가기 ({snapshot.edition_week_ko} 주)</span>
          <Link href="/findings" className="section-meta">
            전체 실측 기록 보기 →
          </Link>
        </h2>
        <div className="table-wrap">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>카테고리</th>
                <th className="hide-mobile">GenRank 키</th>
                <th className="num">추적 도구</th>
                <th>GenRank 원문</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.key}>
                  <td>
                    <Link href={`/categories/${cat.key}`}>
                      <strong>{cat.name_ko}</strong>
                    </Link>
                  </td>
                  <td className="mono hide-mobile">{cat.key}</td>
                  <td className="num">{cat.tool_slugs.length}</td>
                  <td>
                    <a href={cat.category_url_ko} rel="noopener noreferrer">
                      ko ↗
                    </a>{" "}
                    ·{" "}
                    <a href={cat.category_url_en} rel="noopener noreferrer">
                      en ↗
                    </a>{" "}
                    ·{" "}
                    <a href={cat.category_url_ja} rel="noopener noreferrer">
                      ja ↗
                    </a>{" "}
                    ·{" "}
                    <a href={cat.question_url_ko} rel="noopener noreferrer">
                      질문 ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
