import { ImageResponse } from "next/og";
import { getAllCategories, loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StackAutopsy Category Ledger Comparison";

export function generateStaticParams() {
  return getAllCategories().map((c) => ({ key: c.key }));
}

export default async function CategoryOpenGraphImage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const cat = snapshot.categories[key];
  const items = (cat?.tool_slugs ?? [])
    .map((s) => buildToolAutopsy(s, snapshot, ledger))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const warnTools = items.filter((i) => i.key_warnings.length > 0).length;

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
          <span>STACKAUTOPSY · CATEGORY AUDIT</span>
          <span>{`GENRANK ${snapshot.edition_week_ko} · SOURCE: GENRANK.COM`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.15 }}>
            {cat?.name_en ?? key}
          </div>
          <div style={{ fontSize: 28, color: "#44403c" }}>
            {`${items.length} Tracked Tools · ${warnTools} With Active Ledger Warnings`}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 22, color: "#141413" }}>
            {items.map((i) => (
              <span
                key={i.tool.slug}
                style={{
                  padding: "6px 14px",
                  backgroundColor: i.key_warnings.length > 0 ? "#f8f1e4" : "#eef5f0",
                  borderRadius: 6,
                }}
              >
                {`${i.tool.name} (${i.key_warnings.length}w)`}
              </span>
            ))}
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
          <span>{key}</span>
          <span>ko / en / ja Rank Divergence · EOL · SPDX · OSV</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
