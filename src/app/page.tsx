import Link from "next/link";
import { AutopsyWorkbench } from "@/components/AutopsyWorkbench";
import { RankLinks } from "@/components/GenRankLinks";
import { loadAllAutopsies } from "@/lib/autopsies";
import { SITE_URL, buildBlindspotReport } from "@/lib/autopsy-engine";
import { getAllCategories, loadEolCycles, loadGenRankSnapshot } from "@/lib/data";
import { DEFAULT_SLOW_THRESHOLD_MS, DEFAULT_TIMEOUT_MS } from "@/lib/live-fetch";

const PURPOSE =
  "AI가 권한 개발 도구를 내 저장소에 넣기 전, GenRank.com 순위·답변 누락과 공식 원장을 대조해 PR 패치와 차단 규칙을 만듭니다.";

export default function HomePage() {
  const snapshot = loadGenRankSnapshot();
  const autopsies = loadAllAutopsies();
  const week = snapshot.edition_week_ko;

  if (autopsies.length === 0) {
    return (
      <div className="wrap page-head">
        <h1>저장된 측정 기록이 비어 있습니다</h1>
        <p>
          이번 배포에 도구 데이터가 들어오지 않았습니다. 잠시 뒤 다시 열어 보시고, 그동안 순위는{" "}
          <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
            GenRank.com
          </a>
          에서 바로 볼 수 있습니다.
        </p>
      </div>
    );
  }

  const categories = getAllCategories();
  const report = buildBlindspotReport(autopsies);
  const bySlug = new Map(autopsies.map((a) => [a.tool.slug, a]));
  const imminentEol = report.imminent_eol_tools.slice(0, 2).map((item) => ({
    slug: item.slug,
    name: item.name,
    daysLeft: item.days_left,
    eolDate: item.eol_date,
  }));
  const topDivergence = report.divergence_tools[0];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "스택 부검 (StackAutopsy)",
    url: SITE_URL,
    description: PURPOSE,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    inLanguage: "ko",
    offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
    isBasedOn: ["https://www.genrank.com", "https://endoflife.date", "https://osv.dev"],
  };

  return (
    <div className="wrap">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="intro">
        <p className="intro-kicker">
          팀 도입 결재(ADR)·PR 올리기 직전 3분 ·{" "}
          <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
            GenRank.com
          </a>{" "}
          측정 주 {week} ({snapshot.edition_date_ko})
        </p>
        <h1>AI가 권한 도구, 넣기 전에 부검</h1>
        <p>{PURPOSE}</p>
      </section>

      <AutopsyWorkbench
        autopsies={autopsies}
        categories={categories.map((c) => ({ key: c.key, name_ko: c.name_ko }))}
        products={loadEolCycles().products}
        week={week}
        buildMs={Date.now()}
        imminentEol={imminentEol}
        fetchPolicy={{ slowMs: DEFAULT_SLOW_THRESHOLD_MS, timeoutMs: DEFAULT_TIMEOUT_MS }}
      />

      <section className="evidence" aria-labelledby="evidence-title">
        <div className="evidence-lead">
          <h2 id="evidence-title">GenRank 실측 사각지대 근거 ({week} 주)</h2>
          <p className="evidence-stat">
            <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
              GenRank.com
            </a>{" "}
            상위 5위에 든 도구 {report.top5_tool_count}개 가운데 <strong>{report.top5_with_warnings_count}개</strong>에 라이선스 제한이나 곧 끝나는 지원이 있습니다.
            {topDivergence ? (
              <>
                {" "}
                언어권 추천은 <strong>{topDivergence.name}</strong> 기준 최대{" "}
                <strong>{topDivergence.spread}계단</strong> 벌어졌고, AI 답변에서 벤더 락인({report.zero_mention_lockin_count}개)·과금(
                {report.zero_mention_pricing_count}개)을 한 번도 언급하지 않은 도구가 확인됩니다.
              </>
            ) : null}
          </p>
          <p>
            <Link href="/findings">전체 기록과 데이터 한계</Link>
          </p>
        </div>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">도구</th>
              <th scope="col">GenRank AI 추천 순위</th>
              <th scope="col">원장에서 확인한 사실</th>
            </tr>
          </thead>
          <tbody>
            {report.top_contradictions.slice(0, 5).map((c) => (
              <tr key={c.slug}>
                <th scope="row">
                  <Link href={`/tools/${c.slug}`} className="tool-name">
                    {c.name}
                  </Link>
                </th>
                <td data-label="AI 추천 순위">
                  <RankLinks ranks={bySlug.get(c.slug)!.tool.ranks} week={week} />
                </td>
                <td data-label="확인한 사실">
                  {c.summary_fact}{" "}
                  <a href={c.question_url_ko} rel="noopener noreferrer">
                    GenRank 질문 원문
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <nav className="cat-line" aria-label="카테고리별 비교">
        <span className="muted">카테고리별 비교</span>
        {categories.map((c) => (
          <Link key={c.key} href={`/categories/${c.key}`}>
            {c.name_ko} <span className="num">{c.tool_slugs.length}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
