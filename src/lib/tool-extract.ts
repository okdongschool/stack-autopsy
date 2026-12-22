/**
 * src/lib/tool-extract.ts
 * Pure client-safe tool name extraction shared by AutopsyWorkbench and autopsy-engine.
 * Prevents duplicate logic, guards generic words ("cursor"), and strips matched spans
 * before scanning for unrecognized proper-noun candidates.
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
]);

function buildAliasRegex(alias: string): RegExp | null {
  const trimmed = alias.trim();
  if (!trimmed) return null;
  if (/^[a-z0-9.\-+ ]+$/i.test(trimmed)) {
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9_])${escaped}(?:$|[^a-z0-9_])`, "i");
  }
  return null;
}

export function extractToolsFromText(
  rawText: string,
  tools: ExtractableTool[]
): { matchedSlugs: string[]; unrecognizedCandidates: string[] } {
  const text = (rawText || "").trim();
  if (!text) return { matchedSlugs: [], unrecognizedCandidates: [] };

  const matched: string[] = [];
  const matchedNamesLower = new Set<string>();
  const matchedAliasLower = new Set<string>();
  let residual = text;

  const hasIdeContext = /(ide|editor|에디터|코드|vs\s*code|copilot|\bai\b|개발|편집기)/i.test(text);

  for (const tool of tools) {
    let hit = false;
    // Match longest aliases first so multi-word names ("GitHub Actions", "VS Code") erase cleanly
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
      matched.push(tool.slug);
      matchedNamesLower.add(tool.name.toLowerCase());
      for (const word of tool.name.toLowerCase().split(/\s+/)) {
        matchedNamesLower.add(word);
      }
    }
  }

  // Scan residual text only (already matched spans removed!)
  const tokenHits = residual.match(/\b[A-Z][a-zA-Z0-9.+#-]{2,20}\b/g) || [];
  const unrecognized: string[] = [];
  for (const tok of tokenHits) {
    const tl = tok.toLowerCase();
    if (STOP_WORDS.has(tok)) continue;
    if (matchedNamesLower.has(tl) || matchedAliasLower.has(tl)) continue;
    if (!unrecognized.includes(tok)) unrecognized.push(tok);
    if (unrecognized.length >= 6) break;
  }

  return { matchedSlugs: matched, unrecognizedCandidates: unrecognized };
}
