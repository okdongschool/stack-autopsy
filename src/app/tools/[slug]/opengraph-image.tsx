import { ImageResponse } from "next/og";
import { getAllTools, loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StackAutopsy Tool Audit Card";

export function generateStaticParams() {
  return getAllTools().map((t) => ({ slug: t.slug }));
}

export default async function ToolOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsy = buildToolAutopsy(slug, snapshot, ledger);

  const name = autopsy?.tool.name ?? slug;
  const catEn = autopsy?.category.name_en ?? "Developer Tool";
  const week = autopsy?.edition_week_ko ?? snapshot.edition_week_ko;
  const ko = autopsy?.tool.ranks.ko.rank ?? "-";
  const en = autopsy?.tool.ranks.en.rank ?? "-";
  const ja = autopsy?.tool.ranks.ja.rank ?? "-";
  const score = autopsy?.blindspot_score ?? 0;
  const warnCount = autopsy?.key_warnings.length ?? 0;
  const eolText =
    autopsy?.ledger.eol.nearest_active_eol_date
      ? `EOL ${autopsy.ledger.eol.nearest_active_eol_date}`
      : autopsy?.ledger.eol.status === "ok"
      ? `Cycle ${autopsy.ledger.eol.latest_cycle}`
      : "EOL Not Tracked";
  const spdx = autopsy?.ledger.github.license ?? "Proprietary/Closed";
  const accent = score >= 60 ? "#b42318" : score >= 30 ? "#9a3412" : "#166534";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#f7f5f0",
          color: "#141413",
          padding: "56px 68px",
          border: "1px solid #d6d1c7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#57534e" }}>
          <span>{`STACKAUTOPSY · ${catEn.toUpperCase()}`}</span>
          <span>{`GENRANK ${week} · SOURCE: GENRANK.COM`}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                padding: "14px 24px",
                backgroundColor: "#efebe3",
                borderRadius: 8,
              }}
            >
              <span style={{ fontSize: 18, color: "#57534e" }}>BLINDSPOT SCORE</span>
              <span style={{ fontSize: 42, fontWeight: 700, color: accent }}>{`${score} / 100`}</span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 20, fontSize: 26, color: "#44403c" }}>
            <span>{`GenRank: ko #${ko} · en #${en} · ja #${ja}`}</span>
            <span>|</span>
            <span>{`Warnings: ${warnCount}`}</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: "#57534e",
            borderTop: "1px solid #d6d1c7",
            paddingTop: 22,
          }}
        >
          <span>{`SPDX: ${spdx} · ${eolText}`}</span>
          <span>endoflife.date · OSV.dev · GitHub</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
