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
    description: `GenRank ${cat.name_ko}(${cat.name_en} / ${cat.name_ja}) 카테고리 추적 도구들의 라이선스·지원 주기(EOL)·OSV 누적 권고·llms.txt 비교표.`,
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
      <nav className="chip-group chip-rail" aria-label="카테고리 전환">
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
          {category.key} · 측정 주 {snapshot.edition_week_ko} ({snapshot.edition_date_ko})
        </p>
        <h1 className="hero-title">{category.name_ko} 도구 원장 비교</h1>
        <p className="hero-lead">
          {category.name_en} · {category.name_ja}. GenRank 3개 언어 공식 페이지:{" "}
          <a href={category.category_url_ko} rel="noopener noreferrer">
            한국어(ko)
          </a>{" "}
          ·{" "}
          <a href={category.category_url_en} rel="noopener noreferrer">
            북미(en)
          </a>{" "}
          ·{" "}
          <a href={category.category_url_ja} rel="noopener noreferrer">
            일본(ja)
          </a>
        </p>
      </section>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>도구</th>
              <th>GitHub SPDX</th>
              <th>지원 주기(EOL)</th>
              <th className="num">OSV 누적</th>
              <th className="num">GitHub 스타</th>
              <th>GenRank (ko/en/ja)</th>
              <th>경고</th>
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
                <td className="mono">{a.ledger.github.license ?? "비공개/상용"}</td>
                <td className="mono">
                  {a.ledger.eol.status === "ok"
                    ? `최신 ${a.ledger.eol.latest_cycle}`
                    : a.ledger.eol.status === "not_tracked"
                    ? "해당 없음"
                    : "조회 실패"}
                </td>
                <td className="num">
                  {a.ledger.osv.status === "ok" ? `${a.ledger.osv.total_advisories}` : "-"}
                </td>
                <td className="num">
                  {a.ledger.github.stars !== null && a.ledger.github.stars !== undefined
                    ? a.ledger.github.stars.toLocaleString()
                    : "-"}
                </td>
                <td className="mono">
                  {a.tool.ranks.ko.rank ?? "-"} / {a.tool.ranks.en.rank ?? "-"} / {a.tool.ranks.ja.rank ?? "-"}
                </td>
                <td>
                  <span
                    className={
                      a.key_warnings.length > 0
                        ? "status-tag status-warn"
                        : "status-tag status-pass"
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
        ※ OSV 누적 건수는 연결된 대표 패키지의 과거 권고 합산(버전 미지정 참고치)이며, 현재 도입할 버전의 취약 여부를 뜻하지 않습니다. GitHub API가{" "}
        <span className="mono">NOASSERTION</span>을 반환한 경우 각 도구 상세 페이지에서 공식 LICENSE 확인 결과를 별도 표기합니다.
      </p>
    </div>
  );
}
