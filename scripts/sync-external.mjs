/**
 * scripts/sync-external.mjs
 * Fetches 100% REAL, LIVE, unauthenticated open ledger data for tracked developer tools:
 * - endoflife.date public API (LTS / EOL lifecycle)
 * - Google OSV.dev public API (known CVEs/vulnerabilities for linked open-source packages)
 * - GitHub public REST API (repo push freshness, archived status, stars, open issues, latest release)
 * - Official docs robots.txt (GPTBot, ClaudeBot, Google-Extended directives) & /llms.txt availability
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, "../data/external-ledger.json");
const UA = "StackAutopsy/1.0 (GenRank Contest Research; read-only public metadata check)";

const TOOLS = [
  // software-development-databases
  { slug: "postgresql", name: "PostgreSQL", categoryKey: "software-development-databases", eolProduct: "postgresql", githubRepo: "postgres/postgres", osvPkg: null, docsOrigin: "https://www.postgresql.org" },
  { slug: "mysql", name: "MySQL", categoryKey: "software-development-databases", eolProduct: "mysql", githubRepo: "mysql/mysql-server", osvPkg: null, docsOrigin: "https://dev.mysql.com" },
  { slug: "redis", name: "Redis", categoryKey: "software-development-databases", eolProduct: "redis", githubRepo: "redis/redis", osvPkg: { ecosystem: "npm", name: "redis" }, docsOrigin: "https://redis.io" },
  { slug: "mongodb", name: "MongoDB", categoryKey: "software-development-databases", eolProduct: "mongodb", githubRepo: "mongodb/mongo", osvPkg: { ecosystem: "npm", name: "mongodb" }, docsOrigin: "https://www.mongodb.com" },
  { slug: "supabase", name: "Supabase", categoryKey: "software-development-databases", eolProduct: null, githubRepo: "supabase/supabase", osvPkg: { ecosystem: "npm", name: "@supabase/supabase-js" }, docsOrigin: "https://supabase.com" },
  { slug: "sqlite", name: "SQLite", categoryKey: "software-development-databases", eolProduct: "sqlite", githubRepo: "sqlite/sqlite", osvPkg: null, docsOrigin: "https://www.sqlite.org" },
  // software-development-ides
  { slug: "vscode", name: "VS Code", categoryKey: "software-development-ides", eolProduct: null, githubRepo: "microsoft/vscode", osvPkg: null, docsOrigin: "https://code.visualstudio.com" },
  { slug: "cursor", name: "Cursor", categoryKey: "software-development-ides", eolProduct: null, githubRepo: null, osvPkg: null, docsOrigin: "https://docs.cursor.com" },
  { slug: "neovim", name: "Neovim", categoryKey: "software-development-ides", eolProduct: null, githubRepo: "neovim/neovim", osvPkg: null, docsOrigin: "https://neovim.io" },
  { slug: "intellij-idea", name: "IntelliJ IDEA", categoryKey: "software-development-ides", eolProduct: null, githubRepo: "JetBrains/intellij-community", osvPkg: null, docsOrigin: "https://www.jetbrains.com" },
  // software-development-devops
  { slug: "docker", name: "Docker", categoryKey: "software-development-devops", eolProduct: "docker-engine", githubRepo: "moby/moby", osvPkg: { ecosystem: "Go", name: "github.com/docker/docker" }, docsOrigin: "https://docs.docker.com" },
  { slug: "kubernetes", name: "Kubernetes", categoryKey: "software-development-devops", eolProduct: "kubernetes", githubRepo: "kubernetes/kubernetes", osvPkg: { ecosystem: "Go", name: "k8s.io/kubernetes" }, docsOrigin: "https://kubernetes.io" },
  { slug: "terraform", name: "Terraform", categoryKey: "software-development-devops", eolProduct: "terraform", githubRepo: "hashicorp/terraform", osvPkg: { ecosystem: "Go", name: "github.com/hashicorp/terraform" }, docsOrigin: "https://developer.hashicorp.com" },
  { slug: "github-actions", name: "GitHub Actions", categoryKey: "software-development-devops", eolProduct: null, githubRepo: "actions/runner", osvPkg: null, docsOrigin: "https://docs.github.com" },
  // software-development-monitoring
  { slug: "prometheus", name: "Prometheus", categoryKey: "software-development-monitoring", eolProduct: "prometheus", githubRepo: "prometheus/prometheus", osvPkg: { ecosystem: "Go", name: "github.com/prometheus/prometheus" }, docsOrigin: "https://prometheus.io" },
  { slug: "grafana", name: "Grafana", categoryKey: "software-development-monitoring", eolProduct: "grafana", githubRepo: "grafana/grafana", osvPkg: { ecosystem: "Go", name: "github.com/grafana/grafana" }, docsOrigin: "https://grafana.com" },
  { slug: "datadog", name: "Datadog", categoryKey: "software-development-monitoring", eolProduct: null, githubRepo: "DataDog/datadog-agent", osvPkg: { ecosystem: "npm", name: "dd-trace" }, docsOrigin: "https://docs.datadoghq.com" },
  { slug: "sentry", name: "Sentry", categoryKey: "software-development-monitoring", eolProduct: null, githubRepo: "getsentry/sentry", osvPkg: { ecosystem: "npm", name: "@sentry/nextjs" }, docsOrigin: "https://docs.sentry.io" },
];

async function fetchWithTimeout(url, opts = {}, timeoutMs = 8000) {
  const ac = new AbortController();
  const id = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ac.signal,
      headers: { "User-Agent": UA, ...(opts.headers || {}) },
    });
    return res;
  } finally {
    clearTimeout(id);
  }
}

async function getEol(product) {
  if (!product) return { status: "not_tracked", source_url: null };
  const url = `https://endoflife.date/api/${product}.json`;
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return { status: "http_error", http_status: res.status, source_url: url };
    const cycles = await res.json();
    if (!Array.isArray(cycles) || cycles.length === 0) return { status: "empty", source_url: url };
    const now = new Date().toISOString().slice(0, 10);
    const activeCycles = cycles.filter((c) => {
      if (c.eol === false) return true;
      if (typeof c.eol === "string") return c.eol >= now;
      return false;
    });
    const expiredCycles = cycles.filter((c) => {
      if (c.eol === true) return true;
      if (typeof c.eol === "string") return c.eol < now;
      return false;
    });
    const latest = cycles[0];
    const nextExpiry = activeCycles
      .map((c) => (typeof c.eol === "string" ? c.eol : null))
      .filter(Boolean)
      .sort()[0] || null;
    return {
      status: "ok",
      source_url: `https://endoflife.date/${product}`,
      api_url: url,
      latest_cycle: String(latest.cycle ?? ""),
      latest_release: latest.latest || null,
      latest_release_date: latest.latestReleaseDate || null,
      active_cycle_count: activeCycles.length,
      expired_cycle_count: expiredCycles.length,
      total_cycle_count: cycles.length,
      nearest_active_eol_date: nextExpiry,
      has_lts: Boolean(activeCycles.some((c) => c.lts)),
    };
  } catch (e) {
    return { status: "fetch_error", error: String(e).slice(0, 120), source_url: url };
  }
}

async function getOsv(pkg) {
  if (!pkg) return { status: "not_mapped", source_url: null };
  const url = "https://api.osv.dev/v1/query";
  try {
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ package: pkg }),
    });
    if (!res.ok) return { status: "http_error", http_status: res.status, source_url: url };
    const json = await res.json();
    const vulns = Array.isArray(json.vulns) ? json.vulns : [];
    const sorted = [...vulns].sort((a, b) => String(b.modified || "").localeCompare(String(a.modified || "")));
    const cutoff = "2024-01-01";
    const recentCount = vulns.filter((v) => String(v.published || v.modified || "") >= cutoff).length;
    return {
      status: "ok",
      ecosystem: pkg.ecosystem,
      package_name: pkg.name,
      source_url: `https://osv.dev/list?ecosystem=${encodeURIComponent(pkg.ecosystem)}&q=${encodeURIComponent(pkg.name)}`,
      total_advisories: vulns.length,
      advisories_since_2024: recentCount,
      latest_ids: sorted.slice(0, 3).map((v) => ({
        id: v.id,
        published: v.published ? String(v.published).slice(0, 10) : null,
        summary: (v.summary || v.details || "").replace(/\s+/g, " ").trim().slice(0, 120),
      })),
    };
  } catch (e) {
    return { status: "fetch_error", error: String(e).slice(0, 120), source_url: url };
  }
}

async function getGithub(repo) {
  if (!repo) return { status: "not_oss", source_url: null };
  const url = `https://api.github.com/repos/${repo}`;
  try {
    const res = await fetchWithTimeout(url, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) {
      return { status: "http_error", http_status: res.status, source_url: `https://github.com/${repo}` };
    }
    const r = await res.json();
    return {
      status: "ok",
      repo,
      source_url: `https://github.com/${repo}`,
      stars: r.stargazers_count ?? null,
      forks: r.forks_count ?? null,
      open_issues: r.open_issues_count ?? null,
      archived: Boolean(r.archived),
      pushed_at: r.pushed_at ? String(r.pushed_at).slice(0, 10) : null,
      license: r.license?.spdx_id || null,
    };
  } catch (e) {
    return { status: "fetch_error", error: String(e).slice(0, 120), source_url: `https://github.com/${repo}` };
  }
}

function parseRobotsGroups(robotsText) {
  const lines = robotsText.split(/\r?\n/);
  const groups = [];
  let currentAgents = [];
  let currentRules = [];
  let seeingAgents = true;

  for (const raw of lines) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    const mUa = line.match(/^User-agent:\s*(.+)$/i);
    if (mUa) {
      if (!seeingAgents && currentAgents.length > 0) {
        groups.push({ agents: currentAgents, rules: currentRules });
        currentAgents = [];
        currentRules = [];
      }
      seeingAgents = true;
      currentAgents.push(mUa[1].trim().toLowerCase());
      continue;
    }
    const mAllow = line.match(/^Allow:\s*(.*)$/i);
    const mDisallow = line.match(/^Disallow:\s*(.*)$/i);
    if (mAllow || mDisallow) {
      seeingAgents = false;
      currentRules.push({
        type: mAllow ? "allow" : "disallow",
        path: (mAllow ? mAllow[1] : mDisallow[1]).trim(),
      });
    }
  }
  if (currentAgents.length > 0) {
    groups.push({ agents: currentAgents, rules: currentRules });
  }
  return groups;
}

function isPathAllowedByRules(rules, targetPath) {
  let bestLen = -1;
  let bestType = "allow";
  for (const r of rules) {
    if (!r.path) continue;
    const p = r.path.replace(/\*.*$/, "");
    if (targetPath.startsWith(p) && p.length >= bestLen) {
      // RFC 9309: Allow wins ties with Disallow of equal length
      if (p.length > bestLen || r.type === "allow") {
        bestLen = p.length;
        bestType = r.type;
      }
    }
  }
  return bestType === "allow";
}

function parseCrawlerDirective(robotsText, botName) {
  const groups = parseRobotsGroups(robotsText);
  const target = botName.toLowerCase();
  const specific = groups.filter((g) => g.agents.includes(target));
  const fallback = groups.filter((g) => g.agents.includes("*"));
  const active = specific.length > 0 ? specific : fallback;
  if (active.length === 0) return "open";

  const rules = active.flatMap((g) => g.rules);
  const rootAllowed = isPathAllowedByRules(rules, "/");
  const llmsAllowed = isPathAllowedByRules(rules, "/llms.txt");
  if (!rootAllowed && !llmsAllowed) return "closed";
  if (!rootAllowed || !llmsAllowed) return "partial";
  return "open";
}

async function checkDocsReadiness(origin) {
  if (!origin) return { status: "no_origin" };
  const robotsUrl = `${origin}/robots.txt`;
  const llmsUrl = `${origin}/llms.txt`;
  const out = {
    origin,
    robots_url: robotsUrl,
    robots_found: false,
    crawlers: { gptbot: "unknown", claudebot: "unknown", "google-extended": "unknown" },
    sitemap_present: false,
    llms_txt_url: llmsUrl,
    llms_txt_present: false,
    llms_txt_status: null,
    checked_at: new Date().toISOString().slice(0, 10),
  };
  try {
    const r = await fetchWithTimeout(robotsUrl, {}, 6000);
    if (r.ok) {
      const txt = await r.text();
      if (txt.toLowerCase().includes("user-agent") || txt.toLowerCase().includes("sitemap")) {
        out.robots_found = true;
        out.crawlers = {
          gptbot: parseCrawlerDirective(txt, "GPTBot"),
          claudebot: parseCrawlerDirective(txt, "ClaudeBot"),
          "google-extended": parseCrawlerDirective(txt, "Google-Extended"),
        };
        out.sitemap_present = /^sitemap:/im.test(txt);
        // Honor robots.txt strictly before checking /llms.txt path
        const groups = parseRobotsGroups(txt);
        const wildRules = groups.filter((g) => g.agents.includes("*")).flatMap((g) => g.rules);
        if (!isPathAllowedByRules(wildRules, "/llms.txt")) {
          out.llms_txt_status = "blocked_by_robots";
          out.llms_txt_present = false;
          return out;
        }
      }
    }
  } catch {
    // leave unknown
  }
  try {
    const r2 = await fetchWithTimeout(llmsUrl, {}, 6000);
    out.llms_txt_status = r2.status;
    if (r2.ok) {
      const ct = (r2.headers.get("content-type") || "").toLowerCase();
      const head = (await r2.text()).slice(0, 300);
      // Confirm it is plain text/markdown and not an HTML SPA fallback
      out.llms_txt_present = (ct.includes("text/plain") || ct.includes("markdown") || head.trimStart().startsWith("#")) && !head.toLowerCase().includes("<!doctype html");
    }
  } catch {
    // leave false
  }
  return out;
}

const results = {};
for (const tool of TOOLS) {
  process.stdout.write(`Syncing ${tool.slug}... `);
  const [eol, osv, github, docs] = await Promise.all([
    getEol(tool.eolProduct),
    getOsv(tool.osvPkg),
    getGithub(tool.githubRepo),
    checkDocsReadiness(tool.docsOrigin),
  ]);
  results[tool.slug] = {
    slug: tool.slug,
    name: tool.name,
    category_key: tool.categoryKey,
    eol,
    osv,
    github,
    docs,
  };
  console.log(`eol=${eol.status} osv=${osv.status}(${osv.total_advisories ?? "-"}) gh=${github.status}(${github.pushed_at ?? "-"}) llms=${docs.llms_txt_present}`);
}

await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
await fs.writeFile(
  OUT_FILE,
  JSON.stringify(
    {
      synced_at: new Date().toISOString(),
      source_note: "Live unauthenticated public API fetches (endoflife.date, OSV.dev, GitHub REST API, official robots.txt/llms.txt). robots.txt respected.",
      tool_count: Object.keys(results).length,
      tools: results,
    },
    null,
    2
  ),
  "utf-8"
);
console.log(`\nSaved ${OUT_FILE} (${Object.keys(results).length} tools)`);
