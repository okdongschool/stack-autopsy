/**
 * src/lib/autopsy-engine.ts
 * Deterministic verdict & blindspot discovery engine grounded strictly in observed data.
 * - Zero over-claiming: "언어별 추천 차이(ko 주간 / en·ja 월간)"
 * - Honest omission labeling: "관련 표현 미검출(질문 원문·표본 수·키워드 기준)"
 * - Clear separation of OSV total historical advisories vs version-specific risk & not_mapped vs fetch_error
 * - Bootstrap quarantine: when sync_mode === "bootstrap_sample", exported ADR strips GenRank ranks
 * - Strict license transparency: resolves GitHub NOASSERTION with verified official LICENSE note
 * - Deterministic blindspot scoring, safe-swap recommendations, PR review checklist, and .ics EOL reminders
 */

import type {
  AutopsyAxis,
  BlindspotContradiction,
  BlindspotReport,
  ExternalLedgerFile,
  ExternalToolLedger,
  GenRankCategoryEntry,
  GenRankSnapshotFile,
  GenRankToolEntry,
  LicenseRiskTier,
  RecommendedSwap,
  ToolAutopsy,
} from "./types";
import { extractToolsFromText as extractToolsFromList } from "./tool-extract";

const CLIENT_SDK_OSV_SLUGS = new Set(["redis", "mongodb", "supabase", "datadog", "sentry"]);
export const SITE_URL = "https://stack-autopsy.linda1476.workers.dev";

function formatRankShort(rank: number | null): string {
  return rank === null ? "미포함" : `${rank}위`;
}

function isFetchFailure(status: string | undefined): boolean {
  return status === "http_error" || status === "fetch_error" || status === "empty";
}

function formatEolShort(ledger: ExternalToolLedger): string {
  if (ledger.eol.status === "ok") return `최신 ${ledger.eol.latest_cycle}`;
  if (ledger.eol.status === "not_tracked") return "해당 없음";
  return `조회 실패(${ledger.eol.status})`;
}

function formatOsvShort(slug: string, ledger: ExternalToolLedger): string {
  if (ledger.osv.status === "ok") {
    const scope = CLIENT_SDK_OSV_SLUGS.has(slug) ? "SDK참고" : "참고";
    return `${ledger.osv.total_advisories}건(${scope})`;
  }
  if (ledger.osv.status === "not_mapped") return "해당 없음";
  return `조회 실패(${ledger.osv.status})`;
}

/** First clause of the verified license note, e.g. `AGPL-3.0`. */
export function shortLicenseNote(note: string): string {
  return note.split(/\s\(|\s—|\s\/\s공식|\s\/\sDocker|\s\/\s호스티드|\s\/\s플랫폼/)[0].trim();
}

export function computeDaysUntil(dateIso: string | null | undefined, refDateMs = Date.now()): number | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}/.test(dateIso)) return null;
  const target = Date.parse(dateIso);
  if (Number.isNaN(target)) return null;
  return Math.floor((target - refDateMs) / 86_400_000);
}

export function classifyLicenseRiskTier(
  tool: GenRankToolEntry,
  ledger: ExternalToolLedger
): LicenseRiskTier {
  const ghLic = ledger.github.license ?? "";
  if (ledger.github.status === "not_oss") return "proprietary";
  if (
    ghLic === "AGPL-3.0" ||
    /SSPL|BSL|BUSL|FSL|AGPL|GPL-2\.0|이중|전환/.test(tool.official_license_note) ||
    /BUSL|BSL|SSPL|FSL|GPL/i.test(ghLic)
  ) {
    return "copyleft_or_source_available";
  }
  return "permissive";
}

export const RISK_COPY_MAP = {
  pricing: "가격·과금",
  lockin: "벤더 락인",
  license: "라이선스",
  eol: "지원 종료(EOL)",
  security: "보안·취약점",
} as const;

