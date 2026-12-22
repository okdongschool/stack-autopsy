import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "도입 전 3분 — 스택 부검 (StackAutopsy)";

export default function OpenGraphImage() {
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
          padding: "64px 72px",
          border: "1px solid #d6d1c7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#57534e" }}>
          <span>STACKAUTOPSY</span>
          <span>SOURCE: GENRANK.COM</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.4 }}>
            도입 전 3분 — 스택 부검
          </div>
          <div style={{ fontSize: 30, color: "#44403c", lineHeight: 1.4 }}>
            AI가 권한 개발 도구를 endoflife.date · OSV.dev · GitHub 원장으로 대조합니다.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#57534e", borderTop: "1px solid #d6d1c7", paddingTop: 24 }}>
          <span>DB · IDE · DevOps · Monitoring (18 Tools)</span>
          <span>ADR.md Export · Zero Runtime LLM</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
