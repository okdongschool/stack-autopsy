import type { Metadata } from "next";
import Link from "next/link";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";

export const metadata: Metadata = {
  title: "실측 기록 및 데이터 한계",
  description:
    "2026-12-22 기준 개발 도구 18개의 endoflife.date, OSV.dev, GitHub SPDX 라이선스, 공식 문서 llms.txt 및 robots.txt 실측 결과와 해석상 한계.",
};

export default function FindingsPage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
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
        <p className="hero-kicker">실측 기준일 {ledger.synced_at.slice(0, 10)} · 도구 {tools.length}개 전수 점검</p>
        <h1 className="hero-title">원장 실측 기록과 데이터 한계</h1>
        <p className="hero-lead">
          AI 추천을 도입 기준으로 삼기 전에 직접 확인한 1차 외부 원장 관측치입니다. 측정할 수 없는 항목은 추정하지 않고 ‘해당 없음’ 또는 ‘연동 대기’로 남겼습니다.
        </p>
      </section>

      <section>
        <h2 className="section-heading">1. GitHub API 라이선스 NOASSERTION 현상 ({noAssert.length}개)</h2>
        <p className="text-sm text-soft">
          자동화 도구가 GitHub API의 <span className="mono">license.spdx_id</span>만 믿으면{" "}
          <strong>{noAssert.length}개</strong> 주요 도구에서 판별 불가(<span className="mono">NOASSERTION</span>)가 반환됩니다.
          이 안에는 허용적 라이선스(PostgreSQL, SQLite)뿐 아니라 상용·소스 공개 제약이 있는 라이선스(SSPL, BSL-1.1, FSL-1.1, 이중 라이선스)가 섞여 있습니다.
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
        <h2 className="section-heading">2. OSV.dev 대표 패키지 누적 권고 건수 (버전 미지정 참고치)</h2>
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
        <h2 className="section-heading">3. 부가 참고: 공식 문서 /llms.txt 제공 현황 (실측)</h2>
        <p className="text-sm text-soft">
          추적 도구 {tools.length}개 중 <strong>{llmsYes.length}개</strong>만 루트에 텍스트 형식의{" "}
          <span className="mono">/llms.txt</span>를 제공하고 있었으며(SPA HTML 대체 응답 제외 검증),{" "}
          <strong>{llmsNo.length}개</strong>는 미제공 상태였습니다. 이 수치는 AI 추천 순위나 제품 품질의 직접 원인이 아닌 부가 참고 지표입니다.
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
                  <span className="status-tag status-pass">제공 ({llmsYes.length}개)</span>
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
                  <span className="status-tag status-unknown">미제공 ({llmsNo.length}개)</span>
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
        <h2 className="section-heading">4. 해석상 한계 및 주의사항</h2>
        <ul className="text-sm text-soft" style={{ paddingLeft: 20 }}>
          <li>
            <strong>GenRank 연동 상태:</strong> 현재 <span className="mono">sync_mode = &quot;{snapshot.sync_mode}&quot;</span> 입니다.{" "}
            {snapshot.sync_mode === "bootstrap_sample"
              ? "API 키 연동 전이므로 3개 언어 순위와 답변 내 표현 미검출 건수는 실측치로 표시하지 않았습니다."
              : "실측 API 응답 기반 파생 집계치만 저장했습니다."}
          </li>
          <li>
            <strong>주간 vs 월간 주기 차이:</strong> GenRank 한국어(ko) 지수는 주간, 북미(en)·일본(ja) 지수는 월간 측정입니다.
          </li>
          <li>
            <strong>robots.txt 및 약관 준수:</strong> 외부 수집 스크립트는 공식 공개 API와 <span className="mono">robots.txt</span> 허용 범위만 호출하며, GenRank 원문 답변(<span className="mono">response_text</span>)을 대량 DB로 재배포하지 않습니다.
          </li>
          <li>
            <strong>출처:</strong> <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">GenRank.com</a> ·{" "}
            <a href="https://endoflife.date" rel="noopener noreferrer">endoflife.date</a> ·{" "}
            <a href="https://osv.dev" rel="noopener noreferrer">OSV.dev</a> ·{" "}
            <a href="https://docs.github.com/rest" rel="noopener noreferrer">GitHub REST API</a>
          </li>
        </ul>
      </section>
    </div>
  );
}
