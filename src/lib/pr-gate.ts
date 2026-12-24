/**
 * src/lib/pr-gate.ts
 * Writes a GitHub Actions workflow that stops pull requests from bringing restricted licenses
 * or expiring versions into the repository, and re-checks support dates every Monday.
 */
import { LICENSE_CHANGED_AFTER } from "./swap-catalog";

export const GATE_FILE_NAME = "stack-autopsy-gate.yml";

export interface GateRule {
  tool: string;
  license: string;
  images: string[];
}

const GATE_RULES: Record<string, GateRule> = {
  grafana: {
    tool: "Grafana",
    license: "AGPL-3.0",
    images: ["grafana/grafana", "grafana/grafana-oss", "grafana/grafana-enterprise"],
  },
  terraform: { tool: "Terraform", license: "BSL-1.1", images: ["hashicorp/terraform"] },
  mongodb: { tool: "MongoDB", license: "SSPL-1.0", images: ["mongo", "bitnami/mongodb"] },
  redis: {
    tool: "Redis",
    license: "RSAL/SSPL/AGPL",
    images: ["redis", "redis/redis-stack", "redis/redis-stack-server", "bitnami/redis"],
  },
  sentry: { tool: "Sentry", license: "FSL-1.1", images: ["getsentry/sentry", "ghcr.io/getsentry/sentry"] },
};

/** Image name → endoflife.date product */
const EOL_IMAGES: Record<string, string> = {
  postgres: "postgresql",
  mysql: "mysql",
  mariadb: "mariadb",
  redis: "redis",
  mongo: "mongodb",
  "valkey/valkey": "valkey",
  "grafana/grafana": "grafana",
  "prom/prometheus": "prometheus",
  "hashicorp/terraform": "terraform",
  "ghcr.io/opentofu/opentofu": "opentofu",
  node: "nodejs",
  python: "python",
  golang: "go",
  php: "php",
  ruby: "ruby",
  nginx: "nginx",
  rabbitmq: "rabbitmq",
  elasticsearch: "elasticsearch",
};

/** Rules that apply to tools already found in this stack. */
export function gateRulesForStack(slugs: string[]): GateRule[] {
  return slugs.flatMap((s) => (GATE_RULES[s] ? [GATE_RULES[s]] : []));
}

/*
 * Runs inside the user's CI. It uses Node built-ins only and never puts pull-request text
 * into a shell command or back into the YAML.
 */
const GATE_SCRIPT = String.raw`
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const policy = JSON.parse(process.env.POLICY);
const base = process.env.BASE_REF ? "origin/" + process.env.BASE_REF : null;
const eolApi = process.env.EOL_API || "https://endoflife.date/api";
const npmApi = process.env.NPM_API || "https://registry.npmjs.org";
const restricted = /(^|[^L])GPL-|SSPL|BUSL|RSAL|FSL/;

const git = (...args) => {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64e6 });
  } catch {
    return "";
  }
};
const isCompose = (p) => /(^|\/)(docker-)?compose[^\/]*\.ya?ml$/.test(p);
const isDocker = (p) => /(^|\/)([^\/]+\.)?Dockerfile$/i.test(p);
const isPackage = (p) => /(^|\/)package\.json$/.test(p);
const list = (ref) => git("ls-tree", "-r", "--name-only", "-z", ref).split("\0");
const notAbove = (version, limit) => {
  const v = version.split("."), l = limit.split(".");
  for (let i = 0; i < l.length; i++) {
    const d = (Number(v[i]) || 0) - Number(l[i]);
    if (d) return d < 0;
  }
  return true;
};

function images(ref) {
  const found = [];
  for (const path of list(ref)) {
    if (!isCompose(path) && !isDocker(path)) continue;
    git("show", ref + ":" + path).split("\n").forEach((text, i) => {
      const m = isCompose(path)
        ? text.match(/^\s*(?:-\s*)?image\s*:\s*["']?([^"'\s#]+)/)
        : text.match(/^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/i);
      if (!m) return;
      const full = m[1].replace(/\$\{[^}:]+:?-([^}]*)\}/g, "$1").split("@")[0];
      const colon = full.lastIndexOf(":");
      const tagged = colon > full.lastIndexOf("/");
      const name = (tagged ? full.slice(0, colon) : full).replace(/^docker\.io\//, "").replace(/^library\//, "");
      const version = tagged ? (full.slice(colon + 1).match(/^v?(\d+(\.\d+)*)/) || [])[1] : undefined;
      found.push({ name, version, path, line: i + 1 });
    });
  }
  return found;
}

function packages(ref) {
  const found = new Map();
  for (const path of list(ref)) {
    if (!isPackage(path)) continue;
    try {
      const json = JSON.parse(git("show", ref + ":" + path));
      for (const name of Object.keys(json.dependencies || {})) found.set(name, { name, path, line: 1 });
    } catch {}
  }
  return found;
}

const cycles = new Map();
async function supportEnd(product, version) {
  if (!cycles.has(product)) {
    cycles.set(product, await fetch(eolApi + "/" + product + ".json", { signal: AbortSignal.timeout(9000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
      .catch((e) => {
        console.log("::warning::support date lookup failed for " + product + " (" + e.message + "), skipped");
        return [];
      }));
  }
  const rows = cycles.get(product);
  const hit = rows
    .filter((c) => version === String(c.cycle) || version.startsWith(c.cycle + "."))
    .sort((a, b) => String(b.cycle).length - String(a.cycle).length)[0]
    || rows.find((c) => String(c.cycle).startsWith(version + "."));
  return hit ? hit.eol : false;
}

async function problems(ref) {
  const out = new Map();
  for (const img of images(ref)) {
    const rule = policy.licenses.find((r) => r.images.includes(img.name));
    const oldTerms = rule && rule.allowedUpTo && img.version && notAbove(img.version, rule.allowedUpTo);
    if (rule && !oldTerms) {
      out.set("license " + rule.tool, { ...img, text: rule.tool + " is " + rule.license + " (" + img.name + ")" });
    }
    const product = policy.eolImages[img.name];
    if (!product || !img.version) continue;
    const end = await supportEnd(product, img.version);
    const days = typeof end === "string" ? Math.floor((Date.parse(end) - Date.now()) / 864e5) : end ? -1 : Infinity;
    if (days > policy.eolDays) continue;
    const when = typeof end === "string" ? end + (days < 0 ? " (already over)" : " (D-" + days + ")") : "(already over)";
    const id = img.name + ":" + img.version;
    out.set("eol " + id, { ...img, eol: true, text: id + " support ends " + when });
  }
  return out;
}

const head = await problems("HEAD");
const before = base ? await problems(base) : new Map();

if (base) {
  const known = packages(base);
  const added = [...packages("HEAD").values()].filter((p) => !known.has(p.name)).slice(0, 40);
  for (const pkg of added) {
    try {
      const r = await fetch(npmApi + "/" + pkg.name.replace("/", "%2F") + "/latest", { signal: AbortSignal.timeout(9000) });
      const license = r.ok ? String((await r.json()).license || "") : "";
      if (restricted.test(license)) head.set("npm " + pkg.name, { ...pkg, text: "new dependency " + pkg.name + " is " + license });
    } catch {
      console.log("::warning::license lookup failed for " + pkg.name + ", skipped");
    }
  }
}

let blocked = 0;
const rows = [];
for (const [key, p] of head) {
  // A pull request fails on what it adds. The weekly run fails on support dates that came closer.
  const block = policy.strict || (base ? !before.has(key) : Boolean(p.eol));
  if (block) blocked++;
  console.log((block ? "::error" : "::warning") + " file=" + p.path + ",line=" + p.line + "::" + p.text);
  rows.push("| " + (block ? "blocked" : "existing") + " | " + p.text + " | " + p.path + ":" + p.line + " |");
}
const table = rows.length ? "| result | finding | where |\n|---|---|---|\n" + rows.join("\n") : "Nothing restricted or expiring was found.";
const summary = "## Stack autopsy gate\n\n" + table + "\n\nReport: " + policy.report + "\n";
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
console.log(summary);
process.exitCode = blocked ? 1 : 0;
`.trim();