export function buildLanguageDiffAxis(tool: GenRankToolEntry, isBootstrap: boolean): AutopsyAxis {
  const ko = tool.ranks.ko.rank;
  const en = tool.ranks.en.rank;
  const ja = tool.ranks.ja.rank;
  const url = tool.ranks.ko.genrank_category_url;

  if (isBootstrap) {
    return {
      id: "language_diff",
      title: "언어별 추천 차이 (ko 주간 / en·ja 월간)",
      status: "unknown",
      status_label: "API 연동 대기",
      headline: "GENRANK_API_KEY 연동 전 예시 상태 (실측 순위 미포함)",
      details: [
        "한국어 지수는 매주, 북미(en)·일본(ja) 지수는 매월 갱신되므로 주기를 구분해 비교합니다.",
        "언어 코드(ko/en/ja)는 국가 자체의 인과적 시차가 아니라 각 언어권 AI 패널의 추천 분포 차이입니다.",
      ],
      source_label: "GenRank.com 카테고리 페이지 (ko/en/ja)",
      source_url: url,
    };
  }

  if (ko === null && en === null && ja === null) {
    return {
      id: "language_diff",
      title: "언어별 추천 차이 (ko 주간 / en·ja 월간)",
      status: "unknown",
      status_label: "상위권 미포함",
      headline: "3개 언어 지수 상위 30위 목록에서 매칭되지 않음",
      details: [
        `한국어(ko, 주간 ${tool.ranks.ko.week_start}): 상위 30위 미포함`,
        `북미(en, 월간 ${tool.ranks.en.week_start}): 상위 30위 미포함`,
        `일본(ja, 월간 ${tool.ranks.ja.week_start}): 상위 30위 미포함`,
      ],
      source_label: "GenRank.com 카테고리 페이지 (ko/en/ja)",
      source_url: url,
    };
  }

  const validRanks = [ko, en, ja].filter((v): v is number => v !== null);
  const spread = validRanks.length >= 2 ? Math.max(...validRanks) - Math.min(...validRanks) : 0;

  let status: AutopsyAxis["status"] = "pass";
  let statusLabel = "분포 유사";
  let headline = `ko ${ko !== null ? `${ko}위` : "미포함"} · en ${en !== null ? `${en}위` : "미포함"} · ja ${ja !== null ? `${ja}위` : "미포함"}`;

  if (ko !== null && (en === null || en - ko >= 6 || (ja !== null && Math.abs(ja - ko) >= 6))) {
    status = "warn";
    statusLabel = "차이 큼";
    headline = `한국어 ${ko}위 대비 북미(en) ${en !== null ? `${en}위` : "상위권 미포함"} · 일본(ja) ${ja !== null ? `${ja}위` : "상위권 미포함"}`;
  } else if (ko === null && validRanks.length > 0) {
    status = "warn";
    statusLabel = "한국어 미포함";
    headline = `북미 ${en !== null ? `${en}위` : "-"} / 일본 ${ja !== null ? `${ja}위` : "-"}, 한국어 상위권 미포함`;
  } else if (spread >= 4) {
    status = "warn";
    statusLabel = "순위 편차";
  } else if (validRanks.length < 3) {
    status = "unknown";
    statusLabel = "일부 미포함";
  }

  return {
    id: "language_diff",
    title: "언어별 추천 차이 (ko 주간 / en·ja 월간)",
    status,
    status_label: statusLabel,
    headline,
    details: [
      `한국어(ko, 주간 ${tool.ranks.ko.week_start}): ${ko !== null ? `${ko}위` : "미포함"}${tool.ranks.ko.previous_rank !== null && ko !== null ? ` (전주 ${tool.ranks.ko.previous_rank}위)` : ""}`,
      `북미(en, 월간 ${tool.ranks.en.week_start}): ${en !== null ? `${en}위` : "미포함"}`,
      `일본(ja, 월간 ${tool.ranks.ja.week_start}): ${ja !== null ? `${ja}위` : "미포함"}`,
      "※ 측정 주기(주간 vs 월간)와 질문 풀이 다르므로 시간적 선후관계로 단정하지 않습니다.",
    ],
    source_label: "GenRank.com (ko/en/ja)",
    source_url: url,
  };
}

export function buildRiskMentionsAxis(
  tool: GenRankToolEntry,
  category: GenRankCategoryEntry,
  isBootstrap: boolean
): AutopsyAxis {
  if (isBootstrap) {
    return {
      id: "risk_mentions",
      title: "AI 답변 내 관련 표현 미검출",
      status: "unknown",
      status_label: "API 연동 대기",
      headline: "실시간 질문 원문(response_text) 수집 전 상태",
      details: [
        `대상 질문: ${category.question_ko}`,
        "연동 후 가격·과금, 벤더 락인, 라이선스, 지원 종료(EOL), 보안 키워드의 미검출 건수를 표본 수·질문 원문과 함께 공개합니다.",
        "※ 키워드 미검출이 곧 AI 답변의 치명적 결함을 뜻하지는 않으며, 질문 의도와 무관할 수 있습니다.",
      ],
      source_label: "GenRank.com 질문 원문",
      source_url: category.question_url_ko,
    };
  }

  if (tool.risk_signals.length === 0) {
    return {
      id: "risk_mentions",
      title: "AI 답변 내 관련 표현 미검출",
      status: "unknown",
      status_label: "한국어 표본 없음",
      headline: `수집된 한국어 질문 답변 ${category.total_answers_ko}편에서 ${tool.name} 언급이 0건입니다.`,
      details: [
        `대표 질문: ${category.question_ko}`,
        "한국어 AI 답변에서 해당 도구가 언급되지 않아 표현 미검출 건수를 산출하지 않았습니다(해외 언어권 순위와 외부 원장 기준으로 확인하세요).",
      ],
      source_label: `GenRank.com (질문 결과 · v${String(category.methodology_version).replace(/^v/i, "")})`,
      source_url: category.question_url_ko,
    };
  }

  const missing = tool.risk_signals.filter((s) => s.mentioned_count === 0);
  const totalAns = tool.risk_signals[0]?.total_answers ?? category.total_answers_ko;
  const status: AutopsyAxis["status"] = missing.length >= 1 ? "warn" : "pass";
  const statusLabel = missing.length >= 1 ? `미검출 ${missing.length}/5` : "고르게 언급";

  return {
    id: "risk_mentions",
    title: "AI 답변 내 관련 표현 미검출",
    status,
    status_label: statusLabel,
    headline:
      missing.length > 0
        ? `답변 ${totalAns}편 중 ${missing.map((m) => m.label).join(", ")} 표현 미검출`
        : `답변 ${totalAns}편에서 5개 점검 항목 키워드가 모두 1회 이상 언급됨`,
    details: tool.risk_signals.map(
      (s) => `${s.label}: ${s.mentioned_count}/${s.total_answers}편 언급 (키워드: ${s.keywords.slice(0, 4).join(", ")})`
    ),
    source_label: `GenRank.com (질문 결과 · ${category.methodology_version})`,
    source_url: category.question_url_ko,
  };
}

