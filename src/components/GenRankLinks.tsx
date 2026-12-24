import type { GenRankCategoryEntry, GenRankToolEntry, LanguageCode } from "@/lib/types";

const LANG_NAME: Record<LanguageCode, string> = { ko: "한국어", en: "북미", ja: "일본" };

type RankSource = Record<LanguageCode, { rank: number | null; genrank_category_url: string }>;

/** `ko 4위 en 4위 ja 23위 2026-52 주` where every rank opens its own GenRank.com page. */
export function RankLinks({ ranks, week, only }: { ranks: RankSource; week: string; only?: LanguageCode[] }) {
  return (
    <span className="ranks">
      {(only ?? (["ko", "en", "ja"] as const)).map((lang) => {
        const { rank, genrank_category_url: url } = ranks[lang];
        const value = rank === null ? "순위 밖" : `${rank}위`;
        return (
          <a
            key={lang}
            href={url}
            rel="noopener noreferrer"
            title={`GenRank.com ${LANG_NAME[lang]} 순위 원문 (${lang === "ko" ? "매주" : "매월"} 측정)`}
          >
            {lang} {value}
          </a>
        );
      })}
      <span className="week">{week} 주</span>
    </span>
  );
}

/** Risks the AI answers never mentioned, next to the GenRank question they were counted from. */
export function OmissionLink({
  tool,
  category,
  week,
}: {
  tool: GenRankToolEntry;
  category: GenRankCategoryEntry;
  week: string;
}) {
  const missing = tool.risk_signals.filter((s) => s.mentioned_count === 0);
  const total = tool.risk_signals[0]?.total_answers ?? 0;
  const text =
    tool.risk_signals.length === 0
      ? "한국어 AI 답변에 이 도구가 나오지 않음"
      : missing.length === 0
      ? `AI 답변 ${total}편이 5개 위험을 모두 언급`
      : `AI 답변 ${total}편 중 ${missing.map((m) => m.label).join(", ")} 언급 0편`;
  return (
    <span className="omission">
      {text}{" "}
      <a href={category.question_url_ko} rel="noopener noreferrer">
        GenRank 질문 원문
      </a>{" "}
      <span className="week">{week} 주</span>
    </span>
  );
}