export interface GateOptions {
  /** Tracked tools found in the stack */
  slugs: string[];
  /** Block versions that lose support within this many days */
  eolDays: number;
  /** Also fail on items that are already in the base branch */
  strict: boolean;
  siteUrl: string;
}

function indent(text: string, width: number): string {
  const pad = " ".repeat(width);
  return text
    .split("\n")
    .map((l) => (l ? pad + l : l))
    .join("\n");
}

export function generateGateWorkflow({ slugs, eolDays, strict, siteUrl }: GateOptions): string {
  const own = gateRulesForStack(slugs);
  // The stack's own tools come first; the rest are listed so a PR cannot add them unnoticed.
  const ordered = [...slugs.filter((s) => GATE_RULES[s]), ...Object.keys(GATE_RULES).filter((s) => !slugs.includes(s))];
  const licenses = ordered.map((slug) => {
    const change = LICENSE_CHANGED_AFTER[slug];
    return change ? { ...GATE_RULES[slug], allowedUpTo: change.cycle } : GATE_RULES[slug];
  });
  const policy = JSON.stringify(
    {
      eolDays,
      strict,
      report: slugs.length > 0 ? `${siteUrl}/?stack=${slugs.join(",")}` : `${siteUrl}/`,
      licenses,
      eolImages: EOL_IMAGES,
    },
    null,
    2
  );
  const watched = own.length > 0 ? own.map((r) => `${r.tool} (${r.license})`).join(", ") : "라이선스 경고 도구 없음";

  return `# 스택 부검 PR 게이트
# 저장 위치: .github/workflows/${GATE_FILE_NAME}
# 이 스택에서 감시: ${watched}
# PR: 새로 추가된 제한 라이선스와 지원 종료 ${eolDays}일 이내 버전을 막습니다. 이미 있던 항목은 ${strict ? "함께 막습니다" : "경고만 남깁니다"}.
# 매주 월요일: 지원 종료일이 ${eolDays}일 안으로 들어온 버전이 있으면 실패로 알려 줍니다.
name: stack-autopsy-gate

on:
  pull_request:
    paths:
      - "**/package.json"
      - "**/docker-compose*.yml"
      - "**/docker-compose*.yaml"
      - "**/compose*.yml"
      - "**/compose*.yaml"
      - "**/Dockerfile"
      - "**/*.Dockerfile"
  schedule:
    - cron: "0 2 * * 1"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  gate:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Check licenses and support dates
        env:
          BASE_REF: \${{ github.base_ref }}
          POLICY: |
${indent(policy, 12)}
        run: |
          cat > "$RUNNER_TEMP/gate.mjs" <<'GATE_EOF'
${indent(GATE_SCRIPT, 10)}
          GATE_EOF
          node "$RUNNER_TEMP/gate.mjs"
`;
}