export function buildExternalLedgerAxis(
  tool: GenRankToolEntry,
  ledger: ExternalToolLedger
): { axis: AutopsyAxis; warnings: string[]; foldedOk: string[]; eolDaysLeft: number | null } {
  const warnings: string[] = [];
  const foldedOk: string[] = [];
  const details: string[] = [];
  let hasFetchError = false;
  let eolDaysLeft: number | null = null;

  // 1. License transparency
  const ghLic = ledger.github.license;
  const ghFailed = isFetchFailure(ledger.github.status);
  if (ghFailed) hasFetchError = true;

  if (ghLic === "AGPL-3.0") {
    warnings.push(`라이선스 주의: ${tool.name} AGPL-3.0 (수정·SaaS 제공 시 소스 공개 의무 검토 필요)`);
  } else if (ghLic === "NOASSERTION" || /SSPL|BSL|BUSL|FSL|이중|전환/.test(tool.official_license_note)) {
    if (/SSPL|BSL|BUSL|FSL|이중|전환/.test(tool.official_license_note)) {
      warnings.push(`라이선스 확인 필수: ${tool.official_license_note}`);
    } else {
      foldedOk.push(`라이선스 확인됨: ${tool.official_license_note}`);
    }
  } else if (ghLic && /BUSL|BSL|SSPL|FSL|GPL/i.test(ghLic)) {
    warnings.push(`라이선스 조건 검토 필요(SPDX ${ghLic}): ${tool.official_license_note}`);
  } else if (ghLic) {
    foldedOk.push(`저장소 라이선스(GitHub SPDX): ${ghLic}`);
  } else if (ledger.github.status === "not_oss") {
    warnings.push(`상용/비공개 라이선스: 공식 약관 및 과금 조건 직접 확인 필요`);
  } else if (ghFailed) {
    details.push(`GitHub 라이선스 조회 실패(${ledger.github.status}) — 공식 문서 기준으로 확인하세요.`);
  }
  details.push(`제품 라이선스 메모: ${tool.official_license_note} (확인일 ${tool.license_verified_date})`);

  // 2. EOL lifecycle
  if (ledger.eol.status === "ok") {
    details.push(
      `지원 주기(endoflife.date): 최신 ${ledger.eol.latest_cycle} / 활성 주기 ${ledger.eol.active_cycle_count}개 · 종료 주기 ${ledger.eol.expired_cycle_count}개` +
        (ledger.eol.nearest_active_eol_date ? ` · 가장 가까운 활성 EOL ${ledger.eol.nearest_active_eol_date}` : "")
    );
    if ((ledger.eol.active_cycle_count ?? 0) === 0) {
      warnings.push(`지원 종료 주의(EOL): endoflife.date 기준 활성 지원 주기가 0개입니다.`);
    } else if (ledger.eol.nearest_active_eol_date) {
      eolDaysLeft = computeDaysUntil(ledger.eol.nearest_active_eol_date);
      if (eolDaysLeft !== null && eolDaysLeft < 0) {
        warnings.push(`지원 종료 경과(EOL): 주기 종료일 ${ledger.eol.nearest_active_eol_date}이 경과했습니다. 최신 동기화가 필요합니다.`);
      } else if (eolDaysLeft !== null && eolDaysLeft <= 120) {
        warnings.push(`임박한 지원 종료(EOL): 가장 가까운 활성 주기 종료일 ${ledger.eol.nearest_active_eol_date} (D-${eolDaysLeft})`);
      } else {
        foldedOk.push(`활성 지원 주기 ${ledger.eol.active_cycle_count}개 확인됨 (최신 ${ledger.eol.latest_cycle})`);
      }
    }
  } else if (ledger.eol.status === "not_tracked") {
    details.push("지원 주기(endoflife.date): 해당 없음 (연속 배포/상용 도구 또는 미등재)");
  } else {
    hasFetchError = true;
    details.push(`지원 주기(endoflife.date): 조회 실패 (${ledger.eol.status})`);
  }

  // 3. GitHub maintenance freshness
  if (ledger.github.status === "ok") {
    details.push(
      `GitHub(${ledger.github.repo}): 스타 ${ledger.github.stars?.toLocaleString() ?? "-"} · 최근 push ${ledger.github.pushed_at ?? "-"} · 아카이브 ${ledger.github.archived ? "예(중단)" : "아니오"}`
    );
    if (ledger.github.archived) {
      warnings.push(`저장소 아카이브됨: ${ledger.github.repo} 유지보수 중단`);
    } else if (ledger.github.pushed_at) {
      const ageDays = Math.floor((Date.now() - Date.parse(ledger.github.pushed_at)) / 86_400_000);
      if (ageDays > 180) {
        warnings.push(`저장소 활동 저조: 최근 push ${ledger.github.pushed_at} (${ageDays}일 경과)`);
      } else {
        foldedOk.push(`저장소 활성 유지 (${ledger.github.pushed_at} 갱신)`);
      }
    }
  } else if (ledger.github.status === "not_oss") {
    details.push("GitHub 저장소: 해당 없음 (공개 메인 저장소 미운영)");
  } else {
    hasFetchError = true;
    details.push(`GitHub 저장소: 조회 실패 (${ledger.github.status})`);
  }

  // 4. OSV.dev advisories
  if (ledger.osv.status === "ok") {
    const scopeNote = CLIENT_SDK_OSV_SLUGS.has(tool.slug)
      ? "서버 본체가 아닌 클라이언트/SDK 패키지 기준, "
      : "";
    details.push(
      `OSV.dev(${ledger.osv.ecosystem}/${ledger.osv.package_name}): ${scopeNote}누적 권고 ${ledger.osv.total_advisories}건 (2024년 이후 ${ledger.osv.advisories_since_2024}건, 버전 미지정 참고치)`
    );
    if ((ledger.osv.total_advisories ?? 0) > 0) {
      const latestId = ledger.osv.latest_ids?.[0]?.id;
      details.push(`※ 과거 누적 건수는 도입할 정확한 버전에 영향을 주는지 별도 확인 필요${latestId ? ` (최근 권고 ID: ${latestId})` : ""}`);
    }
  } else if (ledger.osv.status === "not_mapped") {
    details.push("OSV.dev: 패키지 매핑 해당 없음 (바이너리·상용 IDE 등 — 조회 0건과 다름)");
  } else {
    hasFetchError = true;
    details.push(`OSV.dev: 조회 실패 (${ledger.osv.status})`);
  }

  const status: AutopsyAxis["status"] = ledger.github.archived
    ? "risk"
    : warnings.length > 0
    ? "warn"
    : hasFetchError
    ? "unknown"
    : "pass";

  return {
    axis: {
      id: "external_ledger",
      title: "외부 공개 원장 (EOL · 라이선스 · GitHub · OSV)",
      status,
      status_label:
        status === "risk"
          ? "중단 위험"
          : status === "warn"
          ? "확인 필요"
          : status === "unknown"
          ? "일부 조회 실패"
          : "이상 없음",
      headline:
        warnings[0] ??
        (hasFetchError
          ? `${tool.name} 일부 외부 원장 조회 실패 — 아래 항목을 직접 확인하세요`
          : `${tool.name} 기본 수명·저장소 활동 정상 (${ledger.docs.checked_at ?? "최신"} 실측)`),
      details,
      source_label: "endoflife.date · OSV.dev · GitHub REST API",
      source_url: ledger.eol.source_url || ledger.github.source_url || ledger.osv.source_url,
    },
    warnings,
    foldedOk,
    eolDaysLeft,
  };
}

