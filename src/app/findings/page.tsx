import type { Metadata } from "next";
import Link from "next/link";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildBlindspotReport, buildToolAutopsy } from "@/lib/autopsy-engine";
import type { ToolAutopsy } from "@/lib/types";

export const metadata: Metadata = {
  title: "사각지대 실측 기록 및 데이터 한계",
  description:
    "GenRank.com 3개 언어 지수와 endoflife.date, OSV.dev, GitHub SPDX 라이선스, 공식 문서 llms.txt를 교차 대조해 드러난 AI 추천 사각지대 실측 결과와 해석 한계.",
  alternates: {
    canonical: "/findings",
  },
  openGraph: {
    title: "사각지대 실측 기록 및 데이터 한계 | 스택 부검",
    description:
      "AI 상위 추천 도구 중 임박 EOL, AGPL/BSL/SSPL 라이선스 제약, 언어별 순위 급락, AI 답변 미검출 실측 데이터.",
    images: ["/findings/opengraph-image"],
  },
  twitter: {
    card: "summary_large_image",
    title: "사각지대 실측 기록 | 스택 부검",
    images: ["/findings/opengraph-image"],
  },
};

export default function FindingsPage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsies = Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => Boolean(x));

  const report = buildBlindspotReport(autopsies);
  const tools = Object.values(ledger.tools);
  const llmsYes = tools.filter((t) => t.docs.llms_txt_present);
  const llmsNo = tools.filter((t) => !t.docs.llms_txt_present);
  const noAssert = tools.filter((t) => t.github.license === "NOASSERTION");
  const osvTracked = tools
    .filter((t) => t.osv.status === "ok")
    .sort((a, b) => (b.osv.total_advisories ?? 0) - (a.osv.total_advisories ?? 0));

  return (
    <div className="shell">
      <section className="hero-block">
        <p className="hero-kicker">
          측정 주 {snapshot.edition_week_ko} ({snapshot.edition_date_ko}) · 외부 원장 {ledger.synced_at.slice(0, 10)} · 도구 {tools.length}개 전수 교차 대조
        </p>
        <h1 className="hero-title">AI 추천 사각지대 실측 기록과 데이터 한계</h1>
        <p className="hero-lead">
          GenRank.com 추천 순위와 1차 외부 공개 원장(endoflife.date · OSV.dev · GitHub)을 교차했을 때, AI 답변만 보고 도입했다가 실무에서 부딪히는 핵심 괴리를 근거 수치와 원문 링크로 정리했습니다.
        </p>
      </section>

      <section>
        <h2 className="section-heading">
          <span>1. AI 추천 vs 원장 사각지대 상위 6개 도구 ({snapshot.edition_week_ko} 주)</span>
          <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer" className="section-meta">
            출처: GenRank.com ↗
          </a>
        </h2>
        <p className="text-sm text-soft">
          GenRank 상위 5위 진입 도구 {report.top5_tool_count}개 중 <strong>{report.top5_with_warnings_count}개</strong>에서 라이선스 제약 또는 임박한 EOL 경고가 확인되었습니다.
        </p>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>도구</th>
                <th className="num">사각지대 지수</th>
                <th>GenRank (ko/en/ja)</th>
                <th>핵심 괴리 근거</th>
                <th>질문 원문</th>
              </tr>
            </thead>
            <tbody>
              {report.top_contradictions.map((c) => {
                const a = autopsies.find((x) => x.tool.slug === c.slug)!;
                return (
                  <tr key={c.slug}>
                    <td>
                      <Link href={`/tools/${c.slug}`}>
                        <strong>{c.name}</strong>
                      </Link>
                      {c.genrank_entity_url ? (
                        <div>
                          <a href={c.genrank_entity_url} rel="noopener noreferrer" className="text-xs text-muted">
                            GenRank 브랜드 ↗
                          </a>
                        </div>
                      ) : null}
                    </td>
                    <td className="num mono">
                      <strong>{c.blindspot_score}</strong>/100
                    </td>
                    <td className="mono">
                      <a href={a.tool.ranks.ko.genrank_category_url} rel="noopener noreferrer">
                        {c.ko_rank ?? "-"}
                      </a>
                      {" / "}
                      <a href={a.tool.ranks.en.genrank_category_url} rel="noopener noreferrer">
                        {c.en_rank ?? "-"}
                      </a>
                      {" / "}
                      <a href={a.tool.ranks.ja.genrank_category_url} rel="noopener noreferrer">
                        {c.ja_rank ?? "-"}
                      </a>
                    </td>
                    <td className="wrap-cell">{c.summary_fact}</td>
                    <td>
                      <a href={c.question_url_ko} rel="noopener noreferrer">
                        원문 ↗
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-rule">
        <h2 className="section-heading">2. 언어권 순위 편차 6계단 이상 도구 ({report.divergence_tools.length}개)</h2>
        <p className="text-sm text-soft">
          한국어(주간)와 북미·일본(월간) 지수 사이에서 6계단 이상 벌어진 도구입니다. 특히 라이선스 전환 이력(BSL-1.1, SSPL v1)이 있는 도구가 일본어권에서 크게 하락한 점이 관측됩니다.
        </p>
        <div className="table-wrap">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>도구</th>
                <th className="num">ko (주간)</th>
                <th className="num">en (월간)</th>
                <th className="num">ja (월간)</th>
                <th className="num">최대 편차</th>
              </tr>
            </thead>
            <tbody>
              {report.divergence_tools.map((d) => (
                <tr key={d.slug}>
                  <td>
                    <Link href={`/tools/${d.slug}`}>
                      <strong>{d.name}</strong>
                    </Link>
                  </td>
                  <td className="num mono">
                    <a href={d.category_url_ko} rel="noopener noreferrer">
                      {d.ko_rank !== null ? `${d.ko_rank}위` : "미포함"}
                    </a>
                  </td>
                  <td className="num mono">
                    <a href={d.category_url_en} rel="noopener noreferrer">
                      {d.en_rank !== null ? `${d.en_rank}위` : "미포함"}
                    </a>
                  </td>
                  <td className="num mono">
                    <a href={d.category_url_ja} rel="noopener noreferrer">
                      {d.ja_rank !== null ? `${d.ja_rank}위` : "미포함"}
                    </a>
                  </td>
                  <td className="num mono">
                    <strong>{d.spread}계단</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-rule">
        <h2 className="section-heading">3. GitHub API 라이선스 NOASSERTION 현상 ({noAssert.length}개)</h2>
        <p className="text-sm text-soft">
          자동화 도구가 GitHub API의 <span className="mono">license.spdx_id</span>만 믿으면{" "}
          <strong>{noAssert.length}개</strong> 주요 도구에서 판별 불가(<span className="mono">NOASSERTION</span>)가 반환됩니다.
          이 안에는 허용적 라이선스(PostgreSQL, SQLite)뿐 아니라 상용·소스 공개 제약(SSPL, BSL-1.1, FSL-1.1, 이중 라이선스)이 섞여 있습니다.
        </p>
        <div className="table-wrap">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>도구</th>
                <th>공식 LICENSE 확인 메모</th>
                <th>확인일</th>
              </tr>
            </thead>
            <tbody>
              {noAssert.map((t) => {
                const grTool = snapshot.tools[t.slug];
                return (
                  <tr key={t.slug}>
                    <td>
                      <Link href={`/tools/${t.slug}`}>
                        <strong>{t.name}</strong>
                      </Link>
                    </td>
                    <td className="wrap-cell">{grTool?.official_license_note ?? "확인 필요"}</td>
                    <td className="mono">{grTool?.license_verified_date ?? "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-rule">
        <h2 className="section-heading">4. OSV.dev 대표 패키지 누적 권고 건수 (버전 미지정 참고치)</h2>
        <p className="text-sm text-soft">
          아래 수치는 특정 버전을 지정하지 않은 과거 누적 권고 건수입니다. 일부 항목은 서버 본체가 아닌 npm 클라이언트·SDK 패키지이므로, 절대 건수만으로 보안 위험도를 서열화하지 않습니다.
        </p>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>도구</th>
                <th>생태계 / 패키지</th>
                <th className="num">누적 권고</th>
                <th className="num">2024년 이후</th>
                <th>최근 권고 ID</th>
              </tr>
            </thead>
            <tbody>
              {osvTracked.map((t) => (
                <tr key={t.slug}>
                  <td>
                    <Link href={`/tools/${t.slug}`}>
                      <strong>{t.name}</strong>
                    </Link>
                  </td>
                  <td className="mono">
                    {t.osv.ecosystem}/{t.osv.package_name}
                  </td>
                  <td className="num">{t.osv.total_advisories}</td>
                  <td className="num">{t.osv.advisories_since_2024}</td>
                  <td className="mono">{t.osv.latest_ids?.[0]?.id ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-rule">
        <h2 className="section-heading">5. 부가 참고: 공식 문서 /llms.txt 제공 현황 (실측)</h2>
        <p className="text-sm text-soft">
          추적 도구 {tools.length}개 중 <strong>{llmsYes.length}개</strong>만 루트에 텍스트 형식의{" "}
          <span className="mono">/llms.txt</span>를 제공하고 있었으며(SPA HTML 대체 응답 제외 검증),{" "}
          <strong>{llmsNo.length}개</strong>는 미제공 상태였습니다.
        </p>
        <div className="table-wrap">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>구분</th>
                <th>해당 도구</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <span className="status-tag status-pass status-xs">제공 ({llmsYes.length}개)</span>
                </td>
                <td className="wrap-cell">
                  {llmsYes.map((t, i) => (
                    <span key={t.slug}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/tools/${t.slug}`}>{t.name}</Link>
                    </span>
                  ))}
                </td>
              </tr>
              <tr>
                <td>
                  <span className="status-tag status-unknown status-xs">미제공 ({llmsNo.length}개)</span>
                </td>
                <td className="wrap-cell">
                  {llmsNo.map((t, i) => (
                    <span key={t.slug}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/tools/${t.slug}`}>{t.name}</Link>
                    </span>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-rule">
        <h2 className="section-heading">6. 해석상 한계 및 주의사항</h2>
        <ul className="text-sm text-soft" style={{ paddingLeft: 20 }}>
          <li>
            <strong>GenRank 연동 상태:</strong> 현재 <span className="mono">sync_mode = &quot;{snapshot.sync_mode}&quot;</span> ({snapshot.edition_week_ko} 주). 실측 API 응답 기반 파생 집계치만 저장했습니다.
          </li>
          <li>
            <strong>주간 vs 월간 주기 차이:</strong> GenRank 한국어(ko) 지수는 주간, 북미(en)·일본(ja) 지수는 월간 측정입니다.
          </li>
          <li>
            <strong>robots.txt 및 약관 준수:</strong> 외부 수집 스크립트는 공식 공개 API와 <span className="mono">robots.txt</span> 허용 범위만 호출하며, GenRank 원문 답변(<span className="mono">response_text</span>)을 대량 DB로 재배포하지 않습니다.
          </li>
          <li>
            <strong>출처:</strong>{" "}
            <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
              GenRank.com
            </a>{" "}
            ·{" "}
            <a href="https://endoflife.date" rel="noopener noreferrer">
              endoflife.date
            </a>{" "}
            ·{" "}
            <a href="https://osv.dev" rel="noopener noreferrer">
              OSV.dev
            </a>{" "}
            ·{" "}
            <a href="https://docs.github.com/rest" rel="noopener noreferrer">
              GitHub REST API
            </a>
          </li>
        </ul>
      </section>
    </div>
  );
}
