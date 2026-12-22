import { NextResponse } from "next/server";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";

export const dynamic = "force-static";

export async function GET() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();

  return NextResponse.json({
    status: "ok",
    genrank: {
      sync_mode: snapshot.sync_mode,
      api_version: snapshot.api_version,
      edition_week_ko: snapshot.edition_week_ko,
      edition_date_ko: snapshot.edition_date_ko,
      stale_header: snapshot.stale_header,
      live_synced: snapshot.sync_mode === "live_api",
    },
    external_ledger: {
      synced_at: ledger.synced_at,
      tool_count: ledger.tool_count,
    },
  });
}
