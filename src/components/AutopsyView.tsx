import Link from "next/link";
import { formatDday } from "@/lib/eol-cycles";
import type { StackItem } from "@/lib/stack-assess";
import { SWAP_KIND_LABEL } from "@/lib/swap-catalog";
import type { LanguageRankEntry } from "@/lib/types";
import { LiveLedgerVerifier } from "./LiveLedgerVerifier";
import { ToolActions } from "./ToolActions";

const RULER_MAX = 30;

/** One hairline per language, best rank on the left. */
function RankRuler({ ranks, week }: { ranks: Record<"ko" | "en" | "ja", LanguageRankEntry>; week: string }) {
  const rows = [
    { key: "ko", name: "한국어 (주간)" },
    { key: "en", name: "북미 (월간)" },
    { key: "ja", name: "일본 (월간)" },
  ] as const;
  return (
    <div className="ruler">
      {rows.map(({ key, name }) => {
        const { rank, genrank_category_url: url } = ranks[key];
        return (
          <div key={key} className="ruler-row">
            <span>{name}</span>
            <span className="ruler-line" aria-hidden="true">
              {rank !== null ? (
                <i style={{ left: `${((Math.min(rank, RULER_MAX) - 1) / (RULER_MAX - 1)) * 100}%` }} />
              ) : null}
            </span>
            <a href={url} rel="noopener noreferrer" className="num">
              {rank === null ? "순위 밖" : `${rank}위`}
            </a>
          </div>
        );
      })}
      <p className="fine">
        왼쪽 끝이 1위, 오른쪽 끝이 {RULER_MAX}위입니다. 숫자를 누르면 GenRank.com 원문이 열립니다 ({week} 주).
      </p>
    </div>
  );
}

