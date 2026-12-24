/**
 * src/lib/manifest-parse.ts
 * Reads dependency files line by line and keeps the exact file and line where each tool was found.
 * Pure and client-safe: nothing here touches the network.
 */
import { extractToolsFromText, type ExtractableTool } from "./tool-extract";

export const MANIFEST_PATHS = [
  "package.json",
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yml",
  "compose.yaml",
  "Dockerfile",
  "requirements.txt",
  "go.mod",
  "pyproject.toml",
  "README.md",
] as const;

export interface ManifestFile {
  path: string;
  content: string;
}

export interface Evidence {
  path: string;
  /** 1-based, or null when the evidence is the file or folder itself */
  line: number | null;
  text: string;
}

export interface DetectedTool {
  slug: string;
  evidence: Evidence[];
  /** Server version pinned by an image tag, when one was written down */
  pinned: { tag: string; path: string; line: number } | null;
  /** True when an image is used without a fixed version (`latest` or no tag) */
  unpinnedImage: boolean;
}

export type PackageEcosystem = "npm" | "PyPI" | "Go" | "image";

export interface DeclaredPackage {
  ecosystem: PackageEcosystem;
  name: string;
  /** Lowest version that satisfies the declared range, or null when none is written */
  version: string | null;
  raw: string;
  path: string;
  line: number | null;
  dev: boolean;
  /** Tracked tool this package belongs to, if any */
  slug: string | null;
}

export interface ManifestAnalysis {
  tools: DetectedTool[];
  packages: DeclaredPackage[];
  /** Named in the README but not found in any dependency file */
  readmeMentions: string[];
  /** Proper nouns in free text that are not tracked */
  unrecognized: string[];
  readFiles: string[];
}

export type ManifestKind =
  | "package_json"
  | "compose"
  | "dockerfile"
  | "requirements"
  | "go_mod"
  | "pyproject"
  | "readme"
  | "free_text";

/* ---------- name → tracked tool ---------- */

const NPM_TO_SLUG: Record<string, string> = {
  pg: "postgresql",
  postgres: "postgresql",
  "pg-promise": "postgresql",
  "@prisma/adapter-pg": "postgresql",
  mysql: "mysql",
  mysql2: "mysql",
  redis: "redis",
  ioredis: "redis",
  "@upstash/redis": "redis",
  bullmq: "redis",
  "connect-redis": "redis",
  mongodb: "mongodb",
  mongoose: "mongodb",
  "@supabase/supabase-js": "supabase",
  "@supabase/ssr": "supabase",
  supabase: "supabase",
  sqlite3: "sqlite",
  "better-sqlite3": "sqlite",
  "@libsql/client": "sqlite",
  "prom-client": "prometheus",
  "dd-trace": "datadog",
  "@datadog/browser-rum": "datadog",
  "@datadog/browser-logs": "datadog",
  "@kubernetes/client-node": "kubernetes",
  dockerode: "docker",
  cdktf: "terraform",
};

const PYPI_TO_SLUG: Record<string, string> = {
  psycopg: "postgresql",
  psycopg2: "postgresql",
  "psycopg2-binary": "postgresql",
  asyncpg: "postgresql",
  pymysql: "mysql",
  mysqlclient: "mysql",
  redis: "redis",
  pymongo: "mongodb",
  motor: "mongodb",
  supabase: "supabase",
  "prometheus-client": "prometheus",
  ddtrace: "datadog",
  "sentry-sdk": "sentry",
  kubernetes: "kubernetes",
  docker: "docker",
};

const GO_PREFIX_TO_SLUG: Array<[string, string]> = [
  ["github.com/lib/pq", "postgresql"],
  ["github.com/jackc/pgx", "postgresql"],
  ["github.com/go-sql-driver/mysql", "mysql"],
  ["github.com/redis/go-redis", "redis"],
  ["github.com/go-redis/redis", "redis"],
  ["go.mongodb.org/mongo-driver", "mongodb"],
  ["github.com/mattn/go-sqlite3", "sqlite"],
  ["modernc.org/sqlite", "sqlite"],
  ["github.com/prometheus/", "prometheus"],
  ["github.com/grafana/grafana", "grafana"],
  ["github.com/getsentry/sentry-go", "sentry"],
  ["gopkg.in/DataDog/", "datadog"],
  ["github.com/DataDog/", "datadog"],
  ["k8s.io/", "kubernetes"],
  ["github.com/hashicorp/terraform", "terraform"],
  ["github.com/docker/docker", "docker"],
];

