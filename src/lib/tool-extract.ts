/**
 * src/lib/tool-extract.ts
 * Pure client-safe tool & config extraction shared by AutopsyWorkbench and autopsy-engine.
 * Supports:
 * 1) Free-form AI recommendation text (Korean/English)
 * 2) package.json dependencies / devDependencies
 * 3) docker-compose.yml / Dockerfile / requirements.txt snippets
 * Guards generic words ("cursor") and strips matched spans before scanning unrecognized candidates.
 */

export interface ExtractableTool {
  slug: string;
  name: string;
  aliases: string[];
}

const STOP_WORDS = new Set([
  "AI", "DB", "API", "SQL", "IDE", "CLI", "SDK", "LTS", "EOL", "CVE", "ADR", "SaaS",
  "CPU", "RAM", "GPU", "HTTP", "HTTPS", "JSON", "YAML", "HTML", "CSS", "REST", "CI", "CD",
  "Git", "GitHub", "Linux", "Windows", "macOS", "AWS", "GCP", "Azure", "OpenAI", "Claude",
  "ChatGPT", "Gemini", "Actions", "Code", "IDEA", "Studio", "Visual",
  "React", "Next", "Node", "TypeScript", "JavaScript", "Python", "Version", "Services",
  "Image", "Ports", "Environment", "Dependencies", "DevDependencies", "Scripts",
]);

