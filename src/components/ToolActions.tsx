"use client";

import { useState, useEffect } from "react";
import { readBasket, subscribeBasket, toggleBasketSlug } from "@/lib/basket-storage";
import { generateIcsCalendar } from "@/lib/autopsy-engine";
import type { ToolAutopsy } from "@/lib/types";

interface ToolActionsProps {
  autopsy: ToolAutopsy;
}

export function ToolActions({ autopsy }: ToolActionsProps) {
  const { tool, adr_markdown: adrMarkdown, pr_comment_markdown: prComment, counter_prompt: counterPrompt } = autopsy;
  const [feedback, setFeedback] = useState<string>("");
  const [inBasket, setInBasket] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<"none" | "adr" | "pr">("none");

  useEffect(() => {
    setInBasket(readBasket().includes(tool.slug));
    return subscribeBasket((list) => setInBasket(list.includes(tool.slug)));
  }, [tool.slug]);

  async function copyText(text: string, label: string, fallbackMode: "adr" | "pr" = "adr") {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`${label}를 클립보드에 복사했습니다.`);
    } catch {
      setPreviewMode(fallbackMode);
      setFeedback("자동 복사가 차단되어 아래 원문 미리보기를 열었습니다.");
    }
  }

  function downloadFile(content: string, filename: string, mime: string, label: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback(`${label}(${filename})을 내려받았습니다.`);
  }

  function handleToggleBasket() {
    const { next, added } = toggleBasketSlug(tool.slug);
    setInBasket(added);
    setFeedback(
      added
        ? `${tool.name}을(를) 내 스택 워치에 담았습니다. (현재 ${next.length}개)`
        : `${tool.name}을(를) 내 스택 워치에서 뺐습니다. (현재 ${next.length}개)`
    );
  }

  return (
    <div className="tool-actions-wrap">
      <div className="action-bar">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => copyText(adrMarkdown, "팀 ADR 마크다운", "adr")}
        >
          팀 ADR 복사
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => copyText(prComment, "GitHub PR 체크리스트", "pr")}
        >
          PR 체크리스트 복사
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => copyText(counterPrompt, "AI 반문 프롬프트", "adr")}
        >
          AI 반문 프롬프트
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadFile(
              generateIcsCalendar([autopsy]),
              `stack-autopsy-eol-${tool.slug}.ics`,
              "text/calendar;charset=utf-8",
              "EOL 재검토 일정"
            )
          }
        >
          EOL 캘린더(.ics)
        </button>
        <button
          type="button"
          className={inBasket ? "btn btn-secondary btn-active-toggle" : "btn btn-secondary"}
          onClick={handleToggleBasket}
        >
          {inBasket ? "내 스택에 담김 ✓" : "내 스택에 담기"}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadFile(
              adrMarkdown,
              `ADR-0001-adopt-${tool.slug}.md`,
              "text/markdown;charset=utf-8",
              "ADR 문서"
            )
          }
        >
          ADR .md 저장
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setPreviewMode((m) => (m === "none" ? "adr" : "none"))}
        >
          {previewMode === "none" ? "문서 미리보기" : "미리보기 닫기"}
        </button>
      </div>

      {feedback ? (
        <p className="inline-feedback" role="status">
          {feedback}
        </p>
      ) : null}

      {previewMode !== "none" ? (
        <div className="preview-panel">
          <div className="preview-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === "adr"}
              className={previewMode === "adr" ? "chip active" : "chip"}
              onClick={() => setPreviewMode("adr")}
            >
              ADR-0001.md
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === "pr"}
              className={previewMode === "pr" ? "chip active" : "chip"}
              onClick={() => setPreviewMode("pr")}
            >
              GitHub PR 코멘트
            </button>
          </div>
          <pre className="md-preview" aria-label="생성 문서 미리보기">
            {previewMode === "adr" ? adrMarkdown : prComment}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
