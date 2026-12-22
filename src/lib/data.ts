import fs from "node:fs";
import path from "node:path";
import type {
  ExternalLedgerFile,
  ExternalToolLedger,
  GenRankCategoryEntry,
  GenRankSnapshotFile,
  GenRankToolEntry,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

let cachedGenRank: GenRankSnapshotFile | null = null;
let cachedLedger: ExternalLedgerFile | null = null;

export function loadGenRankSnapshot(forceReload = false): GenRankSnapshotFile {
  if (!cachedGenRank || forceReload) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "genrank-snapshot.json"), "utf-8");
    cachedGenRank = JSON.parse(raw) as GenRankSnapshotFile;
  }
  return cachedGenRank;
}

export function loadExternalLedger(forceReload = false): ExternalLedgerFile {
  if (!cachedLedger || forceReload) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "external-ledger.json"), "utf-8");
    cachedLedger = JSON.parse(raw) as ExternalLedgerFile;
  }
  return cachedLedger;
}

export function getAllTools(): GenRankToolEntry[] {
  return Object.values(loadGenRankSnapshot().tools);
}

export function getAllCategories(): GenRankCategoryEntry[] {
  return Object.values(loadGenRankSnapshot().categories);
}

export function getToolBySlug(slug: string): {
  tool: GenRankToolEntry;
  category: GenRankCategoryEntry;
  ledger: ExternalToolLedger;
} | null {
  const gr = loadGenRankSnapshot();
  const ext = loadExternalLedger();
  const tool = gr.tools[slug];
  if (!tool) return null;
  const category = gr.categories[tool.category_key];
  const ledger = ext.tools[slug];
  if (!category || !ledger) return null;
  return { tool, category, ledger };
}

export function getCategoryByKey(key: string): GenRankCategoryEntry | null {
  return loadGenRankSnapshot().categories[key] ?? null;
}