/** Maps common npm/PyPI/Docker package identifiers to tracked tool slugs */
const PACKAGE_TO_SLUG: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /(?:^|["'\s/:@])(pg|postgres|postgresql|psycopg2|psycopg2-binary|asyncpg|@prisma\/adapter-pg)(?:$|["'\s:^~>=<,])/i, slug: "postgresql" },
  { pattern: /(?:^|["'\s/:@])(mysql|mysql2|pymysql|mariadb)(?:$|["'\s:^~>=<,])/i, slug: "mysql" },
  { pattern: /(?:^|["'\s/:@])(redis|ioredis|@upstash\/redis|bullmq)(?:$|["'\s:^~>=<,])/i, slug: "redis" },
  { pattern: /(?:^|["'\s/:@])(mongo|mongodb|mongoose|pymongo|motor)(?:$|["'\s:^~>=<,])/i, slug: "mongodb" },
  { pattern: /(?:^|["'\s/:@])(@supabase\/supabase-js|@supabase\/ssr|supabase)(?:$|["'\s:^~>=<,])/i, slug: "supabase" },
  { pattern: /(?:^|["'\s/:@])(sqlite3|better-sqlite3|libsql|@libsql\/client)(?:$|["'\s:^~>=<,])/i, slug: "sqlite" },
  { pattern: /(?:^|["'\s/:@])(grafana\/grafana|@grafana\/)/i, slug: "grafana" },
  { pattern: /(?:^|["'\s/:@])(prom\/prometheus|prom-client|prometheus-client)(?:$|["'\s:^~>=<,])/i, slug: "prometheus" },
  { pattern: /(?:^|["'\s/:@])(dd-trace|datadog|@datadog\/browser-rum)(?:$|["'\s:^~>=<,])/i, slug: "datadog" },
  { pattern: /(?:^|["'\s/:@])(@sentry\/nextjs|@sentry\/node|@sentry\/react|sentry-sdk)(?:$|["'\s:^~>=<,])/i, slug: "sentry" },
  { pattern: /(?:^|["'\s/:@])(hashicorp\/terraform|terraform)(?:$|["'\s:^~>=<,])/i, slug: "terraform" },
  { pattern: /(?:^|["'\s/:@])(kubernetes|@kubernetes\/client-node|kubectl|helm)(?:$|["'\s:^~>=<,])/i, slug: "kubernetes" },
  { pattern: /(?:^|["'\s/:@])(dockerode|dockerfile|docker-compose)(?:$|["'\s:^~>=<,])/i, slug: "docker" },
];

function buildAliasRegex(alias: string): RegExp | null {
  const trimmed = alias.trim();
  if (!trimmed) return null;
  if (/^[a-z0-9.\-+ ]+$/i.test(trimmed)) {
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9_])${escaped}(?:$|[^a-z0-9_])`, "i");
  }
  return null;
}

export function detectInputFormat(rawText: string): "package_json" | "docker_compose" | "free_text" {
  const trimmed = (rawText || "").trim();
  if (trimmed.startsWith("{") && /"(?:dependencies|devDependencies|peerDependencies)"/.test(trimmed)) {
    return "package_json";
  }
  if (/^\s*services\s*:/m.test(trimmed) || /^\s*image\s*:/m.test(trimmed)) {
    return "docker_compose";
  }
  return "free_text";
}

export function extractToolsFromText(
  rawText: string,
  tools: ExtractableTool[]
): {
  matchedSlugs: string[];
  unrecognizedCandidates: string[];
  detectedFormat: "package_json" | "docker_compose" | "free_text";
} {
  const text = (rawText || "").trim();
  const detectedFormat = detectInputFormat(text);
  if (!text) return { matchedSlugs: [], unrecognizedCandidates: [], detectedFormat };

  const validSlugs = new Set(tools.map((t) => t.slug));
  const matchedSet = new Set<string>();
  const matchedNamesLower = new Set<string>();
  const matchedAliasLower = new Set<string>();
  let residual = text;

  const hasIdeContext = /(ide|editor|에디터|코드|vs\s*code|copilot|\bai\b|개발|편집기)/i.test(text);

  // 1) Package / config manifest matching (package.json, docker-compose.yml, requirements.txt)
  for (const rule of PACKAGE_TO_SLUG) {
    if (!validSlugs.has(rule.slug)) continue;
    if (rule.pattern.test(text)) {
      matchedSet.add(rule.slug);
    }
  }

  // 2) Alias & brand name matching
  for (const tool of tools) {
    let hit = matchedSet.has(tool.slug);
    const sortedAliases = [...tool.aliases].sort((a, b) => b.length - a.length);
    for (const alias of sortedAliases) {
      const al = alias.toLowerCase();
      if (al === "cursor") {
        if (/\bcursor\b/i.test(text) && hasIdeContext) {
          hit = true;
          residual = residual.replace(/\bcursor\b/gi, " ");
          matchedAliasLower.add(al);
        }
        continue;
      }
      const re = buildAliasRegex(alias);
      if (re) {
        if (re.test(text)) {
          hit = true;
          const globalEscaped = alias.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          residual = residual.replace(new RegExp(globalEscaped, "gi"), " ");
          matchedAliasLower.add(al);
        }
      } else if (text.toLowerCase().includes(al)) {
        hit = true;
        residual = residual.replace(new RegExp(alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
        matchedAliasLower.add(al);
      }
    }
    if (hit) {
      matchedSet.add(tool.slug);
      matchedNamesLower.add(tool.name.toLowerCase());
      for (const word of tool.name.toLowerCase().split(/\s+/)) {
        matchedNamesLower.add(word);
      }
    }
  }

  // Preserve stable tool catalog order
  const matchedSlugs = tools.filter((t) => matchedSet.has(t.slug)).map((t) => t.slug);

  // 3) Scan residual text for unrecognized proper-noun or package candidates
  const unrecognized: string[] = [];
  if (detectedFormat === "package_json") {
    try {
      const parsed = JSON.parse(text) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allPkgs = [
        ...Object.keys(parsed.dependencies ?? {}),
        ...Object.keys(parsed.devDependencies ?? {}),
      ];
      for (const pkg of allPkgs) {
        const mapped = PACKAGE_TO_SLUG.some((r) => r.pattern.test(pkg));
        if (!mapped && !unrecognized.includes(pkg)) {
          unrecognized.push(pkg);
        }
        if (unrecognized.length >= 6) break;
      }
    } catch {
      // fall back to token scan below
    }
  }

  if (unrecognized.length === 0) {
    const tokenHits = residual.match(/\b[A-Z][a-zA-Z0-9.+#-]{2,20}\b/g) || [];
    for (const tok of tokenHits) {
      const tl = tok.toLowerCase();
      if (STOP_WORDS.has(tok)) continue;
      if (matchedNamesLower.has(tl) || matchedAliasLower.has(tl)) continue;
      if (!unrecognized.includes(tok)) unrecognized.push(tok);
      if (unrecognized.length >= 6) break;
    }
  }

  return { matchedSlugs, unrecognizedCandidates: unrecognized, detectedFormat };
}