export function buildDocsReadinessAxis(ledger: ExternalToolLedger): AutopsyAxis {
  const docs = ledger.docs;
  const llms = Boolean(docs.llms_txt_present);
  const gpt = docs.crawlers?.gptbot ?? "unknown";
  const claude = docs.crawlers?.claudebot ?? "unknown";
  const gExt = docs.crawlers?.["google-extended"] ?? "unknown";
  const anyClosed = gpt === "closed" || claude === "closed" || gExt === "closed";

  return {
    id: "docs_readiness",
    title: "부가 참고: 공식 문서 AI 크롤러 · llms.txt",
    status: "unknown",
    status_label: anyClosed ? "일부 차단 (참고)" : llms ? "llms.txt 제공" : "llms.txt 미확인/없음",
    headline: llms
      ? `공식 문서에 /llms.txt 파일 제공 확인 (HTTP ${docs.llms_txt_status ?? 200})`
      : `공식 루트(/llms.txt) 미제공 또는 미확인 (HTTP ${docs.llms_txt_status ?? "확인 불가"})`,
    details: [
      `robots.txt 발견 여부: ${docs.robots_found ? "있음" : "없음/확인 불가"}`,
      `크롤러 지시어: GPTBot=${gpt} · ClaudeBot=${claude} · Google-Extended=${gExt}`,
      "※ robots.txt 허용 여부나 llms.txt 존재 여부는 AI 추천 순위나 품질의 직접 원인이 아닌 부가 참고 지표입니다.",
    ],
    source_label: `공식 문서 점검 (${docs.checked_at ?? "최신"})`,
    source_url: docs.origin ?? null,
  };
}

export function computeBlindspotScore(params: {
  koRank: number | null;
  enRank: number | null;
  jaRank: number | null;
  warningsCount: number;
  eolDaysLeft: number | null;
  licenseTier: LicenseRiskTier;
  missingRisksCount: number;
  rankSpread: number | null;
  isBootstrap: boolean;
}): number {
  let score = 0;
  // Base ledger risks
  if (params.licenseTier === "copyleft_or_source_available") score += 28;
  else if (params.licenseTier === "proprietary") score += 24;

  if (params.eolDaysLeft !== null) {
    if (params.eolDaysLeft <= 30) score += 26;
    else if (params.eolDaysLeft <= 90) score += 18;
    else if (params.eolDaysLeft <= 120) score += 10;
  }

  // AI omission gap
  score += Math.min(24, params.missingRisksCount * 7);

  // Language rank divergence
  if (!params.isBootstrap && params.rankSpread !== null) {
    if (params.rankSpread >= 15) score += 14;
    else if (params.rankSpread >= 8) score += 10;
    else if (params.rankSpread >= 4) score += 5;
  }

  // High AI recommendation amplifies blindspot impact when warnings exist
  const bestRank = [params.koRank, params.enRank, params.jaRank].filter((v): v is number => v !== null);
  const minRank = bestRank.length > 0 ? Math.min(...bestRank) : null;
  if (!params.isBootstrap && minRank !== null && minRank <= 5 && (params.warningsCount > 0 || params.missingRisksCount >= 2)) {
    score += 12;
  }

  return Math.max(0, Math.min(100, score));
}

