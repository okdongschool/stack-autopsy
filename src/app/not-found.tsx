import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "없는 페이지",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div className="wrap page-head">
      <h1>이 주소에는 기록이 없습니다</h1>
      <p>주소가 바뀌었거나 추적하지 않는 도구입니다. 목록에 없는 도구도 부검실에서 이름으로 조회할 수 있습니다.</p>
      <div className="actions">
        <Link href="/" className="btn btn-primary">
          부검실로 가기
        </Link>
        <Link href="/findings" className="btn">
          실측 기록 보기
        </Link>
      </div>
    </div>
  );
}
