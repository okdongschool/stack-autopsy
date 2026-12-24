"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SITE_URL, generateIcsCalendar, generateStackAuditMarkdown } from "@/lib/autopsy-engine";
import { readBasket, subscribeBasket, writeBasket } from "@/lib/basket-storage";
import type { EolCyclesFile } from "@/lib/eol-cycles";
import { readRepos, removeRepo, subscribeRepos, type WatchedRepo } from "@/lib/repo-watch";
import { assessStack, detectedFromSlugs } from "@/lib/stack-assess";
import type { ToolAutopsy } from "@/lib/types";
import { LedgerTable } from "./LedgerTable";
import { CopyButton, DownloadButton, StatePanel } from "./ui";

export function StackBasketClient({
  autopsies,
  products,
  week,
}: {
  autopsies: ToolAutopsy[];
  products: EolCyclesFile["products"];
  week: string;
}) {
  /** null until the browser storage has been read */
  const [slugs, setSlugs] = useState<string[] | null>(null);
  const [repos, setRepos] = useState<WatchedRepo[]>([]);

  useEffect(() => {
    const load = () => {
      setSlugs(readBasket());
      setRepos(readRepos());
    };
    load();
    const offBasket = subscribeBasket(load);
    const offRepos = subscribeRepos(load);
    return () => {
      offBasket();
      offRepos();
    };
  }, []);

  const items = useMemo(() => {
    const bySlug = Object.fromEntries(autopsies.map((a) => [a.tool.slug, a]));
    return assessStack(detectedFromSlugs((slugs ?? []).filter((s) => bySlug[s])), bySlug, products, Date.now());
  }, [autopsies, products, slugs]);

  if (slugs === null) return <StatePanel kind="loading" title="이 브라우저에 저장된 목록을 읽고 있습니다" />;

  if (items.length === 0 && repos.length === 0) {
    return (
      <StatePanel
        kind="empty"
        title="아직 지켜보는 저장소나 도구가 없습니다"
        actions={
          <>
            <Link href="/" className="btn btn-primary">
              저장소 부검하러 가기
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => writeBasket(["terraform", "grafana", "mongodb", "redis", "cursor"])}
            >
              예시 도구 5개 담기
            </button>
          </>
        }
      >
        부검 결과에서 &quot;이 저장소 지켜보기&quot;를 누르면 여기에 쌓이고, 다음에 열 때 경고가 늘었는지 비교합니다.
      </StatePanel>
    );
  }

  const total = items.reduce((n, i) => n + i.warnings.length, 0);

  return (
    <>
      {repos.length > 0 ? (
        <section className="stack-block" aria-labelledby="repos-title">
          <h2 id="repos-title" className="sub-title">
            지켜보는 저장소
          </h2>
          <ul className="repo-list">
            {repos.map((r) => (
              <li key={r.repo}>
                <span className="repo-name">{r.repo}</span>
                <span>
                  <span className={r.warnings > 0 ? "num num-risk" : "num num-pine"}>경고 {r.warnings}건</span>{" "}
                  <span className="muted">
                    {r.savedAt} 저장, {r.week} 주 기준
                  </span>
                </span>
                <span className="actions">
                  <Link href={`/?repo=${r.repo}`} className="btn">
                    지금 다시 부검
                  </Link>
                  <button type="button" className="btn" onClick={() => removeRepo(r.repo)}>
                    목록에서 빼기
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {items.length > 0 ? (
        <section className="stack-block" aria-labelledby="tools-title">
          <h2 id="tools-title" className="sub-title">
            담아 둔 도구 {items.length}개, 경고 <span className={total > 0 ? "num-risk" : "num-pine"}>{total}건</span>
          </h2>
          <div className="actions actions-top">
            <Link href={`/?stack=${items.map((i) => i.slug).join(",")}`} className="btn btn-primary">
              교체 패치 만들기
            </Link>
            <DownloadButton
              content={() => generateIcsCalendar(items.map((i) => i.autopsy))}
              filename="stack-autopsy-eol.ics"
              mime="text/calendar"
              label="지원 종료 일정 .ics"
            />
            <DownloadButton
              content={() => generateStackAuditMarkdown(items.map((i) => i.autopsy))}
              filename="STACK-AUDIT.md"
              mime="text/markdown"
              label="점검표 .md"
            />
            <CopyButton text={`${SITE_URL}/?stack=${items.map((i) => i.slug).join(",")}`} label="조합 링크 복사" />
          </div>
          <LedgerTable items={items} week={week} onRemove={(slug) => writeBasket(slugs.filter((s) => s !== slug))} />
        </section>
      ) : null}
    </>
  );
}