export function generateAdrMarkdown(
  tool: GenRankToolEntry,
  category: GenRankCategoryEntry,
  ledger: ExternalToolLedger,
  isBootstrap: boolean,
  warnings: string[]
): string {
  const today = ledger.docs.checked_at || new Date().toISOString().slice(0, 10);
  const reviewDate = ledger.eol.nearest_active_eol_date || "도입 후 90일 시점";
  const formatRank = (r: number | null) => (r !== null ? `${r}위` : "미포함");
  const genrankBlock = isBootstrap
    ? `> [주의] 현재 GENRANK_API_KEY 연동 전(bootstrap_sample) 상태이므로 GenRank AI 추천 순위·답변 표현 수치는 본 ADR에 포함하지 않았습니다.\n> 카테고리 참고 URL: ${category.category_url_ko}`
    : `- 한국어(ko, 주간 ${tool.ranks.ko.week_start}): ${formatRank(tool.ranks.ko.rank)}\n- 북미(en, 월간 ${tool.ranks.en.week_start}): ${formatRank(tool.ranks.en.rank)}\n- 일본(ja, 월간 ${tool.ranks.ja.week_start}): ${formatRank(tool.ranks.ja.rank)}\n- 출처: GenRank.com (${category.category_url_ko})`;

  return `# ADR-0001: ${tool.name} 도입 검토 기록

- 작성일: ${today}
- 상태: 검토 중 (Proposed)
- 카테고리: ${category.name_ko} (\`${category.key}\`)
- 다음 재검토 예정일: ${reviewDate}

## 1. 결정 맥락
AI가 추천한 후보 중 **${tool.name}**의 라이선스, 지원 주기(EOL), 저장소 활동, 보안 권고 현황을 공개 원장 및 공식 문서로 교차 확인함.

## 2. 확인된 외부 원장 사실 (실측일: ${today})
- 라이선스: ${tool.official_license_note} ([공식 링크](${tool.official_license_url}))
- 과금 정책: [공식 과금 페이지 확인](${tool.official_pricing_url})
- 지원 주기(endoflife.date): ${
    ledger.eol.status === "ok"
      ? `최신 ${ledger.eol.latest_cycle}, 활성 ${ledger.eol.active_cycle_count}개 주기${ledger.eol.nearest_active_eol_date ? `, 최근접 EOL ${ledger.eol.nearest_active_eol_date}` : ""}`
      : formatEolShort(ledger)
  }
- GitHub 저장소: ${
    ledger.github.status === "ok"
      ? `${ledger.github.repo} (최근 push ${ledger.github.pushed_at}, 아카이브=${ledger.github.archived ? "예" : "아니오"}, SPDX=${ledger.github.license ?? "없음"})`
      : ledger.github.status === "not_oss"
      ? "해당 없음 (공개 메인 저장소 미운영)"
      : `조회 실패 (${ledger.github.status})`
  }
- OSV.dev 보안 권고: ${formatOsvShort(tool.slug, ledger)} (${ledger.osv.status === "ok" ? `${ledger.osv.package_name}, 버전 미지정 참고치` : "상세 확인 필요"})
- AI 문서 참고(/llms.txt): ${ledger.docs.llms_txt_present ? "제공" : "미제공/미확인"}

## 3. GenRank.com 데이터
${genrankBlock}

## 4. 도입 전 확인이 필요한 경고 사항
${warnings.length > 0 ? warnings.map((w) => `- [ ] ${w}`).join("\n") : "- [ ] 특이 경고 없음 (실제 사용 버전 기준 CVE·과금 한도 최종 점검)"}

## 5. 출처
- 공식 과금: ${tool.official_pricing_url}
- 공식 라이선스: ${tool.official_license_url}
${ledger.eol.source_url ? `- endoflife.date: ${ledger.eol.source_url}\n` : ""}${ledger.osv.source_url ? `- OSV.dev: ${ledger.osv.source_url}\n` : ""}${ledger.github.source_url ? `- GitHub: ${ledger.github.source_url}\n` : ""}- GenRank.com: ${category.category_url_ko}
`;
}

export function generatePrCommentMarkdown(
  tool: GenRankToolEntry,
  category: GenRankCategoryEntry,
  ledger: ExternalToolLedger,
  warnings: string[],
  missingRisks: Array<{ key: string; label: string }>,
  editionWeek: string
): string {
  const rankLine = `ko ${formatRankShort(tool.ranks.ko.rank)} / en ${formatRankShort(tool.ranks.en.rank)} / ja ${formatRankShort(tool.ranks.ja.rank)}`;
  const checks = [
    ...warnings.map((w) => `- [ ] ${w}`),
    ...(missingRisks.length > 0
      ? [`- [ ] AI 답변 미검출 항목 직접 확인: ${missingRisks.map((m) => m.label).join(", ")}`]
      : []),
    `- [ ] 도입 버전 기준 공식 과금 한도 확인 (${tool.official_pricing_url})`,
  ];
  return `### [스택 부검 PR 체크리스트] ${tool.name} (${category.name_ko})

| 항목 | 실측 결과 |
|---|---|
| GenRank (${editionWeek}) | ${rankLine} ([카테고리](${category.category_url_ko})) |
| 라이선스 | ${tool.official_license_note} ([원문](${tool.official_license_url})) |
| 지원 주기(EOL) | ${ledger.eol.status === "ok" ? `최신 ${ledger.eol.latest_cycle} / 최근접 EOL ${ledger.eol.nearest_active_eol_date ?? "-"}` : formatEolShort(ledger)} |
| OSV 누적(참고) | ${formatOsvShort(tool.slug, ledger)} |

#### 머지 전 확인 항목
${checks.join("\n")}

> 부검 상세: ${SITE_URL}/tools/${tool.slug} · 출처: GenRank.com`;
}

