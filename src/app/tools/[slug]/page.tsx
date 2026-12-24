import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllTools, loadEolCycles, loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
import { detectedFromSlugs, assessStack } from "@/lib/stack-assess";
import { AutopsyView } from "@/components/AutopsyView";

export function generateStaticParams() {
  return getAllTools().map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsy = buildToolAutopsy(slug, snapshot, ledger);
  if (!autopsy) return { title: "도구를 찾을 수 없습니다" };

  const title = `${autopsy.tool.name} 도입 전 부검: 라이선스·지원 종료·보안 권고 (경고 ${autopsy.key_warnings.length}건)`;
  const description = `${autopsy.tool.name} (${autopsy.category.name_ko}): ${autopsy.tool.official_license_note}. GenRank ${autopsy.edition_week_ko} 주 한국어 ${autopsy.tool.ranks.ko.rank === null ? "순위 밖" : `${autopsy.tool.ranks.ko.rank}위`} · 사각지대 지수 ${autopsy.blindspot_score}/100.`;

  return {
    title,
    description,
    alternates: {
      canonical: `/tools/${autopsy.tool.slug}`,
    },
    openGraph: {
      title: `${autopsy.tool.name} 도입 전 부검 | 스택 부검`,
      description,
      images: [`/tools/${autopsy.tool.slug}/opengraph-image`],
    },
    twitter: {
      card: "summary_large_image",
      title: `${autopsy.tool.name} 도입 전 부검 | 스택 부검`,
      description,
      images: [`/tools/${autopsy.tool.slug}/opengraph-image`],
    },
  };
}

export default async function ToolDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsy = buildToolAutopsy(slug, snapshot, ledger);
  if (!autopsy) notFound();
  const [item] = assessStack(detectedFromSlugs([slug]), { [slug]: autopsy }, loadEolCycles().products, Date.now());

  return (
    <div className="wrap">
      <nav className="crumbs" aria-label="현재 위치">
        <Link href="/">부검실</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/categories/${autopsy.category.key}`}>{autopsy.category.name_ko}</Link>
      </nav>
      <AutopsyView item={item} week={autopsy.edition_week_ko} />
    </div>
  );
}