export function AutopsyView({ item, week }: { item: StackItem; week: string }) {
  const { autopsy, swap, eol, warnings } = item;
  const { tool, category, ledger, axes, folded_ok_items, safe_alternatives } = autopsy;
  const eolSlug = ledger.eol.api_url?.match(/\/api\/([a-z0-9._-]+)\.json/i)?.[1] ?? null;
  const osvPackage =
    ledger.osv.status === "ok" && ledger.osv.ecosystem && ledger.osv.package_name
      ? { ecosystem: ledger.osv.ecosystem, name: ledger.osv.package_name }
      : null;
  const licenseRisk = warnings.some((w) => w.kind === "license");
  const eolRisk = warnings.some((w) => w.kind === "eol");

  return (
    <article className="tool-sheet">
      <header className="slip-head">
        <div className="verdict">
          <h1 className="slip-target">{tool.name}</h1>
          <p className="verdict-line">
            {autopsy.key_warnings.length > 0 ? (
              <>
                도입 전 <strong className="num-risk">경고 {autopsy.key_warnings.length}건</strong>
              </>
            ) : (
              <strong className="num-pine">원장에서 확인된 경고가 없습니다</strong>
            )}
          </p>
          {autopsy.key_warnings.length > 0 ? (
            <ul className="warn-list">
              {autopsy.key_warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
          <div className="actions">
            <Link href={`/?stack=${tool.slug}`} className="btn btn-primary">
              {swap ? "교체 패치 만들기" : "부검실에서 열기"}
            </Link>
          </div>
        </div>
        <div className="slip-side">
          <h2 className="sub-title">GenRank AI 추천 순위</h2>
          <RankRuler ranks={tool.ranks} week={week} />
          <p className="fine">
            사각지대 지수 <strong className="num">{autopsy.blindspot_score}/100</strong>. 순위가 높은데 경고와 누락된 설명이 많을수록 커집니다.
          </p>
        </div>
      </header>

      <section className="split" aria-labelledby="ledger-title">
        <div>
          <h2 id="ledger-title" className="sub-title">
            공식 원장 값
          </h2>
          <dl className="facts facts-wide">
            <div>
              <dt>라이선스</dt>
              <dd>
                <a href={tool.official_license_url} rel="noopener noreferrer" className={licenseRisk ? "num-risk" : undefined}>
                  {tool.official_license_note}
                </a>
              </dd>
            </div>
            <div>
              <dt>지원 종료</dt>
              <dd className={eolRisk ? "num-ochre" : undefined}>
                {ledger.eol.source_url ? (
                  <a href={ledger.eol.source_url} rel="noopener noreferrer">
                    {eol.label}
                  </a>
                ) : (
                  eol.label
                )}
                {eol.days !== null ? <span className="num"> {formatDday(eol.days)}</span> : null}
              </dd>
            </div>
            <div>
              <dt>보안 권고</dt>
              <dd>
                {ledger.osv.status === "ok" ? (
                  <>
                    <a href={ledger.osv.source_url ?? "https://osv.dev"} rel="noopener noreferrer" className="num">
                      누적 {ledger.osv.total_advisories}건
                    </a>{" "}
                    <span className="muted">
                      {ledger.osv.ecosystem} {ledger.osv.package_name}, 버전을 가리지 않은 전체 기록
                    </span>
                  </>
                ) : (
                  "OSV.dev 대조 대상 아님"
                )}
              </dd>
            </div>
            <div>
              <dt>과금</dt>
              <dd>
                <a href={tool.official_pricing_url} rel="noopener noreferrer">
                  공식 요금 페이지
                </a>
              </dd>
            </div>
          </dl>
          <LiveLedgerVerifier mode="inline" defaultQuery={tool.slug} eolProductSlug={eolSlug} osvPackage={osvPackage} />
        </div>

        <div>
          <h2 className="sub-title">AI 답변이 말한 위험</h2>
          {tool.risk_signals.length > 0 ? (
            <ul className="signals">
              {tool.risk_signals.map((s) => (
                <li key={s.key}>
                  <span>{s.label}</span>
                  <span className={s.mentioned_count === 0 ? "num num-risk" : "num"}>
                    {s.total_answers}편 중 {s.mentioned_count}편
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              한국어 답변 {category.total_answers_ko}편에 {tool.name} 언급이 없었습니다.
            </p>
          )}
          <p className="fine">
            <a href={category.question_url_ko} rel="noopener noreferrer">
              GenRank 질문 원문
            </a>{" "}
            {week} 주
          </p>
        </div>
      </section>

      {swap || safe_alternatives.length > 0 ? (
        <section className="split" aria-labelledby="swap-title">
          <div>
            <h2 id="swap-title" className="sub-title">
              바꾼다면
            </h2>
            {swap ? (
              <>
                <p className="swap-name">
                  {swap.kind === "upgrade" ? `${tool.name} ${swap.targetCycle} 버전으로 올리기` : `${tool.name} → ${swap.toName}`}{" "}
                  <span className={`kind kind-${swap.kind}`}>{SWAP_KIND_LABEL[swap.kind]}</span>
                </p>
                <p className="swap-note">{swap.effort}</p>
                <p className="swap-meta">
                  <a href={swap.licenseUrl} rel="noopener noreferrer">
                    {swap.license}
                  </a>
                  , 경고 <span className="num">{swap.warningsBefore}건</span> →{" "}
                  <span className="num num-pine">{swap.warningsAfter.length}건</span>
                </p>
              </>
            ) : (
              <p className="muted">기능이 같은 교체 후보를 확인하지 못했거나 바꿀 이유가 없습니다.</p>
            )}
          </div>
          <div>
            <h2 className="sub-title">같은 카테고리 비교 후보</h2>
            <ul className="signals">
              {safe_alternatives.map((alt) => (
                <li key={alt.slug}>
                  <Link href={`/tools/${alt.slug}`}>{alt.name}</Link>
                  <span>
                    {alt.license_label}
                    {alt.ko_rank !== null ? (
                      <>
                        {", "}
                        <a href={category.category_url_ko} rel="noopener noreferrer" className="num">
                          ko {alt.ko_rank}위
                        </a>
                      </>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="fine">GenRank.com {week} 주 순위이며, 기능이 같다는 뜻은 아닙니다.</p>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="docs-title">
        <h2 id="docs-title" className="sub-title">
          팀에 남길 문서
        </h2>
        <ToolActions autopsy={autopsy} />
      </section>

      <section aria-labelledby="axes-title">
        <h2 id="axes-title" className="sub-title">
          판정 근거
        </h2>
        {axes.map((axis) => (
          <details key={axis.id} className="axis" open={axis.id === "external_ledger"}>
            <summary>
              {axis.title} <span className={axis.status === "risk" ? "num-risk" : axis.status === "warn" ? "num-ochre" : "muted"}>{axis.status_label}</span>
            </summary>
            <p>{axis.headline}</p>
            <ul>
              {axis.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p className="fine">
              출처:{" "}
              {axis.source_url ? (
                <a href={axis.source_url} rel="noopener noreferrer">
                  {axis.source_label}
                </a>
              ) : (
                axis.source_label
              )}
            </p>
          </details>
        ))}
        {folded_ok_items.length > 0 ? (
          <details className="axis">
            <summary>
              문제없던 항목 <span className="num">{folded_ok_items.length}</span>
            </summary>
            <ul>
              {folded_ok_items.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </article>
  );
}
