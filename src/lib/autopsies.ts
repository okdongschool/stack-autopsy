import { buildToolAutopsy } from "./autopsy-engine";
import { loadExternalLedger, loadGenRankSnapshot } from "./data";
import type { ToolAutopsy } from "./types";

/** Every tracked tool, assessed from the saved snapshot at build time. */
export function loadAllAutopsies(): ToolAutopsy[] {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  return Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => x !== null);
}