export function generateCounterPrompt(
  tool: GenRankToolEntry,
  ledger: ExternalToolLedger,
  warnings: string[]
): string {
  const focus = warnings.length > 0
    ? warnings.slice(0, 3).join("; ")
    : "과금 상한, 데이터 내보내기(벤더 락인), 상용 라이선스 제약, 사용 예정 버전의 보안 권고";
  return `실제 프로덕션 프로젝트에 ${tool.name} 도입을 결정하기 전에 아래 5가지 질문에 **공식 문서 URL과 확인된 버전 기준**으로만 답해 줘. 모르는 내용은 추측하지 말고 '확인 불가'라고 적어 줘.

1. 현재 확인된 쟁점 검증: ${focus}
2. 무료·최소 요금제에서 운영 비용이 급증하는 조건(트래픽·시트·데이터 저장량·과금 단위)은 무엇인가?
3. 1년 뒤 다른 도구로 이전할 때 데이터를 표준 포맷으로 내보낼 수 있는가?
4. 최근 12개월 내 사용 예정 버전에 영향을 주는 보안 취약점이나 중대한 라이선스 변경이 있었는가?
5. 이 도구를 선택하지 말아야 하는 구체적인 팀 조건은 무엇인가?
(참고: StackAutopsy 외부 원장 실측일 ${ledger.docs.checked_at ?? "최신"} / 출처: GenRank.com)`;
}

