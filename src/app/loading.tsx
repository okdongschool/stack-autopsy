export default function Loading() {
  return (
    <div className="wrap page-head" aria-busy="true">
      <p role="status">저장된 부검 기록을 불러오고 있습니다.</p>
      <div className="skeleton" aria-hidden="true">
        <span style={{ width: "46%" }} />
        <span style={{ width: "82%" }} />
        <span style={{ width: "68%" }} />
        <span style={{ width: "74%" }} />
      </div>
      <p className="fine">몇 초가 지나도 그대로면 네트워크가 느린 상태입니다. 새로고침하거나 잠시 뒤 다시 열어 주세요.</p>
    </div>
  );
}
