import { ImageResponse } from "next/og";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildBlindspotReport, buildToolAutopsy } from "@/lib/autopsy-engine";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "스택 부검: GitHub 저장소를 공식 원장과 대조해 PR 패치와 차단 규칙을 만드는 도구";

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
          backgroundColor: "#F6F3EC",
          color: "#141619",
          padding: "56px 68px",
          border: "1px solid #DDD7CA",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#525860" }}>
          <span>STACKAUTOPSY</span>
          <span>{`GENRANK ${snapshot.edition_week_ko} · SOURCE: GENRANK.COM`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.15 }}>
            Repo & Stack Autopsy
          </div>
          <div style={{ fontSize: 28, color: "#525860", lineHeight: 1.4 }}>
            Paste a GitHub repo. Get a git diff patch, a PR gate workflow, and a receipt.
          </div>
          <div style={{ display: "flex", gap: 24, fontSize: 22, color: "#9A5B13", fontWeight: 600 }}>
            <span>{`Top-5 Flagged: ${report.top5_with_warnings_count}/${report.top5_tool_count}`}</span>
            <span>·</span>
            <span>{`Imminent EOL: ${report.imminent_eol_tools.length}`}</span>
            <span>·</span>
            <span>GenRank ko / en / ja</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: "#525860",
            borderTop: "1px solid #DDD7CA",
            paddingTop: 22,
          }}
        >
          <span>endoflife.date · OSV.dev · GitHub</span>
          <span>Runs in your browser</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