function findRecommendedSwap(
  tool: GenRankToolEntry,
  currentWarningsCount: number,
  category: GenRankCategoryEntry,
  snapshot: GenRankSnapshotFile,
  ledgerFile: ExternalLedgerFile,
  isBootstrap: boolean
): RecommendedSwap | null {
  if (currentWarningsCount === 0) return null;

  const candidates = category.tool_slugs
    .filter((s) => s !== tool.slug)
    .map((s) => {
      const t = snapshot.tools[s];
      const l = ledgerFile.tools[s];
      if (!t || !l) return null;
      const { warnings } = buildExternalLedgerAxis(t, l);
      const tier = classifyLicenseRiskTier(t, l);
      return { tool: t, ledger: l, warningsCount: warnings.length, tier };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .filter((x) => x.warningsCount < currentWarningsCount)
    .sort((a, b) => {
      if (a.warningsCount !== b.warningsCount) return a.warningsCount - b.warningsCount;
      if (a.tier === "permissive" && b.tier !== "permissive") return -1;
      if (b.tier === "permissive" && a.tier !== "permissive") return 1;
      return (a.tool.ranks.ko.rank ?? 99) - (b.tool.ranks.ko.rank ?? 99);
    });

  const best = candidates[0];
  if (!best) return null;

  const lic = best.ledger.github.license && best.ledger.github.license !== "NOASSERTION"
    ? best.ledger.github.license
    : best.tool.official_license_note.split("(")[0].trim();

  return {
    slug: best.tool.slug,
    name: best.tool.name,
    ko_rank: isBootstrap ? null : best.tool.ranks.ko.rank,
    license_label: lic,
    warnings_count: best.warningsCount,
    warnings_saved: currentWarningsCount - best.warningsCount,
    reason: `같은 카테고리 내 경고 ${currentWarningsCount}건 → ${best.warningsCount}건 감소 (${lic})`,
  };
}

export function buildToolAutopsy(
  slug: string,
  snapshot: GenRankSnapshotFile,
  ledgerFile: ExternalLedgerFile
): ToolAutopsy | null {
  const tool = snapshot.tools[slug];
  if (!tool) return null;
  const category = snapshot.categories[tool.category_key];
  const ledger = ledgerFile.tools[slug];
  if (!category || !ledger) return null;

  const isBootstrap = snapshot.sync_mode === "bootstrap_sample";
  const langAxis = buildLanguageDiffAxis(tool, isBootstrap);
  const riskAxis = buildRiskMentionsAxis(tool, category, isBootstrap);
  const { axis: extAxis, warnings, foldedOk, eolDaysLeft } = buildExternalLedgerAxis(tool, ledger);
  const docsAxis = buildDocsReadinessAxis(ledger);

  const licenseTier = classifyLicenseRiskTier(tool, ledger);
  const missingRisks = isBootstrap
    ? []
    : tool.risk_signals
        .filter((s) => s.mentioned_count === 0)
        .map((s) => ({ key: s.key, label: s.label }));

  const validRanks = [tool.ranks.ko.rank, tool.ranks.en.rank, tool.ranks.ja.rank].filter(
    (v): v is number => v !== null
  );
  const rankSpread = !isBootstrap && validRanks.length >= 2
    ? Math.max(...validRanks) - Math.min(...validRanks)
    : null;

  const blindspotScore = computeBlindspotScore({
    koRank: tool.ranks.ko.rank,
    enRank: tool.ranks.en.rank,
    jaRank: tool.ranks.ja.rank,
    warningsCount: warnings.length,
    eolDaysLeft,
    licenseTier,
    missingRisksCount: missingRisks.length,
    rankSpread,
    isBootstrap,
  });

  const recommendedSwap = findRecommendedSwap(
    tool,
    warnings.length,
    category,
    snapshot,
    ledgerFile,
    isBootstrap
  );

  const safeAlternatives = tool.co_mentions
    .map((altSlug) => {
      const altTool = snapshot.tools[altSlug];
      const altLedger = ledgerFile.tools[altSlug];
      if (!altTool || !altLedger) return null;
      const reasonParts: string[] = [];
      if (altLedger.github.license && altLedger.github.license !== "AGPL-3.0" && altLedger.github.license !== "NOASSERTION") {
        reasonParts.push(`저장소 SPDX ${altLedger.github.license}`);
      } else {
        reasonParts.push(altTool.official_license_note.split("(")[0].trim().slice(0, 26));
      }
      if (altLedger.eol.status === "ok") {
        reasonParts.push(`EOL 최신 ${altLedger.eol.latest_cycle}`);
      }
      return {
        slug: altSlug,
        name: altTool.name,
        ko_rank: isBootstrap ? null : altTool.ranks.ko.rank,
        license_label: shortLicenseNote(altTool.official_license_note),
        llms_txt: Boolean(altLedger.docs.llms_txt_present),
        reason: reasonParts.join(" · "),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    tool,
    category,
    ledger,
    is_bootstrap: isBootstrap,
    edition_week_ko: snapshot.edition_week_ko,
    edition_date_ko: snapshot.edition_date_ko,
    axes: [extAxis, langAxis, riskAxis, docsAxis],
    key_warnings: warnings,
    folded_ok_items: foldedOk,
    safe_alternatives: safeAlternatives,
    adr_markdown: generateAdrMarkdown(tool, category, ledger, isBootstrap, warnings),
    pr_comment_markdown: generatePrCommentMarkdown(
      tool,
      category,
      ledger,
      warnings,
      missingRisks,
      snapshot.edition_week_ko
    ),
    counter_prompt: generateCounterPrompt(tool, ledger, warnings),
    blindspot_score: blindspotScore,
    eol_days_left: eolDaysLeft,
    license_risk_tier: licenseTier,
    missing_risk_keys: missingRisks,
    rank_spread: rankSpread,
    recommended_swap: recommendedSwap,
  };
}

/**
 * Derive cross-tool discoveries grounded strictly in the live GenRank + external ledger snapshot.
 */
export function buildBlindspotReport(autopsies: ToolAutopsy[]): BlindspotReport {
  const editionWeek = autopsies[0]?.edition_week_ko ?? "-";
  const editionDate = autopsies[0]?.edition_date_ko ?? "-";

  const top5 = autopsies.filter((a) => {
    const r = [a.tool.ranks.ko.rank, a.tool.ranks.en.rank, a.tool.ranks.ja.rank].filter(
      (v): v is number => v !== null
    );
    return r.some((v) => v <= 5);
  });
  const top5WithWarnings = top5.filter((a) => a.key_warnings.length > 0);

  const imminentEol = autopsies
    .filter((a) => a.eol_days_left !== null && a.eol_days_left <= 120 && a.ledger.eol.nearest_active_eol_date)
    .sort((a, b) => (a.eol_days_left ?? 999) - (b.eol_days_left ?? 999))
    .map((a) => ({
      slug: a.tool.slug,
      name: a.tool.name,
      eol_date: a.ledger.eol.nearest_active_eol_date!,
      days_left: a.eol_days_left!,
      ko_rank: a.tool.ranks.ko.rank,
      en_rank: a.tool.ranks.en.rank,
      category_url_ko: a.category.category_url_ko,
      eol_source_url: a.ledger.eol.source_url,
    }));

  const licenseTraps = autopsies
    .filter((a) => a.license_risk_tier !== "permissive")
    .sort((a, b) => (a.tool.ranks.ko.rank ?? 99) - (b.tool.ranks.ko.rank ?? 99))
    .map((a) => ({
      slug: a.tool.slug,
      name: a.tool.name,
      ko_rank: a.tool.ranks.ko.rank,
      en_rank: a.tool.ranks.en.rank,
      spdx_raw: a.ledger.github.license ?? null,
      official_license_note: a.tool.official_license_note,
      category_url_ko: a.category.category_url_ko,
      genrank_entity_url: a.tool.genrank_entity_url,
    }));

  const divergence = autopsies
    .filter((a) => a.rank_spread !== null && a.rank_spread >= 6)
    .sort((a, b) => (b.rank_spread ?? 0) - (a.rank_spread ?? 0))
    .map((a) => ({
      slug: a.tool.slug,
      name: a.tool.name,
      ko_rank: a.tool.ranks.ko.rank,
      en_rank: a.tool.ranks.en.rank,
      ja_rank: a.tool.ranks.ja.rank,
      spread: a.rank_spread!,
      category_url_ko: a.category.category_url_ko,
      category_url_en: a.category.category_url_en,
      category_url_ja: a.category.category_url_ja,
      genrank_entity_url: a.tool.genrank_entity_url,
    }));

  const topContradictions: BlindspotContradiction[] = [...autopsies]
    .sort((a, b) => b.blindspot_score - a.blindspot_score)
    .slice(0, 6)
    .map((a) => {
      const facts: string[] = [];
      if (a.eol_days_left !== null && a.eol_days_left <= 120) {
        facts.push(`${a.ledger.eol.nearest_active_eol_date} 지원 종료 (D-${a.eol_days_left})`);
      }
      if (a.license_risk_tier === "copyleft_or_source_available") {
        facts.push(a.tool.official_license_note.split("(")[0].trim());
      } else if (a.license_risk_tier === "proprietary") {
        facts.push("비공개 상용 제품");
      }
      if (a.missing_risk_keys.length > 0) {
        facts.push(`AI 답변이 위험 5가지 중 ${a.missing_risk_keys.length}가지를 말하지 않음`);
      }
      if (a.rank_spread !== null && a.rank_spread >= 8) {
        facts.push(`언어권 순위 차이 ${a.rank_spread}계단`);
      }
      return {
        slug: a.tool.slug,
        name: a.tool.name,
        category_name_ko: a.category.name_ko,
        category_url_ko: a.category.category_url_ko,
        genrank_entity_url: a.tool.genrank_entity_url,
        question_url_ko: a.category.question_url_ko,
        ko_rank: a.tool.ranks.ko.rank,
        en_rank: a.tool.ranks.en.rank,
        ja_rank: a.tool.ranks.ja.rank,
        blindspot_score: a.blindspot_score,
        eol_days_left: a.eol_days_left,
        eol_date: a.ledger.eol.nearest_active_eol_date ?? null,
        osv_total: a.ledger.osv.status === "ok" ? (a.ledger.osv.total_advisories ?? 0) : null,
        license_note: a.tool.official_license_note,
        warnings: a.key_warnings,
        missing_risk_labels: a.missing_risk_keys.map((m) => m.label),
        summary_fact: facts.join(", ") || "원장 경고 없음",
      };
    });

  const zeroMentionLockin = autopsies.filter((a) =>
    a.missing_risk_keys.some((m) => m.key === "lockin")
  ).length;
  const zeroMentionPricing = autopsies.filter((a) =>
    a.missing_risk_keys.some((m) => m.key === "pricing")
  ).length;

  return {
    edition_week_ko: editionWeek,
    edition_date_ko: editionDate,
    total_tools: autopsies.length,
    top5_tool_count: top5.length,
    top5_with_warnings_count: top5WithWarnings.length,
    imminent_eol_tools: imminentEol,
    license_trap_tools: licenseTraps,
    divergence_tools: divergence,
    top_contradictions: topContradictions,
    zero_mention_lockin_count: zeroMentionLockin,
    zero_mention_pricing_count: zeroMentionPricing,
  };
}

/**
 * Generate an RFC 5545 .ics calendar reminder for EOL / quarterly stack re-audit.
 * Gives teams a concrete reason to return to StackAutopsy before EOL deadlines.
 */
export function generateIcsCalendar(autopsies: ToolAutopsy[]): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const events: string[] = [];

  for (const a of autopsies) {
    let targetDate = a.ledger.eol.nearest_active_eol_date;
    let summary = `[스택 부검] ${a.tool.name} 지원 종료(EOL) 전 재점검`;
    let desc = `${a.tool.name} 활성 지원 주기 종료일(${targetDate}) 전 업그레이드·대안 검토\\n상세 부검: ${SITE_URL}/tools/${a.tool.slug}\\n출처: GenRank.com / endoflife.date`;

    if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      // Schedule reminder 14 days before EOL (or tomorrow if already < 14 days)
      const eolMs = Date.parse(targetDate);
      const reminderMs = Math.max(Date.now() + 86_400_000, eolMs - 14 * 86_400_000);
      targetDate = new Date(reminderMs).toISOString().slice(0, 10);
    } else {
      // 90-day quarterly review
      const reviewMs = Date.now() + 90 * 86_400_000;
      targetDate = new Date(reviewMs).toISOString().slice(0, 10);
      summary = `[스택 부검] ${a.tool.name} 분기 원장·라이선스 재검토`;
      desc = `${a.tool.name} 라이선스·과금·GenRank 순위 분기 재검토\\n상세 부검: ${SITE_URL}/tools/${a.tool.slug}\\n출처: GenRank.com`;
    }

    const dt = targetDate.replace(/-/g, "");
    events.push(
      [
        "BEGIN:VEVENT",
        `UID:stack-autopsy-${a.tool.slug}-${dt}@stack-autopsy`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${dt}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        `URL:${SITE_URL}/tools/${a.tool.slug}`,
        "END:VEVENT",
      ].join("\r\n")
    );
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StackAutopsy//Pre-Adoption Stack Audit//KO",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/**
 * Extract known tools and unrecognized candidate proper nouns from pasted AI answer text.
 * Delegates to the shared client-safe helper in ./tool-extract.
 */
export function extractToolsFromText(
  rawText: string,
  toolsMap: Record<string, GenRankToolEntry>
): {
  matchedSlugs: string[];
  unrecognizedCandidates: string[];
  detectedFormat: "package_json" | "docker_compose" | "free_text";
} {
  return extractToolsFromList(rawText, Object.values(toolsMap));
}

export function generateStackAuditMarkdown(autopsies: ToolAutopsy[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const rows = autopsies.map((a) => {
    const lic = a.ledger.github.license ?? (isFetchFailure(a.ledger.github.status) ? "조회 실패" : "비공개/상용");
    const eol = formatEolShort(a.ledger);
    const osv = formatOsvShort(a.tool.slug, a.ledger);
    const warnCnt = a.key_warnings.length;
    return `| ${a.tool.name} | ${a.category.name_ko} | ${lic} | ${eol} | ${osv} | ${warnCnt}건 |`;
  });

  const anyBootstrap = autopsies.some((a) => a.is_bootstrap);
  return `# 프로젝트 기술 스택 도입 전 점검표 (STACK-AUDIT)

- 생성일: ${today}
- 포함 도구: ${autopsies.length}개
- 데이터 상태: ${anyBootstrap ? "외부 원장 실시간 실측 / GenRank 지수는 API 키 연동 전 예시 상태(순위 미포함)" : "외부 원장 + GenRank API v2 실측"}

| 도구 | 카테고리 | GitHub SPDX | 지원 주기 | OSV 누적 | 경고 |
|---|---|---|---|---|---:|
${rows.join("\n")}

## 도구별 핵심 확인 사항
${autopsies
  .map(
    (a) =>
      `### ${a.tool.name}\n- 라이선스: ${a.tool.official_license_note}\n- 경고: ${
        a.key_warnings.length > 0 ? a.key_warnings.join(" / ") : "특이 경고 없음"
      }\n- 공식 과금: ${a.tool.official_pricing_url}\n- GenRank: ${a.category.category_url_ko}`
  )
  .join("\n\n")}

출처: GenRank.com · endoflife.date · OSV.dev · GitHub REST API
`;
}
