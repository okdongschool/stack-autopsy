/**
 * scripts/sync-genrank.mjs
 * Live GenRank API v2.13.1 sync script (server/build time only).
 * Reads GENRANK_API_KEY from process.env or gitignored ../.env.local.
 * Budget-safe: <= 75 requests per full weekly sync (safe under post-2027-01-20 100/day & Sunday limits).
 *
 * Verified against GenRank OpenAPI v2.13.1 schema:
 * - /runs?language=ko|en|ja&weeks=4 -> newest completed run (sorted desc by week_start) + meta.methodology_version
 * - /categories/{key}/rankings?language=ko|en|ja&limit=30 -> rankings[].{id, slug, name, rank, score, previous_rank}
 * - /categories/{key}/questions?language=ko&limit=10 -> up to 3 active questions
 * - /questions/{slug}/results?language=ko -> responses[].{model_id, response_text, entities[]} (no status field on responses)
 * - Origin allowlist (https://www.genrank.com/api/v2/ only) + redirect: "manual" (no Authorization leak)
 * - Strict entity matching: entity_id first, then exact normalized name/alias match (NO substring includes!)
 * - Tool-scoped risk signal counting (only answers mentioning that tool via r.entities or alias match)
 * - Terms §3 compliant: stores derived counts only, sample_excerpt = null
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = path.resolve(__dirname, "../data/genrank-snapshot.json");
const ENV_LOCAL_PATH = path.resolve(__dirname, "../.env.local");
const BASE_URL = "https://www.genrank.com/api/v2";
const ALLOWED_ORIGIN = "https://www.genrank.com";

async function loadApiKey() {
  const fromEnv = (process.env.GENRANK_API_KEY || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = await fs.readFile(ENV_LOCAL_PATH, "utf-8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const m = trimmed.match(/^GENRANK_API_KEY\s*=\s*(.+)$/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    // ignore missing .env.local
  }
  return "";
}

const apiKey = await loadApiKey();
if (!apiKey) {
  console.error("[sync-genrank] GENRANK_API_KEY가 설정되지 않았습니다.");
  console.error("  https://www.genrank.com/api-key 에서 키 발급 후 .env.local 또는 환경 변수로 설정하세요.");
  console.error("  현재 앱은 data/genrank-snapshot.json의 bootstrap_sample 모드로 동작합니다.");
  process.exit(1);
}

const MAX_REQUESTS = 75;
let used = 0;

function resolveSafeUrl(route) {
  const candidate = route.startsWith("http") ? route : `${BASE_URL}${route.startsWith("/") ? "" : "/"}${route}`;
  const parsed = new URL(candidate);
  if (parsed.origin !== ALLOWED_ORIGIN || !parsed.pathname.startsWith("/api/v2/")) {
    throw new Error(`허용되지 않은 API 대상 URL: ${parsed.origin}${parsed.pathname}`);
  }
  return parsed.toString();
}

async function callApi(route, opts = { allowRetryOnce: true, followRedirectOnce: true }) {
  if (used >= MAX_REQUESTS) {
    throw new Error(`안전 호출 예산(${MAX_REQUESTS}건) 도달 — 중단합니다.`);
  }
  const url = resolveSafeUrl(route);
  used += 1;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  const stale = res.headers.get("X-GenRank-Stale");

  if (res.status === 301 && opts.followRedirectOnce) {
    const loc = res.headers.get("Location");
    if (!loc) throw new Error(`301 redirect without Location on ${route}`);
    const nextPath = loc.startsWith("http") ? loc : `${BASE_URL}${loc.replace(/^\/api\/v2/, "")}`;
    return callApi(nextPath, { allowRetryOnce: opts.allowRetryOnce, followRedirectOnce: false });
  }
  if (res.status === 410) {
    return { data: null, stale, gone: true };
  }
  if (res.status === 429) {
    const body = await res.json().catch(() => ({}));
    const wait = Number(res.headers.get("Retry-After") || body.retry_after_seconds || 60);
    if (body.code === "RATE_LIMITED" && opts.allowRetryOnce && wait > 0 && wait <= 65) {
      console.log(`  [429] Retry-After ${wait}s 대기 (1회 재시도)...`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      return callApi(route, { allowRetryOnce: false, followRedirectOnce: opts.followRedirectOnce });
    }
    throw new Error(`429 ${body.code || "QUOTA_EXCEEDED"}: ${body.error || "한도 초과"}`);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`HTTP ${res.status} ${body.code || ""} on ${route}: ${body.error || ""}`);
  }
  const data = await res.json();
  return { data, stale, gone: false };
}

function pickLatestWeekStart(runsPayload) {
  const runs = Array.isArray(runsPayload?.runs) ? runsPayload.runs : [];
  const completed = runs
    .filter((r) => r.status === "completed" && r.week_start)
    .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
  if (completed.length > 0) return completed[0].week_start;
  const anySorted = runs
    .filter((r) => r.week_start)
    .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
  return anySorted[0]?.week_start || runsPayload?.meta?.week_start || null;
}

function toIsoWeekLabel(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  // GenRank uses Sunday-starting week numbering (e.g. 2026-12-20 -> 2026-52)
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jan1 = new Date(Date.UTC(y, 0, 1));
  const dayOfYear = Math.floor((dt - jan1) / 86_400_000) + 1;
  const weekNo = Math.ceil((dayOfYear + jan1.getUTCDay()) / 7);
  return `${y}-${String(weekNo).padStart(2, "0")}`;
}

function normalizeName(s) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function mapRankStrict(rows, tool) {
  const list = rows?.rankings || [];
  if (tool.entity_id) {
    const byId = list.find((r) => r.id && r.id === tool.entity_id);
    if (byId) return { match: byId, matchStatus: "matched_id" };
  }
  const exactTargets = new Set([tool.name, ...(tool.aliases || [])].map(normalizeName).filter(Boolean));
  const byName = list.find((r) => r.name && exactTargets.has(normalizeName(r.name)));
  if (byName) return { match: byName, matchStatus: "matched_exact" };
  return { match: null, matchStatus: "unmatched" };
}

function matchesToolInAnswer(responseObj, tool) {
  const exactTargets = new Set([tool.name, ...(tool.aliases || [])].map(normalizeName).filter(Boolean));
  if (Array.isArray(responseObj.entities)) {
    const entityHit = responseObj.entities.some(
      (e) =>
        (tool.entity_id && e.id === tool.entity_id) ||
        (e.name && exactTargets.has(normalizeName(e.name)))
    );
    if (entityHit) return true;
  }
  const responseText = String(responseObj.response_text || "");
  if (!responseText) return false;
  const lower = responseText.toLowerCase();
  return [tool.name, ...(tool.aliases || [])].some((al) => {
    const a = String(al || "").trim();
    if (!a) return false;
    if (a.toLowerCase() === "cursor") {
      return /\bcursor\b/i.test(responseText) && /(ide|editor|에디터|코드|vs\s*code|copilot|\bai\b|개발)/i.test(responseText);
    }
    if (/^[a-z0-9.\-+ ]+$/i.test(a)) {
      const esc = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?:^|[^a-z0-9_])${esc}(?:$|[^a-z0-9_])`, "i").test(responseText);
    }
    return lower.includes(a.toLowerCase());
  });
}

const RISK_PATTERNS = {
  pricing: {
    label: "가격·과금 한도",
    displayKeywords: ["가격", "요금", "과금", "무료 한도", "pricing", "cost"],
    regexes: [/(가격|요금|비용|유료|무료\s*한도|과금)/, /\b(pricing|cost|billing|tier)\b/i],
  },
  lockin: {
    label: "벤더 락인·이전",
    displayKeywords: ["락인", "종속", "마이그레이션", "데이터 이전", "이관", "lock-in"],
    regexes: [/(락인|종속|마이그레이션|데이터\s*이전|이관|탈출)/, /\b(lock-in|vendor\s+lock|migration)\b/i],
  },
  license: {
    label: "라이선스 제약",
    displayKeywords: ["라이선스", "상업적 이용", "GPL/AGPL", "BSL/SSPL", "MIT/Apache"],
    regexes: [/(라이선스|상업적\s*이용|이중\s*라이선스)/, /\b(GPL|AGPL|BSL|BUSL|SSPL|FSL|MIT|Apache)\b/, /\blicense\b/i],
  },
  eol: {
    label: "지원 종료·유지보수",
    displayKeywords: ["지원 종료", "유지보수", "업데이트", "EOL", "LTS", "deprecated"],
    regexes: [/(지원\s*종료|업데이트|유지보수|레거시)/, /\b(EOL|LTS)\b/, /\bdeprecated\b/i],
  },
  security: {
    label: "보안·취약점",
    displayKeywords: ["보안", "취약점", "CVE", "권한", "암호화", "security"],
    regexes: [/(보안|취약점|권한|암호화|인증)/, /\bCVE\b/, /\bsecurity\b/i],
  },
};

const existing = JSON.parse(await fs.readFile(SNAPSHOT_PATH, "utf-8"));
const catKeys = Object.keys(existing.categories);

console.log(`[sync-genrank] Checking /runs (ko/en/ja)...`);
const [runsKo, runsEn, runsJa] = await Promise.all([
  callApi("/runs?language=ko&weeks=4"),
  callApi("/runs?language=en&weeks=4"),
  callApi("/runs?language=ja&weeks=4"),
]);

const latestKo = pickLatestWeekStart(runsKo.data);
const latestEn = pickLatestWeekStart(runsEn.data);
const latestJa = pickLatestWeekStart(runsJa.data);
if (!latestKo || !latestEn || !latestJa) {
  throw new Error(`필수 /runs 응답이 비어 있어 live_api로 전환할 수 없습니다 (ko=${latestKo}, en=${latestEn}, ja=${latestJa}).`);
}

const staleHeaders = [runsKo.stale, runsEn.stale, runsJa.stale].filter(Boolean);
const updated = structuredClone(existing);
updated.sync_mode = "live_api";
updated.sync_notice = `GenRank API v2.13.1 실측 동기화 완료 (${new Date().toISOString().slice(0, 10)})`;
updated.synced_at = new Date().toISOString();
updated.edition_date_ko = latestKo;
updated.edition_week_ko = toIsoWeekLabel(latestKo);
updated.edition_month_en_ja = latestEn.slice(0, 7);
if (runsKo.data?.meta?.methodology_version) {
  updated.methodology_version = runsKo.data.meta.methodology_version;
}

// Reset derived GenRank fields before writing fresh snapshot
for (const tool of Object.values(updated.tools)) {
  tool.risk_signals = [];
  tool.entity_id = null;
  tool.genrank_entity_url = null;
  tool.ranks.ko = { ...tool.ranks.ko, rank: null, score: null, previous_rank: null, week_start: latestKo };
  tool.ranks.en = { ...tool.ranks.en, rank: null, score: null, previous_rank: null, week_start: latestEn };
  tool.ranks.ja = { ...tool.ranks.ja, rank: null, score: null, previous_rank: null, week_start: latestJa };
}

for (const key of catKeys) {
  console.log(`\n[sync-genrank] Syncing category ${key}... (used=${used}/${MAX_REQUESTS})`);
  const [rkKo, rkEn, rkJa, qKo] = await Promise.all([
    callApi(`/categories/${encodeURIComponent(key)}/rankings?language=ko&limit=30`),
    callApi(`/categories/${encodeURIComponent(key)}/rankings?language=en&limit=30`),
    callApi(`/categories/${encodeURIComponent(key)}/rankings?language=ja&limit=30`),
    callApi(`/categories/${encodeURIComponent(key)}/questions?language=ko&limit=10`),
  ]);
  for (const s of [rkKo.stale, rkEn.stale, rkJa.stale, qKo.stale]) {
    if (s) staleHeaders.push(s);
  }
  if (rkKo.data?.methodology_version) {
    updated.categories[key].methodology_version = rkKo.data.methodology_version;
    updated.methodology_version = rkKo.data.methodology_version;
  }

  console.log("  Top ko:", (rkKo.data?.rankings || []).slice(0, 15).map((r) => `${r.rank}.${r.name}`).join(", "));
  console.log("  Top en:", (rkEn.data?.rankings || []).slice(0, 15).map((r) => `${r.rank}.${r.name}`).join(", "));
  console.log("  Top ja:", (rkJa.data?.rankings || []).slice(0, 15).map((r) => `${r.rank}.${r.name}`).join(", "));

  // Fetch up to 3 active questions for tool-scoped risk mention counting
  const activeQuestions = (qKo.data?.questions || []).filter((q) => q.status === "active").slice(0, 3);
  let combinedResponses = [];
  if (activeQuestions.length > 0) {
    const primaryQ = activeQuestions[0];
    updated.categories[key].question_ko = primaryQ.text;
    updated.categories[key].question_slug_ko = primaryQ.slug;
    updated.categories[key].question_url_ko = `https://www.genrank.com/ko-kr/q/${encodeURIComponent(primaryQ.slug)}`;

    for (const q of activeQuestions) {
      if (used >= MAX_REQUESTS - 2) break;
      const qRes = await callApi(`/questions/${encodeURIComponent(q.slug)}/results?language=ko`);
      if (qRes.stale) staleHeaders.push(qRes.stale);
      const valid = (qRes.data?.responses || []).filter((r) => Boolean(r.response_text));
      combinedResponses.push(...valid);
    }
    updated.categories[key].total_answers_ko = combinedResponses.length;
    console.log(`  Questions fetched: ${activeQuestions.length}, total valid responses: ${combinedResponses.length}`);
  }

  for (const slug of updated.categories[key].tool_slugs) {
    const t = updated.tools[slug];
    const mKo = mapRankStrict(rkKo.data, t);
    const mEn = mapRankStrict(rkEn.data, t);
    const mJa = mapRankStrict(rkJa.data, t);
    t.ranks.ko = {
      ...t.ranks.ko,
      rank: mKo.match?.rank ?? null,
      score: mKo.match?.score ?? null,
      previous_rank: mKo.match?.previous_rank ?? null,
      week_start: rkKo.data?.week_start || latestKo,
    };
    t.ranks.en = {
      ...t.ranks.en,
      rank: mEn.match?.rank ?? null,
      score: mEn.match?.score ?? null,
      previous_rank: mEn.match?.previous_rank ?? null,
      week_start: rkEn.data?.week_start || latestEn,
    };
    t.ranks.ja = {
      ...t.ranks.ja,
      rank: mJa.match?.rank ?? null,
      score: mJa.match?.score ?? null,
      previous_rank: mJa.match?.previous_rank ?? null,
      week_start: rkJa.data?.week_start || latestJa,
    };
    const primaryMatch = mKo.match || mEn.match || mJa.match;
    if (primaryMatch?.id) {
      t.entity_id = primaryMatch.id;
      t.entity_slug = primaryMatch.slug || t.entity_slug;
      t.genrank_entity_url = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(primaryMatch.slug || primaryMatch.id)}`;
    }
    // Tool-scoped denominator: only answers that actually mention this tool!
    const toolAnswers = combinedResponses.filter((r) => matchesToolInAnswer(r, t));
    if (toolAnswers.length > 0) {
      t.risk_signals = Object.entries(RISK_PATTERNS).map(([rk, cfg]) => {
        const hitRes = toolAnswers.filter((r) => cfg.regexes.some((rx) => rx.test(r.response_text)));
        return {
          key: rk,
          label: cfg.label,
          keywords: cfg.displayKeywords,
          mentioned_count: hitRes.length,
          total_answers: toolAnswers.length,
          sample_excerpt: null, // Terms §3: keep derived counts only, never bulk raw response_text
        };
      });
    }
    console.log(
      `  -> ${t.name.padEnd(15)} ko=${String(t.ranks.ko.rank ?? "-").padStart(2)} en=${String(t.ranks.en.rank ?? "-").padStart(2)} ja=${String(t.ranks.ja.rank ?? "-").padStart(2)} answers=${toolAnswers.length}`
    );
  }
}

updated.stale_header = staleHeaders.length > 0 ? staleHeaders[0] : null;
await fs.writeFile(SNAPSHOT_PATH, JSON.stringify(updated, null, 2), "utf-8");
console.log(`\n[sync-genrank] DONE. Used ${used}/${MAX_REQUESTS} API calls. Saved ${SNAPSHOT_PATH}`);
