import { ImageResponse } from "next/og";
import { loadGenRankSnapshot } from "@/lib/data";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StackAutopsy Stack Watch & STACK-AUDIT Export";

export default function StackOpenGraphImage() {
  const snapshot = loadGenRankSnapshot();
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
          <span>STACKAUTOPSY · MY STACK WATCH</span>
          <span>{`GENRANK ${snapshot.edition_week_ko} · SOURCE: GENRANK.COM`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.15 }}>
            STACK-AUDIT.md &amp; EOL Calendar (.ics)
          </div>
          <div style={{ fontSize: 28, color: "#525860" }}>
            Track saved stack EOL countdowns, license constraints, and GenRank weekly rank shifts.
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
          <span>Local Browser Storage · Zero Server Upload</span>
          <span>ADR · PR Checklist · .ics Export</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
