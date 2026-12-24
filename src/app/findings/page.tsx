import type { Metadata } from "next";
import Link from "next/link";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { RankLinks } from "@/components/GenRankLinks";
import { loadAllAutopsies } from "@/lib/autopsies";
import { buildBlindspotReport } from "@/lib/autopsy-engine";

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
  const autopsies = loadAllAutopsies();
  const bySlug = new Map(autopsies.map((a) => [a.tool.slug, a]));
  const week = snapshot.edition_week_ko;

  const report = buildBlindspotReport(autopsies);
  const tools = Object.values(ledger.tools);
  const llmsYes = tools.filter((t) => t.docs.llms_txt_present);
  const noAssert = tools.filter((t) => t.github.license === "NOASSERTION");
  const osvTracked = tools
    .filter((t) => t.osv.status === "ok")
    .sort((a, b) => (b.osv.total_advisories ?? 0) - (a.osv.total_advisories ?? 0));

  return (
    <div className="wrap findings">
      <section className="page-head">
        <h1>실측 사각지대 기록</h1>
        <p>
          AI 추천 순위와 공식 원장을 도구 {tools.length}개 전부에 대해 맞춰 본 결과입니다. 순위는{" "}
          <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
            GenRank.com
          </a>{" "}
          {week} 주({snapshot.edition_date_ko}), 원장은 {ledger.synced_at.slice(0, 10)}에 받았습니다.
        </p>
      </section>

      <section aria-labelledby="f1">
        <h2 id="f1">AI 추천과 원장이 가장 어긋난 도구</h2>
        <p>
          GenRank.com 상위 5위에 든 도구 {report.top5_tool_count}개 가운데 <strong>{report.top5_with_warnings_count}개</strong>에 라이선스 제한이나 곧 끝나는 지원이 있습니다. 사각지대 지수는 순위가 높은데 경고와 빠진 설명이 많을수록 커집니다.
        </p>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">도구</th>
              <th scope="col">사각지대 지수</th>
              <th scope="col">GenRank AI 추천 순위</th>
              <th scope="col">확인한 사실</th>
            </tr>
          </thead>
          <tbody>
            {report.top_contradictions.map((c) => (
              <tr key={c.slug}>
                <th scope="row">
                  <Link href={`/tools/${c.slug}`} className="tool-name">
                    {c.name}
                  </Link>
                </th>
                <td data-label="사각지대 지수" className="num">
                  {c.blindspot_score}/100
                </td>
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

      <section aria-labelledby="f2">
        <h2 id="f2">나라마다 추천이 크게 갈리는 도구</h2>
        <p>
          언어권 사이 순위가 6계단 이상 벌어진 도구 {report.divergence_tools.length}개입니다. 한국어는 매주, 북미와 일본은 매월 측정이라 시점 차이도 섞여 있습니다.
        </p>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">도구</th>
              <th scope="col">GenRank AI 추천 순위</th>
              <th scope="col">가장 큰 차이</th>
            </tr>
          </thead>
          <tbody>
            {report.divergence_tools.map((d) => (
              <tr key={d.slug}>
                <th scope="row">
                  <Link href={`/tools/${d.slug}`} className="tool-name">
                    {d.name}
                  </Link>
                </th>
                <td data-label="AI 추천 순위">
                  <RankLinks ranks={bySlug.get(d.slug)!.tool.ranks} week={week} />
                </td>
                <td data-label="가장 큰 차이" className="num">
                  {d.spread}계단
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="f3">
        <h2 id="f3">GitHub가 라이선스를 알려 주지 못하는 도구</h2>
        <p>
          GitHub API는 도구 {noAssert.length}개에 대해 판별 불가(<code>NOASSERTION</code>)를 돌려줍니다. 자유롭게 쓸 수 있는 것과 사용 제한이 있는 것이 같은 값으로 섞여 나오므로, 원문을 직접 읽어 적었습니다.
        </p>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">도구</th>
              <th scope="col">공식 LICENSE 원문 내용</th>
              <th scope="col">확인한 날</th>
            </tr>
          </thead>
          <tbody>
            {noAssert.map((t) => {
              const entry = snapshot.tools[t.slug];
              return (
                <tr key={t.slug}>
                  <th scope="row">
                    <Link href={`/tools/${t.slug}`} className="tool-name">
                      {t.name}
                    </Link>
                  </th>
                  <td data-label="원문 내용">
                    {entry ? (
                      <a href={entry.official_license_url} rel="noopener noreferrer">
                        {entry.official_license_note}
                      </a>
                    ) : (
                      "확인 필요"
                    )}
                  </td>
                  <td data-label="확인한 날" className="num">
                    {entry?.license_verified_date ?? "없음"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="f4">
        <h2 id="f4">누적 보안 권고</h2>
        <p>
          버전을 가리지 않은 과거 전체 기록입니다. 일부는 서버가 아니라 npm 클라이언트 패키지라서, 건수만으로 위험 순서를 매기지 않습니다. 내가 쓰는 버전에 해당하는 권고는 <Link href="/">부검실</Link>에서 확인하세요.
        </p>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">도구</th>
              <th scope="col">대조한 패키지</th>
              <th scope="col">누적</th>
              <th scope="col">2024년 이후</th>
              <th scope="col">최근 권고</th>
            </tr>
          </thead>
          <tbody>
            {osvTracked.map((t) => {
              const latest = t.osv.latest_ids?.[0]?.id;
              return (
                <tr key={t.slug}>
                  <th scope="row">
                    <Link href={`/tools/${t.slug}`} className="tool-name">
                      {t.name}
                    </Link>
                  </th>
                  <td data-label="대조한 패키지" className="mono">
                    {t.osv.ecosystem} {t.osv.package_name}
                  </td>
                  <td data-label="누적" className="num">
                    {t.osv.total_advisories}건
                  </td>
                  <td data-label="2024년 이후" className="num">
                    {t.osv.advisories_since_2024}건
                  </td>
                  <td data-label="최근 권고" className="mono">
                    {latest ? (
                      <a href={`https://osv.dev/vulnerability/${latest}`} rel="noopener noreferrer">
                        {latest}
                      </a>
                    ) : (
                      "없음"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="f5">
        <h2 id="f5">AI가 읽을 문서를 따로 두는 도구</h2>
        <p>
          {tools.length}개 가운데 {llmsYes.length}개가 공식 사이트에 AI용 안내 파일(<code>/llms.txt</code>)을 두었습니다:{" "}
          {llmsYes.map((t, i) => (
            <span key={t.slug}>
              {i > 0 ? ", " : ""}
              <Link href={`/tools/${t.slug}`}>{t.name}</Link>
            </span>
          ))}
          .
        </p>
      </section>

      <section aria-labelledby="f6">
        <h2 id="f6">데이터 한계</h2>
        <ul className="limits">
          <li>AI 추천 순위는 AI 답변에 얼마나 자주, 앞에 나왔는지를 잰 값입니다. 품질이나 보안 순위가 아닙니다.</li>
          <li>위험 언급 여부는 한국어 대표 질문의 답변에서 관련 표현을 찾은 결과입니다. 다른 질문에서는 언급했을 수 있습니다.</li>
          <li>GenRank 답변 원문은 저장하거나 다시 배포하지 않고, 계산한 수치와 원문 링크만 둡니다.</li>
          <li>공개 API와 각 사이트의 robots.txt가 허용한 범위만 읽습니다.</li>
          <li>라이선스 설명은 법률 자문이 아닙니다. 계약이나 판매에 쓰기 전에는 원문과 담당자를 확인하세요.</li>
        </ul>
      </section>
    </div>
  );
}
