# 도입 전 3분 — 스택 부검 (StackAutopsy)

AI가 권한 개발 도구(DB, IDE, DevOps, 모니터링)를 실제로 도입하거나 팀 결재(ADR)를 올리기 직전, **GenRank.com 지수**와 **외부 공식 원장(`endoflife.date` · `OSV.dev` · `GitHub REST API` · `robots.txt`/`llms.txt`)**을 한 화면에서 교차 확인하고 `ADR-0001.md`와 반문 프롬프트를 바로 생성하는 도구입니다.

> **공개 데모**: https://stack-autopsy.linda1476.workers.dev  
> **출처**: GenRank.com (https://www.genrank.com/ko-kr)  
> AI 추천 순위는 제품의 품질·보안·판매 순위가 아니며, 모든 판정은 연결된 1차 원문 기준으로 직접 확인해야 합니다.

---

## 1. 로컬 실행 방법 (1분)

필요 환경: **Node.js 20+**

```bash
npm install
npm run sync:external   # 무료·비인증 외부 원장 실시간 갱신 (endoflife.date, OSV.dev, GitHub, robots.txt/llms.txt)
npm test                # 단위 테스트 + 키 유출/금지어 가드 검사
npm run build           # Next.js 정적 내보내기 (out/)
npx wrangler deploy     # Cloudflare Workers Static Assets 배포
```

### 실시간 GenRank API v2.13.1 동기화 (선택)

1. [https://www.genrank.com/api-key](https://www.genrank.com/api-key)에서 API 키를 발급합니다.
2. 환경 변수로만 전달하여 동기화합니다 (저장소 파일에 키를 절대 적지 마십시오).

```bash
GENRANK_API_KEY="여기에_발급받은_키" npm run sync:genrank
npm run build
```

- 동기화 예산: **4개 카테고리 × 3언어 + 카테고리별 활성 질문 최대 3개 기준 ~35~38건 호출** (주 1회 실행 시 월 ~150건 — 대회 종료 후 `2027-01-20` 일 100건·월 1,000건 한도 내 여유롭게 동작; 일요일에는 일 100건 한도 준수).
- `.env.local`은 `.gitignore` 대상이며, 빌드 결과물(`out/`)에는 API 키가 일절 포함되지 않습니다.

---

## 2. 사용한 GenRank.com API v2.13.1 경로

| 경로 | 메서드 | 사용 목적 |
|---|---|---|
| `/api/v2/runs?language=ko\|en\|ja` | GET | 주간(`ko`) / 월간(`en`,`ja`) 에디션 완료 상태 확인 |
| `/api/v2/categories/{key}/rankings?language=ko\|en\|ja` | GET | 3개 언어 공유 카테고리 키 기준 추천 순위 대조 |
| `/api/v2/categories/{key}/questions?language=ko` | GET | 활성 질문 슬러그 조회 |
| `/api/v2/questions/{slug}/results?language=ko` | GET | 질문 답변 내 관련 표현(과금·락인·라이선스·EOL·보안) 미검출 건수 파생 집계 (원문 대량 DB 재배포 금지 준수) |
| `/api/v2/entities/{id}/overview?language=ko` | GET | `entity.site.reading` · `links` · `cited_pages` 확장 호환 (`src/lib/genrank-client.ts`) |

---

## 3. 외부 공개 데이터 및 약관·`robots.txt` 준수

- **`endoflife.date` Public API**: 버전 지원 주기·종료일 확인 (무료, 비인증, CC BY-SA/MIT 공개 프로젝트).
- **Google `OSV.dev` API**: 연결된 오픈소스 패키지의 과거 누적 보안 권고 조회 (버전 미지정 참고치로 명확히 구분).
- **GitHub Public REST API**: 저장소 아카이브 여부, 최근 push 날짜, 스타 수, `license.spdx_id` 조회 (`NOASSERTION` 반환 시 공식 LICENSE 직접 확인 결과 병기).
- **공식 문서 `robots.txt` / `/llms.txt`**: `robots.txt`가 `Disallow: /`로 전체 차단한 경우 `/llms.txt`를 요청하지 않습니다.

---

## 4. 주요 화면 및 경로

- `/` — 부검실 (브라우저 내 붙여넣기 도구 추출 + 즉시 렌더링되는 `PostgreSQL` 원장 부검)
- `/tools/[slug]` — 18개 추적 도구별 고유 SEO/SSG 상세 페이지 및 ADR 내보내기
- `/categories/[key]` — 4개 소프트웨어 카테고리별 원장 비교표 및 GenRank `ko`/`en`/`ja` 직링크
- `/findings` — 2026-12-22 기준 외부 원장 실측 기록 (`llms.txt` 제공률, `NOASSERTION` 라이선스, OSV 누적 건수, 한계)
- `/stack` — 브라우저 로컬 저장 스택 바구니 및 통합 `STACK-AUDIT.md` 내보내기
- `/robots.txt`, `/sitemap.xml`, `/opengraph-image` — 검색 크롤링 및 공유 메타데이터

---

## 5. 사용한 AI 도구 및 범위 공개

- 기획·적대적 검증: Claude Opus 5.6, GPT-6.3 Astra, Gemini 4 Neon Extra High, Gemini 4 Carbon Medium (`garrytan/gstack` v1.113.1.0 절차 참고)
- 코드 작성 및 리뷰: Antigravity 에이전트 + Claude Opus 5.6 2차 코드 리뷰
- 외부 데이터·라이선스 검증: 실제 공개 API 응답(`data/external-ledger.json`)과 공식 LICENSE URL 대조
