"use client";

import { useState, useEffect } from "react";

const BASKET_KEY = "stack-autopsy-basket-v1";

interface ToolActionsProps {
  slug: string;
  name: string;
  adrMarkdown: string;
  counterPrompt: string;
}

export function ToolActions({ slug, name, adrMarkdown, counterPrompt }: ToolActionsProps) {
  const [feedback, setFeedback] = useState<string>("");
  const [inBasket, setInBasket] = useState<boolean>(false);
  const [showAdr, setShowAdr] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BASKET_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      setInBasket(Array.isArray(list) && list.includes(slug));
    } catch {
      setInBasket(false);
    }
  }, [slug]);

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`${label}를 클립보드에 복사했습니다.`);
    } catch {
      setShowAdr(true);
      setFeedback(`자동 복사가 차단되어 아래 원문 미리보기를 열었습니다.`);
    }
  }

  function downloadAdr() {
    const blob = new Blob([adrMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ADR-0001-adopt-${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback(`ADR-0001-adopt-${slug}.md 파일을 내려받았습니다.`);
  }

  function toggleBasket() {
    try {
      const raw = window.localStorage.getItem(BASKET_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      const next = list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
      window.localStorage.setItem(BASKET_KEY, JSON.stringify(next));
      setInBasket(next.includes(slug));
      setFeedback(
        next.includes(slug)
          ? `${name}을(를) 내 스택 바구니에 담았습니다. (현재 ${next.length}개)`
          : `${name}을(를) 내 스택 바구니에서 뺐습니다.`
      );
    } catch {
      setFeedback("브라우저 저장소를 사용할 수 없습니다.");
    }
  }

  return (
    <div>
      <div className="action-bar">
        <button type="button" className="btn btn-primary" onClick={() => copyText(adrMarkdown, "팀 ADR 마크다운")}>
          팀 ADR 마크다운 복사
        </button>
        <button type="button" className="btn btn-secondary" onClick={downloadAdr}>
          ADR .md 내려받기
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => copyText(counterPrompt, "AI 반문 프롬프트")}>
          AI 반문 프롬프트 복사
        </button>
        <button type="button" className="btn btn-secondary" onClick={toggleBasket}>
          {inBasket ? "스택 바구니에서 빼기" : "내 스택에 담기"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setShowAdr((v) => !v)}>
          {showAdr ? "ADR 미리보기 닫기" : "ADR 미리보기"}
        </button>
      </div>
      {feedback ? <p className="inline-feedback" role="status">{feedback}</p> : null}
      {showAdr ? (
        <pre className="md-preview" aria-label="ADR 마크다운 미리보기">
          {adrMarkdown}
        </pre>
      ) : null}
    </div>
  );
}
