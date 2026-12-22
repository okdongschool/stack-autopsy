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

  return {
    title: `${autopsy.tool.name} 도입 전 부검 — 라이선스·EOL·OSV`,
    description: `${autopsy.tool.name} (${autopsy.category.name_ko}): ${autopsy.tool.official_license_note}. endoflife.date, OSV.dev, GitHub, GenRank.com 원장 대조 및 ADR 내보내기.`,
    openGraph: {
      title: `${autopsy.tool.name} 도입 전 부검 | 스택 부검`,
      description: `${autopsy.tool.name} 지원 주기·라이선스·보안 권고·언어별 추천 차이 교차 확인 기록`,
      images: ["/opengraph-image"],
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
