# 도입 전 3분 — 스택 부검 (StackAutopsy)

AI가 권한 개발 도구(DB, IDE, DevOps, 모니터링)를 실제로 도입하거나 팀 결재(ADR·PR)를 올리기 직전, **GenRank.com 3개 언어 지수(ko 주간 / en·ja 월간)**와 **외부 공식 원장(`endoflife.date` · `OSV.dev` · `GitHub REST API` · `robots.txt`/`llms.txt`)**을 교차 대조해 **AI 추천의 사각지대(임박 EOL · 라이선스 제약 · 언어권 순위 급락 · 답변 미언급)**를 찾아내고, **안전 대안 치환 시뮬레이션 · `ADR-0001.md` · GitHub PR 체크리스트 · EOL 캘린더(`.ics`)**로 바로 내보내는 서비스입니다.

> **공개 데모**: https://stack-autopsy.linda1476.workers.dev  
> **출처**: GenRank.com (https://www.genrank.com/ko-kr)  
> AI 추천 순위는 제품의 품질·보안·판매 순위가 아니며, 모든 판정은 연결된 1차 원문 기준으로 직접 확인해야 합니다.

---

## 1. 실측에서 드러난 AI 추천 사각지대 (`2026-52` 주 기준)

GenRank.com API 실측 데이터와 외부 공식 원장을 18개 주요 개발 도구에 대해 교차 대조한 결과입니다:

1. **GenRank 상위 5위(Top 5) 진입 도구 14개 중 8개(57%)에서 라이선스 제약 또는 임박 EOL 경고 검출**
   - **Grafana (`ko 4위 · en 4위 · ja 2위`)**: `AGPL-3.0` (SaaS 제공 시 소스 공개 의무) + 활성 지원 주기 종료 `2027-01-09` 임박 + OSV 누적 `113건`
   - **Terraform (`ko 1위 · en 2위 · ja 11위`)**: 한국 DevOps 1위 추천이나 `BSL-1.1`(OSI 비승인 소스 공개), GitHub API는 `NOASSERTION` 반환, AI 답변에서 벤더 락인 0건 언급
   - **MongoDB (`ko 5위 · en 3위 · ja 23위`)**: `SSPL v1`(OSI 비승인) + 일본어권 23위 급락 + AI 답변에서 과금·락인 0건 언급
   - **Redis (`ko 10위 · en 2위 · ja 7위`)**: 이중 라이선스 전환 이력 + 활성 주기 종료 `2027-01-29` 임박 + AI 답변 과금·락인 0건 언급
   - **Cursor (`ko 3위 · en 2위 · ja 2위`)**: 폐쇄형 상용 IDE + AI 답변 5대 리스크 중 4개(락인·라이선스·EOL·보안) 0건 언급
2. **스택 조합 부검 및 원클릭 안전 대안 치환 시뮬레이션**
   - AI 답변 문장, `package.json`, `docker-compose.yml`을 브라우저에서 직접 파싱(서버 전송 없음)하거나 3종 프리셋을 골라 조합 전체의 경고·임박 EOL·라이선스 제약을 집계하고, 같은 카테고리 내 원장 경고 최소 대안으로 치환한 전후 변화(예: `경고 7건 → 2건`)를 즉시 비교합니다.
3. **재방문 루프 (내 스택 워치 & EOL 캘린더)**
   - 브라우저 로컬 저장(`내 스택 워치`)에 담은 조합의 경고·EOL D-day를 첫 화면 상단 배너와 네비게이션 배지로 표시하고, `STACK-AUDIT.md` · `?stack=...` 공유 URL · RFC 5545 `.ics` 재검토 캘린더로 내보냅니다.

---

## 2. 화면 구성 및 모바일 반응형 검증

warm archival paper(`#f7f5f0`)와 deep ink(`#141413`) 기반의 에디토리얼 감사 시트 레이아웃으로 설계했습니다. 데스크톱(`1440px`), 모바일(`390px`), 초소형 모바일(`320px`) 전 구간 **수평 오버플로우 0px**을 실측 검증했습니다([docs/responsive-audit.md](docs/responsive-audit.md)).

### 데스크톱 (`1440×900`)
![StackAutopsy Desktop](docs/screens-desktop.png)

### 모바일 첫 화면 (`390×844` — 하단 고정 탭바 & 0px 오버플로우)
![StackAutopsy Mobile Viewport](docs/screens-mobile-fold.png)

### 모바일 실측 기록 (`/findings`, `390×844`)
![StackAutopsy Findings Mobile](docs/screens-findings-mobile.png)

---

## 3. 실시간 외부 원장 검증 및 예외 상태 처리

- **브라우저 실시간 검증 (`src/components/LiveLedgerVerifier.tsx`)**: 추적 중인 18개 도구의 실시간 재확인 또는 원장 미등록 패키지(`nginx`, `django`, `fastify` 등) 조회 시 `endoflife.date`, `OSV.dev`, `/api/status`를 직접 호출합니다.
- **4대 안정성 상태 전면 UI 처리**:
  - **로딩 상태**: 경과 시간과 진행 표시(`aria-busy="true"`)
  - **느린 응답 안내**: 2.5초 초과 시 지연 원인 안내 및 `[요청 취소]` / 스냅샷 우선 확인 안내
  - **API 오류·타임아웃·오프라인**: 9초 타임아웃·HTTP 오류·오프라인 구분 표시 및 `[다시 시도]` + `[스냅샷으로 계속 보기]` 폴백
  - **빈 결과 상태**: 도구 검색 0건 또는 원장 미등재 조회 시 명확한 빈 결과 안내와 `[필터 초기화]` / 실시간 원장 조회 연결

---

## 4. 로컬 실행 방법 (1분)

필요 환경: **Node.js 20+**

```bash
npm install
npm run sync:external   # 무료·비인증 외부 원장 실시간 갱신 (endoflife.date, OSV.dev, GitHub, robots.txt/llms.txt)
npm test                # 단위 테스트 18건 + API 키 유출/금지어 가드 검사
npm run build           # Next.js 정적 내보내기 (out/ — 56개 정적 경로 + 페이지별 OG 이미지 25종)
npx wrangler deploy     # Cloudflare Workers Static Assets 배포
```

### 실시간 GenRank API v2.13.1 동기화 및 주간 자동 갱신

1. [https://www.genrank.com/api-key](https://www.genrank.com/api-key)에서 API 키를 발급합니다.
2. 환경 변수로만 전달하여 동기화합니다 (저장소 파일에 키를 절대 적지 마십시오).

```bash
GENRANK_API_KEY="여기에_발급받은_키" npm run sync:genrank
npm run build
```

- **주간 자동 갱신**: [.github/workflows/weekly-sync.yml](.github/workflows/weekly-sync.yml)에서 매주 월요일 01:00 UTC에 `sync:external` 및 `sync:genrank`를 실행해 새 주 측정 회차를 자동 반영합니다.
- **동기화 예산**: 4개 카테고리 × 3언어 + 카테고리별 활성 질문 최대 3개 기준 ~35~38건 호출 (주 1회 실행 시 월 ~150건, `2027-01-20` 이후 일 100건·월 1,000건 한도 내 여유 동작).
- `.env.local`은 `.gitignore` 대상이며, 빌드 결과물(`out/`)에는 API 키가 일절 포함되지 않습니다.

---

## 5. 사용한 GenRank.com API v2.13.1 경로

| 경로 | 메서드 | 사용 목적 |
|---|---|---|
| `/api/v2/runs?language=ko\|en\|ja` | GET | 주간(`ko`) / 월간(`en`,`ja`) 에디션 완료 상태 확인 |
| `/api/v2/categories/{key}/rankings?language=ko\|en\|ja` | GET | 3개 언어 공유 카테고리 키 기준 추천 순위 및 전주 변동 대조 |
| `/api/v2/categories/{key}/questions?language=ko` | GET | 활성 질문 슬러그 조회 |
| `/api/v2/questions/{slug}/results?language=ko` | GET | 질문 답변 내 관련 표현(과금·락인·라이선스·EOL·보안) 미검출 건수 파생 집계 (원문 대량 DB 재배포 금지 준수) |
| `/api/v2/entities/{id}/overview?language=ko` | GET | `entity.site.reading` · `links` · `cited_pages` 확장 호환 (`src/lib/genrank-client.ts`) |

---

## 6. 주요 화면 및 SEO / OG 경로

- `/` — 사각지대 브리핑 + 스택 안전 치환 시뮬레이터(`package.json`·`docker-compose.yml`·AI 답변 파싱) + 도구 부검실 + 미등록 패키지 실시간 조회
- `/tools/[slug]` + `/tools/[slug]/opengraph-image` — 18개 추적 도구별 고유 SEO/SSG 상세 페이지 및 맞춤 OG 이미지
- `/categories/[key]` + `/categories/[key]/opengraph-image` — 4개 소프트웨어 카테고리별 원장 비교표, 순위별 GenRank 직링크, 맞춤 OG 이미지
- `/findings` + `/findings/opengraph-image` — AI 추천 사각지대 실측 기록(Top 5 경고 비율, 언어권 순위 급락, `NOASSERTION`, OSV, `llms.txt`, 데이터 한계)
- `/stack` + `/stack/opengraph-image` — 내 스택 워치, `STACK-AUDIT.md` 내보내기, EOL 재검토 캘린더(`.ics`)
- `/robots.txt`, `/sitemap.xml`, `/opengraph-image`, `/api/status`

---

## 7. 사용한 AI 도구 및 범위 공개

- 기획·적대적 검증: Claude Opus 5.6, GPT-6.3 Astra, Gemini 4 Neon Extra High, Gemini 4 Carbon Medium (`garrytan/gstack` v1.113.1.0 절차 참고)
- 코드 작성·개선 및 리뷰: Antigravity 에이전트 + 실제 Chromium(`ego-browser`) 데스크톱/모바일 반응형·E2E QA
- 외부 데이터·라이선스 검증: 실제 공개 API 응답(`data/external-ledger.json`, `data/genrank-snapshot.json`)과 공식 LICENSE URL 대조