/** Container images whose tag is the tool's own version. */
export const IMAGE_TO_SLUG: Record<string, string> = {
  postgres: "postgresql",
  "bitnami/postgresql": "postgresql",
  "postgis/postgis": "postgresql",
  mysql: "mysql",
  "mysql/mysql-server": "mysql",
  "bitnami/mysql": "mysql",
  redis: "redis",
  "bitnami/redis": "redis",
  mongo: "mongodb",
  "bitnami/mongodb": "mongodb",
  "grafana/grafana": "grafana",
  "grafana/grafana-oss": "grafana",
  "grafana/grafana-enterprise": "grafana",
  "prom/prometheus": "prometheus",
  "bitnami/prometheus": "prometheus",
  "hashicorp/terraform": "terraform",
  docker: "docker",
  "rancher/k3s": "kubernetes",
  "kindest/node": "kubernetes",
};

/** Images that belong to a tool but carry an unrelated version number. */
const UNVERSIONED_IMAGE_PREFIX: Array<[string, string]> = [
  ["redis/redis-stack", "redis"],
  ["supabase/", "supabase"],
  ["datadog/", "datadog"],
  ["gcr.io/datadoghq/", "datadog"],
  ["public.ecr.aws/datadog/", "datadog"],
  ["getsentry/", "sentry"],
  ["ghcr.io/getsentry/", "sentry"],
  ["pgvector/pgvector", "postgresql"],
];

export function slugForPackage(ecosystem: PackageEcosystem, name: string): string | null {
  if (ecosystem === "npm") {
    if (name.startsWith("@sentry/")) return "sentry";
    return NPM_TO_SLUG[name] ?? null;
  }
  if (ecosystem === "PyPI") return PYPI_TO_SLUG[name.toLowerCase().replace(/_/g, "-")] ?? null;
  if (ecosystem === "Go") return GO_PREFIX_TO_SLUG.find(([p]) => name.startsWith(p))?.[1] ?? null;
  return IMAGE_TO_SLUG[name] ?? UNVERSIONED_IMAGE_PREFIX.find(([p]) => name.startsWith(p))?.[1] ?? null;
}

/* ---------- small parsers ---------- */

/** `^15.1.0` → `15.1.0`, `>=4.2,<5` → `4.2`, `latest` / `workspace:*` → null */
export function lowestVersion(range: string): string | null {
  const trimmed = range.trim();
  if (/^(workspace|file|link|git|github|https?|npm):?/i.test(trimmed)) return null;
  const m = trimmed.match(/^[\^~>=<\s]*v?(\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)/);
  if (!m || /^\s*</.test(trimmed)) return null;
  return m[1];
}

export interface ImageRef {
  /** Name without Docker Hub prefixes, e.g. `redis`, `grafana/grafana`, `ghcr.io/x/y` */
  name: string;
  tag: string | null;
}

