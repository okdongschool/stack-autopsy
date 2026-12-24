import { ImageResponse } from "next/og";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildBlindspotReport, buildToolAutopsy } from "@/lib/autopsy-engine";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StackAutopsy Blindspot Findings";

export default function FindingsOpenGraphImage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsies = Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  const report = buildBlindspotReport(autopsies);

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
          <span>STACKAUTOPSY · BLINDSPOT FINDINGS</span>
          <span>{`GENRANK ${snapshot.edition_week_ko} · SOURCE: GENRANK.COM`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.15 }}>
            AI Recommendation Blindspot Report
          </div>
          <div style={{ fontSize: 28, color: "#44403c" }}>
            {`${report.top5_with_warnings_count}/${report.top5_tool_count} Top-5 Tools Flagged · ${report.imminent_eol_tools.length} Imminent EOL · ${report.divergence_tools.length} Cross-Language Drops`}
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
          <span>{`Observed ${snapshot.edition_date_ko}`}</span>
          <span>endoflife.date · OSV.dev · GitHub SPDX · GenRank.com</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
