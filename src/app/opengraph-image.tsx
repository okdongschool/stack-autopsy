import { ImageResponse } from "next/og";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildBlindspotReport, buildToolAutopsy } from "@/lib/autopsy-engine";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StackAutopsy — 3-Minute Pre-Adoption Developer Stack Audit";

export default function OpenGraphImage() {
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
          <span>STACKAUTOPSY</span>
          <span>{`GENRANK ${snapshot.edition_week_ko} · SOURCE: GENRANK.COM`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.15 }}>
            StackAutopsy — Pre-Adoption Audit
          </div>
          <div style={{ fontSize: 28, color: "#44403c", lineHeight: 1.4 }}>
            Cross-check AI tool recommendations against endoflife.date, OSV.dev, GitHub SPDX, and GenRank (ko/en/ja).
          </div>
          <div style={{ display: "flex", gap: 24, fontSize: 22, color: "#9a3412", fontWeight: 600 }}>
            <span>{`Top-5 Flagged: ${report.top5_with_warnings_count}/${report.top5_tool_count}`}</span>
            <span>·</span>
            <span>{`Imminent EOL: ${report.imminent_eol_tools.length}`}</span>
            <span>·</span>
            <span>Safe-Swap Simulator + ADR / PR / .ics</span>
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
          <span>DB · IDE · DevOps · Monitoring (18 Tools + Live Lookup)</span>
          <span>Zero Runtime LLM · Browser-Only Parser</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