export function parseImageRef(raw: string): ImageRef | null {
  // `${TAG:-7}` → `7`; `${TAG}` stays unknown
  let ref = raw.trim().replace(/^["']|["']$/g, "").replace(/\$\{[^}:]+:?-([^}]*)\}/g, "$1");
  ref = ref.split("@")[0];
  const slash = ref.lastIndexOf("/");
  const colon = ref.lastIndexOf(":");
  let tag: string | null = null;
  let name = ref;
  if (colon > slash) {
    name = ref.slice(0, colon);
    tag = ref.slice(colon + 1) || null;
  }
  if (!name || name.includes("$")) return null;
  if (tag?.includes("$")) tag = null;
  name = name
    .replace(/^(?:(?:registry-1\.|index\.)?docker\.io|public\.ecr\.aws\/docker)\//, "")
    .replace(/^library\//, "");
  return { name, tag };
}

export function detectManifestKind(path: string | null, content: string): ManifestKind {
  const base = (path ?? "").split("/").pop()?.toLowerCase() ?? "";
  if (base === "package.json") return "package_json";
  if (/^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(base)) return "compose";
  if (base === "dockerfile" || base.endsWith(".dockerfile")) return "dockerfile";
  if (/^requirements.*\.txt$/.test(base)) return "requirements";
  if (base === "go.mod") return "go_mod";
  if (base === "pyproject.toml") return "pyproject";
  if (base.startsWith("readme")) return "readme";

  const text = content.trim();
  if (text.startsWith("{") && /"(?:dependencies|devDependencies|peerDependencies)"/.test(text)) return "package_json";
  if (/^\s*services\s*:/m.test(text) || /^\s*(?:-\s*)?image\s*:\s*\S/m.test(text)) return "compose";
  if (/^FROM\s+\S+/m.test(text) && /^(RUN|COPY|CMD|WORKDIR|ENTRYPOINT|ENV|ADD|EXPOSE)\s/m.test(text)) return "dockerfile";
  if (/^module\s+\S+/m.test(text) && /^go\s+\d/m.test(text)) return "go_mod";
  if (/^\[(project|tool\.poetry[^\]]*|build-system)\]/m.test(text)) return "pyproject";
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  const reqLike = lines.filter((l) => /^[A-Za-z0-9._-]+(\[[^\]]*\])?\s*(==|>=|~=|<=|>|<)\s*\d/.test(l.trim()));
  if (lines.length > 0 && reqLike.length / lines.length >= 0.6) return "requirements";
  return "free_text";
}

/** File name a pasted snippet would normally live under, used in diff headers. */
export function defaultPathForKind(kind: ManifestKind): string {
  const map: Record<ManifestKind, string> = {
    package_json: "package.json",
    compose: "docker-compose.yml",
    dockerfile: "Dockerfile",
    requirements: "requirements.txt",
    go_mod: "go.mod",
    pyproject: "pyproject.toml",
    readme: "README.md",
    free_text: "붙여넣은 글",
  };
  return map[kind];
}

function parsePackageJson(file: ManifestFile): DeclaredPackage[] {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(file.content.replace(/^﻿/, "")) as Record<string, unknown>;
  } catch {
    return [];
  }
  const lines = file.content.split("\n");
  const out: DeclaredPackage[] = [];
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"] as const) {
    const deps = json?.[section];
    if (!deps || typeof deps !== "object") continue;
    const start = lines.findIndex((l) => l.includes(`"${section}"`));
    for (const [name, value] of Object.entries(deps as Record<string, unknown>)) {
      if (typeof value !== "string") continue;
      const idx = start < 0 ? -1 : lines.findIndex((l, i) => i >= start && l.trimStart().startsWith(`"${name}"`));
      out.push({
        ecosystem: "npm",
        name,
        version: lowestVersion(value),
        raw: value,
        path: file.path,
        line: idx >= 0 ? idx + 1 : null,
        dev: section === "devDependencies",
        slug: slugForPackage("npm", name),
      });
    }
  }
  return out;
}

