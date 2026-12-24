/**
 * scripts/sync-cycles.mjs
 * Stores per-version support cycles from endoflife.date so that a pinned tag such as
 * `redis:8.8` is judged by its own end-of-life date, not by the product's nearest one.
 * Also covers the replacement candidates used by src/lib/swap-catalog.ts.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, "../data/eol-cycles.json");
const UA = "StackAutopsy/1.0 (read-only public metadata check)";

const PRODUCTS = [
  "postgresql",
  "mysql",
  "redis",
  "mongodb",
  "sqlite",
  "docker-engine",
  "kubernetes",
  "terraform",
  "prometheus",
  "grafana",
  "valkey",
  "opentofu",
];

let previous = { products: {} };
try {
  previous = JSON.parse(await fs.readFile(OUT_FILE, "utf-8"));
} catch {
  // first run
}

const products = {};
const failed = [];
for (const product of PRODUCTS) {
  try {
    const res = await fetch(`https://endoflife.date/api/${product}.json`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("empty response");
    products[product] = rows.slice(0, 40).map((r) => ({
      cycle: String(r.cycle),
      // string date, or true (already ended, date unknown) / false (no end date announced)
      eol: r.eol ?? false,
      latest: r.latest ? String(r.latest) : null,
      lts: Boolean(r.lts),
    }));
    console.log(`${product}: ${products[product].length} cycles`);
  } catch (err) {
    failed.push(product);
    if (previous.products[product]) products[product] = previous.products[product];
    console.warn(`${product}: fetch failed (${err instanceof Error ? err.message : err}), keeping previous data`);
  }
}

if (failed.length === PRODUCTS.length) {
  console.error("All endoflife.date requests failed. Existing file left untouched.");
  process.exit(1);
}

await fs.writeFile(
  OUT_FILE,
  JSON.stringify({ synced_at: new Date().toISOString(), source: "https://endoflife.date", products }, null, 1) + "\n",
  "utf-8"
);
console.log(`Saved ${OUT_FILE}`);
