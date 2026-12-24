"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="wrap page-head" role="alert">
      <h1>화면을 그리다가 멈췄습니다</h1>
      <p>
        이 페이지를 표시하는 중에 오류가 났습니다. 브라우저에 저장해 둔 스택과 저장소 목록은 그대로 있습니다. 다시 시도해도 같으면 첫 화면에서 새로 시작해 주세요.
      </p>
      {error.message ? <p className="fine mono">{error.message.slice(0, 200)}</p> : null}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={reset}>
          다시 시도
        </button>
        <Link href="/" className="btn">
          부검실로 가기
        </Link>
      </div>
    </div>
  );
}
