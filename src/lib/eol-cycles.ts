/** Per-version support cycles (data/eol-cycles.json) and tag → cycle matching. */

export interface EolCycle {
  cycle: string;
  /** Date string, false = no end date announced, true = already ended */
  eol: string | boolean;
  latest: string | null;
  lts: boolean;
}

export interface EolCyclesFile {
  synced_at: string;
  source: string;
  products: Record<string, EolCycle[]>;
}

export const SLUG_TO_EOL_PRODUCT: Record<string, string> = {
  postgresql: "postgresql",
  mysql: "mysql",
  redis: "redis",
  mongodb: "mongodb",
  sqlite: "sqlite",
  docker: "docker-engine",
  kubernetes: "kubernetes",
  terraform: "terraform",
  prometheus: "prometheus",
  grafana: "grafana",
};

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * `8.8.6-alpine` → cycle 8.8. A major-only tag (`8`) floats, so it resolves to the newest 8.x cycle.
 */
export function matchCycle(cycles: EolCycle[], tag: string | null): EolCycle | null {
  const version = tag?.match(/^v?(\d+(?:\.\d+)*)/)?.[1];
  if (!version) return null;
  const exact = cycles
    .filter((c) => version === c.cycle || version.startsWith(`${c.cycle}.`))
    .sort((a, b) => b.cycle.length - a.cycle.length)[0];
  if (exact) return exact;
  return (
    cycles.filter((c) => c.cycle.startsWith(`${version}.`)).sort((a, b) => compareVersions(b.cycle, a.cycle))[0] ?? null
  );
}

export function daysUntil(date: string, refMs: number): number {
  return Math.floor((Date.parse(date) - refMs) / 86_400_000);
}

/** `D-16` before the date, `42일 지남` after it. */
export function formatDday(days: number): string {
  return days >= 0 ? `D-${days}` : `${-days}일 지남`;
}
