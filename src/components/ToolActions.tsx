"use client";

import { useEffect, useState } from "react";
import { readBasket, subscribeBasket, toggleBasketSlug } from "@/lib/basket-storage";
import { generateIcsCalendar } from "@/lib/autopsy-engine";
import type { ToolAutopsy } from "@/lib/types";
import { CopyButton, DownloadButton, Tabs } from "./ui";

type DocKey = "adr" | "pr" | "prompt";

/** Documents for one tool: decision record, PR comment, and the question to ask the AI back. */
export function ToolActions({ autopsy }: { autopsy: ToolAutopsy }) {
  const { tool } = autopsy;
  const [doc, setDoc] = useState<DocKey>("adr");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(readBasket().includes(tool.slug));
    return subscribeBasket((list) => setSaved(list.includes(tool.slug)));
  }, [tool.slug]);

  const docs: Record<DocKey, { label: string; file: string; text: string }> = {
    adr: { label: "팀 ADR", file: `ADR-0001-adopt-${tool.slug}.md`, text: autopsy.adr_markdown },
    pr: { label: "PR 리뷰 코멘트", file: `pr-comment-${tool.slug}.md`, text: autopsy.pr_comment_markdown },
    prompt: { label: "AI 반문 프롬프트", file: `ask-back-${tool.slug}.txt`, text: autopsy.counter_prompt },
  };
  const current = docs[doc];
  const idPrefix = `doc-${tool.slug}`;

  return (
    <section className="docs" aria-label={`${tool.name} 문서 내보내기`}>
      <Tabs
        className="tabs tabs-sub"
        label="문서 종류"
        idPrefix={idPrefix}
        active={doc}
        onChange={setDoc}
        tabs={(Object.keys(docs) as DocKey[]).map((key) => ({ key, label: docs[key].label }))}
      />
      <div id={`${idPrefix}-panel`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${doc}`}>
        <pre className="doc-preview" tabIndex={0}>
          {current.text}
        </pre>
      </div>
      <div className="actions">
        <CopyButton primary text={current.text} label={`${current.label} 복사`} />
        <DownloadButton content={current.text} filename={current.file} mime="text/markdown" label="파일로 저장" />
        <DownloadButton
          content={() => generateIcsCalendar([autopsy])}
          filename={`stack-autopsy-eol-${tool.slug}.ics`}
          mime="text/calendar"
          label="지원 종료 일정 .ics"
        />
        <button type="button" className="btn" aria-pressed={saved} onClick={() => toggleBasketSlug(tool.slug)}>
          {saved ? "내 스택에서 빼기" : "내 스택에 담기"}
        </button>
      </div>
    </section>
  );
}
