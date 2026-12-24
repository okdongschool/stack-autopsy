export type LanguageCode = "ko" | "en" | "ja";

export interface EolRecord {
  status: "ok" | "not_tracked" | "http_error" | "empty" | "fetch_error";
  source_url: string | null;
  api_url?: string;
  http_status?: number;
  latest_cycle?: string;
  latest_release?: string | null;
  latest_release_date?: string | null;
  active_cycle_count?: number;
  expired_cycle_count?: number;
  total_cycle_count?: number;
  nearest_active_eol_date?: string | null;
  has_lts?: boolean;
  error?: string;
}

export interface OsvAdvisorySummary {
  id: string;
  published: string | null;
  summary: string;
}

export interface OsvRecord {
  status: "ok" | "not_mapped" | "http_error" | "fetch_error";
  ecosystem?: string;
  package_name?: string;
  source_url: string | null;
  total_advisories?: number;
  advisories_since_2024?: number;
  latest_ids?: OsvAdvisorySummary[];
  http_status?: number;
  error?: string;
}

export interface GithubRecord {
  status: "ok" | "not_oss" | "http_error" | "fetch_error";
  repo?: string;
  source_url: string | null;
  stars?: number | null;
  forks?: number | null;
  open_issues?: number | null;
  archived?: boolean;
  pushed_at?: string | null;
  license?: string | null;
  http_status?: number;
  error?: string;
}

export interface DocsReadinessRecord {
  status?: string;
  origin?: string;
  robots_url?: string;
  robots_found?: boolean;
  crawlers?: {
    gptbot: "open" | "closed" | "partial" | "unknown";
    claudebot: "open" | "closed" | "partial" | "unknown";
    "google-extended": "open" | "closed" | "partial" | "unknown";
  };
  sitemap_present?: boolean;
  llms_txt_url?: string;
  llms_txt_present?: boolean;
  llms_txt_status?: number | null;
  checked_at?: string;
}

export interface ExternalToolLedger {
  slug: string;
  name: string;
  category_key: string;
  eol: EolRecord;
  osv: OsvRecord;
  github: GithubRecord;
  docs: DocsReadinessRecord;
}

export interface ExternalLedgerFile {
  synced_at: string;
  source_note: string;
  tool_count: number;
  tools: Record<string, ExternalToolLedger>;
}

export interface LanguageRankEntry {
  rank: number | null;
  score: number | null;
  previous_rank: number | null;
  week_start: string;
  edition_cycle: "weekly" | "monthly";
  genrank_category_url: string;
}

export interface GenRankRiskSignal {
  key: "pricing" | "lockin" | "license" | "eol" | "security";
  label: string;
  keywords: string[];
  mentioned_count: number;
  total_answers: number;
  sample_excerpt: string | null;
}

export interface GenRankToolEntry {
  slug: string;
  name: string;
  aliases: string[];
  category_key: string;
  entity_id: string | null;
  entity_slug: string | null;
  website: string | null;
  official_pricing_url: string;
  official_license_url: string;
  official_license_note: string;
  license_verified_date: string;
  genrank_entity_url: string | null;
  ranks: {
    ko: LanguageRankEntry;
    en: LanguageRankEntry;
    ja: LanguageRankEntry;
  };
  site_reading: {
    observed: boolean;
    cited_answers_4w: number | null;
    linking_domains_cc: number | null;
    cited_pages_marked: number | null;
    note: string;
  };
  co_mentions: string[];
  risk_signals: GenRankRiskSignal[];
}

export interface GenRankCategoryEntry {
  key: string;
  name_ko: string;
  name_en: string;
  name_ja: string;
  question_ko: string;
  question_slug_ko: string;
  question_url_ko: string;
  category_url_ko: string;
  category_url_en: string;
  category_url_ja: string;
  total_answers_ko: number;
  methodology_version: string;
  tool_slugs: string[];
}

export interface GenRankSnapshotFile {
  sync_mode: "bootstrap_sample" | "live_api";
  sync_notice: string;
  synced_at: string;
  api_version: string;
  edition_week_ko: string;
  edition_date_ko: string;
  edition_month_en_ja: string;
  methodology_version: string;
  stale_header: string | null;
  categories: Record<string, GenRankCategoryEntry>;
  tools: Record<string, GenRankToolEntry>;
}

export interface AutopsyAxis {
  id: "language_diff" | "risk_mentions" | "external_ledger" | "docs_readiness";
  title: string;
  status: "pass" | "warn" | "risk" | "unknown";
  status_label: string;
  headline: string;
  details: string[];
  source_label: string;
  source_url: string | null;
}

export type LicenseRiskTier = "permissive" | "copyleft_or_source_available" | "proprietary";

export interface RecommendedSwap {
  slug: string;
  name: string;
  ko_rank: number | null;
  license_label: string;
  warnings_count: number;
  warnings_saved: number;
  reason: string;
}

export interface ToolAutopsy {
  tool: GenRankToolEntry;
  category: GenRankCategoryEntry;
  ledger: ExternalToolLedger;
  is_bootstrap: boolean;
  edition_week_ko: string;
  edition_date_ko: string;
  axes: AutopsyAxis[];
  key_warnings: string[];
  folded_ok_items: string[];
  safe_alternatives: Array<{
    slug: string;
    name: string;
    ko_rank: number | null;
    license_label: string;
    llms_txt: boolean;
    reason: string;
  }>;
  adr_markdown: string;
  pr_comment_markdown: string;
  counter_prompt: string;
  blindspot_score: number;
  eol_days_left: number | null;
  license_risk_tier: LicenseRiskTier;
  missing_risk_keys: Array<{ key: string; label: string }>;
  rank_spread: number | null;
  recommended_swap: RecommendedSwap | null;
}

export interface BlindspotContradiction {
  slug: string;
  name: string;
  category_name_ko: string;
  category_url_ko: string;
  genrank_entity_url: string | null;
  question_url_ko: string;
  ko_rank: number | null;
  en_rank: number | null;
  ja_rank: number | null;
  blindspot_score: number;
  eol_days_left: number | null;
  eol_date: string | null;
  osv_total: number | null;
  license_note: string;
  warnings: string[];
  missing_risk_labels: string[];
  summary_fact: string;
}

export interface BlindspotReport {
  edition_week_ko: string;
  edition_date_ko: string;
  total_tools: number;
  top5_tool_count: number;
  top5_with_warnings_count: number;
  imminent_eol_tools: Array<{
    slug: string;
    name: string;
    eol_date: string;
    days_left: number;
    ko_rank: number | null;
    en_rank: number | null;
    category_url_ko: string;
    eol_source_url: string | null;
  }>;
  license_trap_tools: Array<{
    slug: string;
    name: string;
    ko_rank: number | null;
    en_rank: number | null;
    spdx_raw: string | null;
    official_license_note: string;
    category_url_ko: string;
    genrank_entity_url: string | null;
  }>;
  divergence_tools: Array<{
    slug: string;
    name: string;
    ko_rank: number | null;
    en_rank: number | null;
    ja_rank: number | null;
    spread: number;
    category_url_ko: string;
    category_url_en: string;
    category_url_ja: string;
    genrank_entity_url: string | null;
  }>;
  top_contradictions: BlindspotContradiction[];
  zero_mention_lockin_count: number;
  zero_mention_pricing_count: number;
}
