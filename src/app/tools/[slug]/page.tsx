import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllTools, loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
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

  const title = `${autopsy.tool.name} 도입 전 부검 — 라이선스·EOL·OSV (경고 ${autopsy.key_warnings.length}건)`;
  const description = `${autopsy.tool.name} (${autopsy.category.name_ko}): ${autopsy.tool.official_license_note}. GenRank ${autopsy.edition_week_ko} 주 ko ${autopsy.tool.ranks.ko.rank ?? "미포함"}위 · 사각지대 지수 ${autopsy.blindspot_score}/100.`;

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

  return (
    <div className="shell">
      <p className="text-sm text-muted" style={{ marginTop: 0 }}>
        <Link href="/">부검실</Link> /{" "}
        <Link href={`/categories/${autopsy.category.key}`}>{autopsy.category.name_ko}</Link> /{" "}
        <strong>{autopsy.tool.name}</strong>
      </p>
      <AutopsyView autopsy={autopsy} />
    </div>
  );
}
