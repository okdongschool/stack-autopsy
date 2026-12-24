/**
 * src/lib/version-check.ts
 * Live lookup for the versions a repository actually declares:
 * OSV.dev (known advisories for that version) and endoflife.date (support end of that cycle).
 */
import { LiveFetchError, fetchWithDiagnostics, type FetchDiagnosticsOptions } from "./live-fetch";
import { daysUntil, matchCycle, type EolCycle } from "./eol-cycles";
import type { DeclaredPackage } from "./manifest-parse";

/** Declared package or image → endoflife.date product. Every value exists in endoflife.date/api/all.json. */
const EOL_PRODUCT: Record<string, string> = {
  "npm:next": "nextjs",
  "npm:react": "react",
  "npm:react-native": "react-native",
  "npm:vue": "vue",
  "npm:nuxt": "nuxt",
  "npm:@angular/core": "angular",
  "npm:express": "express",
  "npm:electron": "electron",
  "npm:@nestjs/core": "nestjs",
  "npm:eslint": "eslint",
  "npm:svelte": "svelte",
  "npm:tailwindcss": "tailwind-css",
  "npm:jquery": "jquery",
  "npm:bootstrap": "bootstrap",
  "npm:pnpm": "pnpm",
  "PyPI:django": "django",
  "PyPI:numpy": "numpy",
  "PyPI:wagtail": "wagtail",
  "PyPI:ansible-core": "ansible-core",
  "image:node": "nodejs",
  "image:python": "python",
  "image:golang": "go",
  "image:ruby": "ruby",
  "image:php": "php",
  "image:nginx": "nginx",
  "image:mariadb": "mariadb",
  "image:rabbitmq": "rabbitmq",
  "image:elasticsearch": "elasticsearch",
  "image:kibana": "kibana",
  "image:memcached": "memcached",
  "image:traefik": "traefik",
  "image:haproxy": "haproxy",
  "image:alpine": "alpine-linux",
  "image:ubuntu": "ubuntu",
  "image:debian": "debian",
  "image:tomcat": "tomcat",
  "image:eclipse-temurin": "eclipse-temurin",
  "image:cassandra": "apache-cassandra",
  "image:apache/kafka": "apache-kafka",
  "image:bitnami/kafka": "apache-kafka",
  "image:zookeeper": "zookeeper",
  "image:neo4j": "neo4j",
  "image:influxdb": "influxdb",
  "image:clickhouse/clickhouse-server": "clickhouse",
  "image:opensearchproject/opensearch": "opensearch",
  "image:jenkins/jenkins": "jenkins",
  "image:grafana/loki": "grafana-loki",
  "image:valkey/valkey": "valkey",
  "image:ghcr.io/opentofu/opentofu": "opentofu",
  "image:hashicorp/vault": "hashicorp-vault",
  "image:consul": "consul",
  "image:hashicorp/consul": "consul",
  "image:quay.io/keycloak/keycloak": "keycloak",
  "image:oven/bun": "bun",
  "image:denoland/deno": "deno",
};

export type LookupStatus = "ok" | "none" | "failed";

export interface VersionRow {
  pkg: DeclaredPackage;
  osv: {
    /** none = not applicable (images, unknown version) */
    status: LookupStatus;
    ids: string[];
    more: boolean;
  };
  eol: {
    status: LookupStatus;
    cycle: string | null;
    date: string | null;
    ended: boolean;
    days: number | null;
    sourceUrl: string | null;
  };
}

export interface VersionReport {
  rows: VersionRow[];
  checkedAt: Date;
  /** Services that did not answer, with the reason */
  failures: Array<{ source: string; error: LiveFetchError }>;
  /** Declared packages beyond the query limit */
  skipped: number;
}

const MAX_PACKAGES = 60;
const MAX_EOL_PRODUCTS = 8;

export function eolProductFor(pkg: Pick<DeclaredPackage, "ecosystem" | "name">): string | null {
  const name = pkg.ecosystem === "PyPI" ? pkg.name.toLowerCase() : pkg.name;
  return EOL_PRODUCT[`${pkg.ecosystem}:${name}`] ?? null;
}

interface OsvBatchResponse {
  results?: Array<{ vulns?: Array<{ id: string }>; next_page_token?: string }>;
}

