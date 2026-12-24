import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllCategories, getCategoryByKey, loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
import type { ToolAutopsy } from "@/lib/types";

export function generateStaticParams() {
  return getAllCategories().map((c) => ({ key: c.key }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const { key } = await params;
  const cat = getCategoryByKey(key);
  if (!cat) return { title: "카테고리를 찾을 수 없습니다" };

  return {
    title: `${cat.name_ko} (${cat.key}) 도구 원장 비교`,
    description: `GenRank ${cat.name_ko}(${cat.name_en} / ${cat.name_ja}) 카테고리 추적 도구들의 라이선스·지원 주기(EOL)·OSV 누적 권고·언어별 순위 비교표.`,
    alternates: {
      canonical: `/categories/${cat.key}`,
    },
    openGraph: {
      title: `${cat.name_ko} 도구 원장 비교 | 스택 부검`,
      description: `${cat.name_ko} 카테고리 AI 추천 순위와 외부 공식 원장 교차 비교`,
      images: [`/categories/${cat.key}/opengraph-image`],
    },
    twitter: {
      card: "summary_large_image",
      title: `${cat.name_ko} 도구 원장 비교 | 스택 부검`,
      images: [`/categories/${cat.key}/opengraph-image`],
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const category = snapshot.categories[key];
  if (!category) notFound();

  const allCats = getAllCategories();
  const items = category.tool_slugs
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => Boolean(x));

  return (
    <div className="shell">
      <nav className="chip-group chip-rail chip-scroll-mobile" aria-label="카테고리 전환">
        {allCats.map((c) => (
          <Link
            key={c.key}
            href={`/categories/${c.key}`}
            className={c.key === category.key ? "chip active" : "chip"}
            aria-current={c.key === category.key ? "page" : undefined}
          >
            {c.name_ko}
          </Link>
        ))}
      </nav>

      <section className="hero-block">
        <p className="hero-kicker">
          {category.key} · 측정 주 {snapshot.edition_week_ko} ({snapshot.edition_date_ko}) · 출처: GenRank.com
        </p>
        <h1 className="hero-title">{category.name_ko} 도구 원장 비교</h1>
        <p className="hero-lead">
          {category.name_en} · {category.name_ja}. GenRank 3개 언어 공식 페이지:{" "}
          <a href={category.category_url_ko} rel="noopener noreferrer">
            한국어(ko) ↗
          </a>{" "}
          ·{" "}
          <a href={category.category_url_en} rel="noopener noreferrer">
            북미(en) ↗
          </a>{" "}
          ·{" "}
          <a href={category.category_url_ja} rel="noopener noreferrer">
            일본(ja) ↗
          </a>{" "}
          ·{" "}
          <a href={category.question_url_ko} rel="noopener noreferrer">
            대표 질문 ↗
          </a>
        </p>
      </section>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>도구</th>
              <th>GenRank (ko / en / ja)</th>
              <th>사각지대</th>
              <th>라이선스(SPDX)</th>
              <th>최근접 EOL</th>
              <th className="num">OSV 누적</th>
              <th>경고</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.tool.slug}>
                <td>
                  <div>
                    <Link href={`/tools/${a.tool.slug}`}>
                      <strong>{a.tool.name}</strong>
                    </Link>
                  </div>
                  {a.tool.genrank_entity_url ? (
                    <a href={a.tool.genrank_entity_url} rel="noopener noreferrer" className="text-xs text-muted">
                      GenRank ↗
                    </a>
                  ) : null}
                </td>
                <td className="mono">
                  <a href={a.tool.ranks.ko.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.ko.rank !== null ? `${a.tool.ranks.ko.rank}위` : "-"}
                  </a>
                  {" / "}
                  <a href={a.tool.ranks.en.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.en.rank !== null ? `${a.tool.ranks.en.rank}위` : "-"}
                  </a>
                  {" / "}
                  <a href={a.tool.ranks.ja.genrank_category_url} rel="noopener noreferrer">
                    {a.tool.ranks.ja.rank !== null ? `${a.tool.ranks.ja.rank}위` : "-"}
                  </a>
                </td>
                <td className="mono">
                  <strong>{a.blindspot_score}</strong>/100
                </td>
                <td className="mono">{a.ledger.github.license ?? "비공개/상용"}</td>
                <td className="mono">
                  {a.ledger.eol.nearest_active_eol_date
                    ? `${a.ledger.eol.nearest_active_eol_date}${a.eol_days_left !== null && a.eol_days_left <= 120 ? ` (D-${a.eol_days_left})` : ""}`
                    : a.ledger.eol.status === "ok"
                    ? `최신 ${a.ledger.eol.latest_cycle}`
                    : "해당 없음"}
                </td>
                <td className="num">
                  {a.ledger.osv.status === "ok" ? `${a.ledger.osv.total_advisories}` : "-"}
                </td>
                <td>
                  <span
                    className={
                      a.key_warnings.length > 0
                        ? "status-tag status-warn status-xs"
                        : "status-tag status-pass status-xs"
                    }
                  >
                    {a.key_warnings.length > 0 ? `${a.key_warnings.length}건` : "정상"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted" style={{ marginTop: 12 }}>
        ※ 측정 주 {snapshot.edition_week_ko} ({snapshot.edition_date_ko}) 기준. 각 순위 숫자를 누르면 해당 언어권 GenRank.com 카테고리 페이지로 이동합니다. OSV 누적 건수는 연결된 대표 패키지의 과거 권고 합산(버전 미지정 참고치)입니다.
      </p>
    </div>
  );
}