const COMPOSE_IMAGE_RE = /^\s*(?:-\s*)?image\s*:\s*(["']?)([^"'\s#]+)\1/;
const DOCKERFILE_FROM_RE = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i;

function parseImages(file: ManifestFile, kind: "compose" | "dockerfile"): DeclaredPackage[] {
  const out: DeclaredPackage[] = [];
  const stages = new Set<string>(["scratch"]);
  file.content.split("\n").forEach((line, i) => {
    const m = kind === "compose" ? line.match(COMPOSE_IMAGE_RE) : line.match(DOCKERFILE_FROM_RE);
    if (!m) return;
    const raw = kind === "compose" ? m[2] : m[1];
    const isStage = kind === "dockerfile" && stages.has(raw.toLowerCase());
    if (kind === "dockerfile" && m[2]) stages.add(m[2].toLowerCase());
    if (isStage) return;
    const ref = parseImageRef(raw);
    if (!ref) return;
    out.push({
      ecosystem: "image",
      name: ref.name,
      version: ref.tag,
      raw,
      path: file.path,
      line: i + 1,
      dev: false,
      slug: slugForPackage("image", ref.name),
    });
  });
  return out;
}

function pyPackage(file: ManifestFile, spec: string, line: number): DeclaredPackage | null {
  const m = spec.trim().match(/^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(.*)$/);
  if (!m) return null;
  const constraint = m[2].split(";")[0].trim();
  // Anything after the name must be a version constraint, otherwise this is not a requirement.
  if (constraint && !/^\(?[=<>~!^]/.test(constraint)) return null;
  return {
    ecosystem: "PyPI",
    name: m[1],
    version: lowestVersion(constraint.replace(/^[(~!]+/, "")),
    raw: constraint || "버전 없음",
    path: file.path,
    line,
    dev: false,
    slug: slugForPackage("PyPI", m[1]),
  };
}

function parseRequirements(file: ManifestFile): DeclaredPackage[] {
  return file.content.split("\n").flatMap((raw, i) => {
    const line = raw.split(" #")[0].trim();
    if (!line || /^[#-]/.test(line) || line.includes("://")) return [];
    const pkg = pyPackage(file, line, i + 1);
    return pkg ? [pkg] : [];
  });
}

function parsePyproject(file: ManifestFile): DeclaredPackage[] {
  const out: DeclaredPackage[] = [];
  let section = "";
  let inArray = false;
  file.content.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header && !inArray) {
      section = header[1];
      return;
    }
    if (/^tool\.poetry(\.group\.[\w-]+)?\.(dev-)?dependencies$/.test(section)) {
      const kv = line.match(/^["']?([A-Za-z0-9._-]+)["']?\s*=\s*(?:["']([^"']+)["']|\{.*?version\s*=\s*["']([^"']+)["'])/);
      if (kv && kv[1] !== "python") {
        const spec = kv[2] ?? kv[3];
        out.push({
          ecosystem: "PyPI",
          name: kv[1],
          version: lowestVersion(spec),
          raw: spec,
          path: file.path,
          line: i + 1,
          dev: /dev/.test(section),
          slug: slugForPackage("PyPI", kv[1]),
        });
      }
      return;
    }
    if (section === "project" && /^dependencies\s*=\s*\[/.test(line)) inArray = true;
    if (inArray) {
      for (const m of line.replace(/^dependencies\s*=\s*\[/, "").matchAll(/"([^"]+)"|'([^']+)'/g)) {
        const pkg = pyPackage(file, m[1] ?? m[2], i + 1);
        if (pkg) out.push(pkg);
      }
      if (/\]\s*,?\s*(#.*)?$/.test(line)) inArray = false;
    }
  });
  return out;
}

function parseGoMod(file: ManifestFile): DeclaredPackage[] {
  return file.content.split("\n").flatMap((raw, i) => {
    if (/\/\/\s*indirect/.test(raw)) return [];
    const m = raw.trim().match(/^(?:require\s+)?([\w.-]+\.[\w-]+\/\S+)\s+v(\d\S*)/);
    if (!m) return [];
    return [
      {
        ecosystem: "Go" as const,
        name: m[1],
        version: m[2].replace(/\+incompatible$/, ""),
        raw: `v${m[2]}`,
        path: file.path,
        line: i + 1,
        dev: false,
        slug: slugForPackage("Go", m[1]),
      },
    ];
  });
}

export function parseManifest(file: ManifestFile, kind = detectManifestKind(file.path, file.content)): DeclaredPackage[] {
  switch (kind) {
    case "package_json":
      return parsePackageJson(file);
    case "compose":
    case "dockerfile":
      return parseImages(file, kind);
    case "requirements":
      return parseRequirements(file);
    case "pyproject":
      return parsePyproject(file);
    case "go_mod":
      return parseGoMod(file);
    default:
      return [];
  }
}

/* ---------- repository folder markers ---------- */

/** Tools that leave a config folder in the repository root instead of a dependency line. */
const ROOT_MARKERS: Array<{ test: RegExp; slug: string }> = [
  { test: /^\.github\/workflows$/, slug: "github-actions" },
  { test: /^(Dockerfile|(docker-)?compose\.ya?ml|\.dockerignore)$/, slug: "docker" },
  { test: /\.tf$/, slug: "terraform" },
  { test: /^\.vscode$/, slug: "vscode" },
  { test: /^(\.cursor|\.cursorrules)$/, slug: "cursor" },
  { test: /^\.idea$/, slug: "intellij-idea" },
];

/* ---------- main entry ---------- */

function firstLineWith(content: string, needles: string[]): number | null {
  const lines = content.split("\n");
  for (const n of needles) {
    const idx = lines.findIndex((l) => l.toLowerCase().includes(n.toLowerCase()));
    if (idx >= 0) return idx + 1;
  }
  return null;
}

export function analyzeManifests(
  files: ManifestFile[],
  tracked: ExtractableTool[],
  rootEntries: string[] = []
): ManifestAnalysis {
  const known = new Set(tracked.map((t) => t.slug));
  const found = new Map<string, DetectedTool>();
  const packages: DeclaredPackage[] = [];
  const readme = new Set<string>();
  const unrecognized: string[] = [];

  const add = (slug: string, evidence: Evidence) => {
    if (!known.has(slug)) return null;
    let t = found.get(slug);
    if (!t) {
      t = { slug, evidence: [], pinned: null, unpinnedImage: false };
      found.set(slug, t);
    }
    if (!t.evidence.some((e) => e.path === evidence.path && e.line === evidence.line)) t.evidence.push(evidence);
    return t;
  };

  for (const file of files) {
    const kind = detectManifestKind(file.path, file.content);
    if (kind === "readme" || kind === "free_text") {
      const { matchedSlugs, unrecognizedCandidates } = extractToolsFromText(file.content, tracked);
      if (kind === "readme") {
        matchedSlugs.forEach((s) => readme.add(s));
      } else {
        for (const slug of matchedSlugs) {
          const t = tracked.find((x) => x.slug === slug)!;
          add(slug, { path: file.path, line: firstLineWith(file.content, [t.name, ...t.aliases]), text: t.name });
        }
        unrecognized.push(...unrecognizedCandidates);
      }
      continue;
    }
    for (const pkg of parseManifest(file, kind)) {
      packages.push(pkg);
      if (!pkg.slug) continue;
      const tool = add(pkg.slug, {
        path: pkg.path,
        line: pkg.line,
        text: pkg.ecosystem === "image" ? pkg.raw : `${pkg.name} ${pkg.raw}`,
      });
      if (tool && pkg.ecosystem === "image" && IMAGE_TO_SLUG[pkg.name]) {
        if (pkg.version && /\d/.test(pkg.version)) {
          tool.pinned ??= { tag: pkg.version, path: pkg.path, line: pkg.line ?? 1 };
        } else {
          tool.unpinnedImage = true;
        }
      }
    }
  }

  // Valkey is reached through ordinary Redis clients, so a client next to a Valkey server is not Redis.
  const images = packages.filter((p) => p.ecosystem === "image");
  if (images.some((p) => /(^|\/)valkey(-|$)/.test(p.name)) && !images.some((p) => p.slug === "redis")) found.delete("redis");

  for (const entry of rootEntries) {
    for (const marker of ROOT_MARKERS) {
      if (marker.test.test(entry)) add(marker.slug, { path: entry, line: null, text: entry });
    }
  }

  const order = new Map(tracked.map((t, i) => [t.slug, i]));
  return {
    tools: [...found.values()].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)),
    packages,
    readmeMentions: [...readme].filter((s) => !found.has(s)),
    unrecognized: [...new Set(unrecognized)],
    readFiles: files.map((f) => f.path),
  };
}

export function isEmptyAnalysis(a: ManifestAnalysis): boolean {
  return a.tools.length === 0 && a.packages.length === 0;
}