export async function checkDeclaredVersions(
  packages: DeclaredPackage[],
  opts: Pick<FetchDiagnosticsOptions, "signal" | "onSlow" | "slowThresholdMs" | "timeoutMs" | "fetchImpl"> & {
    refMs?: number;
  } = {}
): Promise<VersionReport> {
  const refMs = opts.refMs ?? Date.now();
  // Production dependencies first, so they survive the limit.
  const unique = [...new Map(packages.map((p) => [`${p.ecosystem}:${p.name}:${p.version}`, p])).values()].sort(
    (a, b) => Number(a.dev) - Number(b.dev)
  );
  const selected = unique.slice(0, MAX_PACKAGES);
  const failures: VersionReport["failures"] = [];

  let slowReported = false;
  const fetchOpts = {
    signal: opts.signal,
    slowThresholdMs: opts.slowThresholdMs,
    timeoutMs: opts.timeoutMs,
    fetchImpl: opts.fetchImpl,
    onSlow: () => {
      if (slowReported) return;
      slowReported = true;
      opts.onSlow?.();
    },
  };
  const settle = async <T>(source: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (err) {
      const error =
        err instanceof LiveFetchError ? err : new LiveFetchError("http_error", String(err), { url: source });
      if (error.kind === "aborted") throw error;
      failures.push({ source, error });
      return null;
    }
  };

  const queried = selected.filter((p) => p.ecosystem !== "image" && p.version);
  const products = [...new Set(selected.filter((p) => p.version).map(eolProductFor))]
    .filter((p): p is string => p !== null)
    .slice(0, MAX_EOL_PRODUCTS);

  const [osv, ...cycleLists] = await Promise.all([
    queried.length === 0
      ? Promise.resolve<OsvBatchResponse>({ results: [] })
      : settle("OSV.dev", () =>
          fetchWithDiagnostics<OsvBatchResponse>("https://api.osv.dev/v1/querybatch", {
            ...fetchOpts,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              queries: queried.map((p) => ({ package: { name: p.name, ecosystem: p.ecosystem }, version: p.version })),
            }),
          })
        ),
    ...products.map((product) =>
      settle("endoflife.date", () =>
        fetchWithDiagnostics<EolCycle[]>(`https://endoflife.date/api/${product}.json`, fetchOpts)
      )
    ),
  ]);

  const cyclesByProduct = new Map(
    products.map((p, i) => {
      const rows = cycleLists[i];
      return [p, Array.isArray(rows) ? rows.map((r) => ({ ...r, cycle: String(r.cycle) })) : null] as const;
    })
  );

  const rows = selected.map((pkg): VersionRow => {
    const qi = queried.indexOf(pkg);
    const hit = qi >= 0 ? osv?.results?.[qi] : undefined;
    const product = pkg.version ? eolProductFor(pkg) : null;
    const cycles = product ? cyclesByProduct.get(product) : undefined;
    const cycle = cycles ? matchCycle(cycles, pkg.version) : null;
    const date = typeof cycle?.eol === "string" ? cycle.eol : null;
    const days = date ? daysUntil(date, refMs) : null;
    return {
      pkg,
      osv: {
        status: qi < 0 ? "none" : osv ? "ok" : "failed",
        ids: hit?.vulns?.map((v) => v.id) ?? [],
        more: Boolean(hit?.next_page_token),
      },
      eol: {
        status: !product || cycles === undefined ? "none" : cycles === null ? "failed" : cycle ? "ok" : "none",
        cycle: cycle?.cycle ?? null,
        date,
        ended: cycle?.eol === true || (days !== null && days < 0),
        days,
        sourceUrl: product ? `https://endoflife.date/${product}` : null,
      },
    };
  });

  return {
    rows,
    checkedAt: new Date(),
    failures: failures.filter((f, i) => failures.findIndex((x) => x.source === f.source) === i),
    skipped: unique.length - selected.length,
  };
}

/** Rows that need attention first: advisories, then support already over or ending soon. */
export function isFlagged(row: VersionRow): boolean {
  return row.osv.ids.length > 0 || row.eol.ended || (row.eol.days !== null && row.eol.days <= 120);
}
