import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LedgerTable } from "@/components/LedgerTable";
import { loadAllAutopsies } from "@/lib/autopsies";
import { getAllCategories, getCategoryByKey, loadEolCycles, loadGenRankSnapshot } from "@/lib/data";
import { assessStack, detectedFromSlugs } from "@/lib/stack-assess";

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
    title: `${cat.name_ko} 도구 원장 비교`,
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
  const category = snapshot.categories[key];
  if (!category) notFound();

  const week = snapshot.edition_week_ko;
  const detected = detectedFromSlugs(category.tool_slugs);
  const bySlug = Object.fromEntries(loadAllAutopsies().map((a) => [a.tool.slug, a]));
  const items = assessStack(detected, bySlug, loadEolCycles().products, Date.now());

  return (
    <div className="wrap">
      <nav className="cat-line cat-switch" aria-label="카테고리 전환">
        {getAllCategories().map((c) => (
          <Link key={c.key} href={`/categories/${c.key}`} aria-current={c.key === category.key ? "page" : undefined}>
            {c.name_ko}
          </Link>
        ))}
      </nav>

      <section className="page-head">
        <h1>{category.name_ko} 도구 비교</h1>
        <p>
          AI가 자주 권하는 도구 {items.length}개의 라이선스, 지원 종료일, 보안 권고를 나란히 놓았습니다. GenRank.com 원문:{" "}
          <a href={category.category_url_ko} rel="noopener noreferrer">
            한국어
          </a>
          ,{" "}
          <a href={category.category_url_en} rel="noopener noreferrer">
            북미
          </a>
          ,{" "}
          <a href={category.category_url_ja} rel="noopener noreferrer">
            일본
          </a>
          ,{" "}
          <a href={category.question_url_ko} rel="noopener noreferrer">
            대표 질문
          </a>{" "}
          ({week} 주)
        </p>
      </section>

      {items.length > 0 ? (
        <LedgerTable items={items} week={week} />
      ) : (
        <p className="panel-empty">
          이 카테고리에는 아직 추적하는 도구가 없습니다. <Link href="/">부검실</Link>에서 도구 이름으로 조회해 보세요.
        </p>
      )}

      <p className="fine">
        순위 숫자를 누르면 그 언어의 GenRank.com 순위가 열립니다. 보안 권고는 버전을 가리지 않은 누적 기록이라 많다고 더 위험하다는 뜻은 아닙니다.
      </p>
    </div>
  );
}
