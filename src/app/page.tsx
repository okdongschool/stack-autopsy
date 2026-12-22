import Link from "next/link";
import { loadExternalLedger, loadGenRankSnapshot, getAllCategories } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
import { AutopsyWorkbench } from "@/components/AutopsyWorkbench";
import type { ToolAutopsy } from "@/lib/types";

export default function HomePage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const categories = getAllCategories();

  const autopsies = Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => Boolean(x));

  const isBootstrap = snapshot.sync_mode === "bootstrap_sample";
  const eolTrackedCount = autopsies.filter((a) => a.ledger.eol.status === "ok").length;
  const noAssertionCount = autopsies.filter((a) => a.ledger.github.license === "NOASSERTION").length;

  return (
    <div className="shell">
      <section className="hero-block">
        <p className="hero-kicker">
          도입 · 결재 직전 3분 검증 · {categories.length}개 소프트웨어 카테고리 · {autopsies.length}개 도구 실측 원장
        </p>
        <h1 className="hero-title">AI가 권한 개발 도구, 도입 전에 공식 원장으로 대조합니다.</h1>
        <p className="hero-lead">
          {isBootstrap
            ? "AI 추천 답변을 그대로 믿고 DB·DevOps·모니터링·IDE를 고르기 전에, 지원 주기(endoflife.date)·라이선스(GitHub SPDX)·누적 보안 권고(OSV.dev)를 공개 원장으로 대조하고 팀 ADR 마크다운으로 내보냅니다. (GenRank 지수는 API 키 연동 후 합산)"
            : "AI 추천 답변을 그대로 믿고 DB·DevOps·모니터링·IDE를 고르기 전에, 지원 주기(endoflife.date)·라이선스(GitHub SPDX)·누적 보안 권고(OSV.dev)와 GenRank.com 지수를 대조하고 팀 ADR 마크다운으로 내보냅니다."}
        </p>
      </section>

      <AutopsyWorkbench initialSlug="postgresql" autopsies={autopsies} />

      <section className="section-rule">
        <h2 className="section-heading">
          <span>추적 카테고리 및 공개 원장 요약</span>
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
                <th>바로가기</th>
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
                      ko
                    </a>{" "}
                    ·{" "}
                    <a href={cat.category_url_en} rel="noopener noreferrer">
                      en
                    </a>{" "}
                    ·{" "}
                    <a href={cat.category_url_ja} rel="noopener noreferrer">
                      ja
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-soft">
          현재 실측된 {autopsies.length}개 도구 중 endoflife.date 지원 주기 추적 도구는{" "}
          <strong className="mono">{eolTrackedCount}/{autopsies.length}개</strong>이며, GitHub API가 라이선스를{" "}
          <span className="mono">NOASSERTION</span>으로 반환해 원문 LICENSE 직접 확인이 필요한 저장소는{" "}
          <strong className="mono">{noAssertionCount}개</strong>입니다.
        </p>
      </section>
    </div>
  );
}
