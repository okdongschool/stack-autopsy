"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";
import type { EolCyclesFile } from "@/lib/eol-cycles";
import { fetchRepoSnapshot, parseRepoInput } from "@/lib/github-repo";
import { LiveFetchError, explainFetchError, type ErrorExplanation } from "@/lib/live-fetch";
import {
  analyzeManifests,
  defaultPathForKind,
  detectManifestKind,
  isEmptyAnalysis,
  type ManifestFile,
} from "@/lib/manifest-parse";
import { readRepos, subscribeRepos, type WatchedRepo } from "@/lib/repo-watch";
import { detectedFromSlugs } from "@/lib/stack-assess";
import {
  AI_ANSWER_SAMPLE,
  DOCKER_SAMPLE_COMPOSE,
  LIVE_SAMPLE_REPO,
  PACKAGE_SAMPLE,
  RISKY_STACK_FILES,
} from "@/lib/samples";
import { LiveLedgerVerifier } from "./LiveLedgerVerifier";
import { StackReport, type AutopsyResult } from "./StackReport";
import { Icon, StatePanel, Tabs } from "./ui";

type Mode = "repo" | "paste" | "browse";
type FetchState = "idle" | "loading" | "slow" | "error" | "empty" | "ready";

const MODES: Array<{ key: Mode; label: string }> = [
  { key: "repo", label: "GitHub 저장소" },
  { key: "paste", label: "파일 붙여넣기" },
  { key: "browse", label: "도구 직접 고르기" },
];

const RISKY_LABEL = "Grafana·Terraform·MongoDB·Redis 예시";

interface Props {
  autopsies: ToolAutopsy[];
  categories: Array<{ key: string; name_ko: string }>;
  products: EolCyclesFile["products"];
  week: string;
  /** Build time, so the first render matches the prerendered HTML */
  buildMs: number;
  imminentEol?: Array<{ slug: string; name: string; daysLeft: number; eolDate: string }>;
  fetchPolicy?: { slowMs: number; timeoutMs: number };
}

interface EmptyInfo {
  title: string;
  detail: string;
  mentions: string[];
}

export function AutopsyWorkbench({
  autopsies,
  categories,
  products,
  week,
  buildMs,
  imminentEol = [],
  fetchPolicy = { slowMs: 2500, timeoutMs: 9000 },
}: Props) {
  const bySlug = useMemo(() => Object.fromEntries(autopsies.map((a) => [a.tool.slug, a])), [autopsies]);
  const tracked = useMemo(
    () => autopsies.map((a) => ({ slug: a.tool.slug, name: a.tool.name, aliases: a.tool.aliases })),
    [autopsies]
  );

  const [mode, setMode] = useState<Mode>("repo");
  const [fetchState, setFetchState] = useState<FetchState>("idle");
  const [repoInput, setRepoInput] = useState("");
  const [inputError, setInputError] = useState("");
  const [paste, setPaste] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [failure, setFailure] = useState<ErrorExplanation | null>(null);
  const [empty, setEmpty] = useState<EmptyInfo | null>(null);
  const [lookupTerm, setLookupTerm] = useState("");
  const [repos, setRepos] = useState<WatchedRepo[]>([]);
  const [refMs, setRefMs] = useState(buildMs);

  const runId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lastRepo = useRef("");
  const resultRef = useRef<HTMLDivElement>(null);

  const makeResult = useCallback(
    (origin: AutopsyResult["origin"], target: string, files: ManifestFile[]): AutopsyResult => ({
      id: ++runId.current,
      origin,
      target,
      files,
      analysis: analyzeManifests(files, tracked),
      repo: null,
    }),
    [tracked]
  );
  const [result, setResult] = useState<AutopsyResult>(() => ({
    id: 0,
    origin: "example",
    target: RISKY_LABEL,
    files: RISKY_STACK_FILES,
    analysis: analyzeManifests(RISKY_STACK_FILES, tracked),
    repo: null,
  }));

  const show = useCallback((next: AutopsyResult, query: string) => {
    setResult(next);
    setFetchState("ready");
    window.history.replaceState(null, "", query ? `/?${query}` : "/");
    requestAnimationFrame(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      resultRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }, []);

  const stopPending = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const runRepo = useCallback(
    async (input: string) => {
      const ref = parseRepoInput(input);
      if (!ref) {
        setInputError(
          input.trim()
            ? "GitHub 저장소 주소가 아닙니다. owner/repo 또는 https://github.com/owner/repo 로 적어 주세요."
            : "부검할 저장소를 적어 주세요. 예: vercel/next.js"
        );
        return;
      }
      const name = `${ref.owner}/${ref.repo}`;
      setInputError("");
      setRepoInput(name);
      lastRepo.current = name;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setFetchState("loading");

      try {
        const repo = await fetchRepoSnapshot(ref, {
          signal: controller.signal,
          onSlow: () => setFetchState((s) => (s === "loading" ? "slow" : s)),
        });
        if (abortRef.current !== controller) return;
        const analysis = analyzeManifests(repo.files, tracked, repo.rootEntries);
        if (isEmptyAnalysis(analysis)) {
          setEmpty({
            title: `${repo.fullName}: 읽을 수 있는 의존성 파일이 없습니다`,
            detail:
              "저장소 맨 위 폴더에서 package.json, docker-compose.yml, Dockerfile, requirements.txt, go.mod, pyproject.toml을 찾아봤지만 읽을 내용이 없었습니다. 하위 폴더에 있다면 내용을 붙여넣어 주세요.",
            mentions: analysis.readmeMentions,
          });
          setFetchState("empty");
          return;
        }
        show(
          { id: ++runId.current, origin: "repo", target: repo.fullName, files: repo.files, analysis, repo },
          `repo=${repo.fullName}`
        );
      } catch (err) {
        if (abortRef.current !== controller) return;
        if (err instanceof LiveFetchError && err.kind === "aborted") {
          setFetchState("idle");
          return;
        }
        setFailure(
          explainFetchError(
            err instanceof LiveFetchError ? err : new LiveFetchError("http_error", String(err), { url: name }),
            name
          )
        );
        setFetchState("error");
      }
    },
    [show, tracked]
  );

  function runPaste(text: string) {
    stopPending();
    const content = text.trim() ? `${text.replace(/\s+$/, "")}\n` : "";
    const path = defaultPathForKind(detectManifestKind(null, content));
    const next = makeResult("paste", path, [{ path, content }]);
    if (!content || (isEmptyAnalysis(next.analysis) && next.analysis.unrecognized.length === 0)) {
      setEmpty({
        title: content ? "붙여넣은 내용에서 도구를 찾지 못했습니다" : "붙여넣은 내용이 없습니다",
        detail:
          "package.json, docker-compose.yml, Dockerfile, requirements.txt, go.mod, pyproject.toml의 내용이나 도구 이름이 들어간 AI 답변을 넣어 주세요.",
        mentions: [],
      });
      setFetchState("empty");
      return;
    }
    show(next, "");
  }

  const runPicked = useCallback(
    (slugs: string[]) => {
      stopPending();
      const names = slugs.map((s) => bySlug[s].tool.name);
      show(
        {
          id: ++runId.current,
          origin: "picked",
          target: names.length > 4 ? `${names.slice(0, 4).join("·")} 외 ${names.length - 4}개` : names.join("·"),
          files: [],
          analysis: { tools: detectedFromSlugs(slugs), packages: [], readmeMentions: [], unrecognized: [], readFiles: [] },
          repo: null,
        },
        `stack=${slugs.join(",")}`
      );
    },
    [bySlug, show]
  );

  function runSample() {
    stopPending();
    show(makeResult("sample", RISKY_LABEL, RISKY_STACK_FILES), "");
  }

  // Shared links: ?repo=owner/name runs live, ?stack=a,b opens a hand-picked stack.
  useEffect(() => {
    setRefMs(Date.now());
    const params = new URLSearchParams(window.location.search);
    const repo = params.get("repo");
    const slugs = [...new Set((params.get("stack") ?? "").split(",").map((s) => s.trim()))].filter((s) => bySlug[s]);
    if (repo && parseRepoInput(repo)) runRepo(repo);
    else if (slugs.length > 0) {
      setMode("browse");
      setPicked(slugs);
      runPicked(slugs);
    }
    return () => abortRef.current?.abort();
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const load = () => setRepos(readRepos());
    load();
    return subscribeRepos(load);
  }, []);

  const busy = fetchState === "loading" || fetchState === "slow";
  const cancel = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="workbench" data-fetch-state={fetchState}>
      <div className="bench">
        <Tabs tabs={MODES} active={mode} onChange={setMode} label="입력 방법" idPrefix="mode" />

        <div id="mode-panel" role="tabpanel" aria-labelledby={`mode-tab-${mode}`} className="bench-panel">
          {mode === "repo" ? (
            <form
              className="repo-form"
              onSubmit={(e) => {
                e.preventDefault();
                runRepo(repoInput);
              }}
            >
              <label htmlFor="repo-input" className="sr-only">
                GitHub 저장소 주소
              </label>
              <input
                id="repo-input"
                className="repo-input"
                value={repoInput}
                onChange={(e) => {
                  setRepoInput(e.target.value);
                  setInputError("");
                }}
                placeholder="owner/repo 또는 GitHub 주소"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="url"
                enterKeyHint="go"
                aria-invalid={inputError ? true : undefined}
                aria-describedby={inputError ? "repo-error" : undefined}
              />
              <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
                {busy ? "조회 중" : "저장소 부검 실행"}
              </button>
              {inputError ? (
                <p id="repo-error" className="field-error" role="alert">
                  {inputError}
                </p>
              ) : null}
            </form>
          ) : null}

          {mode === "paste" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runPaste(paste);
              }}
            >
              <label htmlFor="paste-input" className="sr-only">
                의존성 파일이나 AI 답변
              </label>
              <textarea
                id="paste-input"
                className="paste-input"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder="package.json, docker-compose.yml, 또는 AI가 추천한 답변을 그대로 붙여넣으세요"
                spellCheck={false}
              />
              <div className="paste-row">
                <button type="submit" className="btn btn-primary btn-lg">
                  붙여넣은 내용 부검
                </button>
                <span className="muted">예시 넣기</span>
                <button type="button" className="link-btn" onClick={() => setPaste(PACKAGE_SAMPLE)}>
                  package.json
                </button>
                <button type="button" className="link-btn" onClick={() => setPaste(DOCKER_SAMPLE_COMPOSE)}>
                  docker-compose.yml
                </button>
                <button type="button" className="link-btn" onClick={() => setPaste(AI_ANSWER_SAMPLE)}>
                  AI 답변
                </button>
              </div>
            </form>
          ) : null}

          {mode === "browse" ? (
            <ToolPicker
              autopsies={autopsies}
              categories={categories}
              picked={picked}
              setPicked={setPicked}
              onRun={() => runPicked(picked)}
              onSample={runSample}
              lookupTerm={lookupTerm}
              setLookupTerm={setLookupTerm}
            />
          ) : null}
        </div>

        {mode !== "browse" ? (
          <ul className="presets" aria-label="바로 해보기">
            <li>
              <button type="button" onClick={runSample}>
                <b>고위험 AI 추천 스택 체험</b>
                <span>Grafana·Terraform·MongoDB·Redis</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode("repo");
                  runRepo(LIVE_SAMPLE_REPO);
                }}
              >
                <b>이 저장소 실시간 부검</b>
                <span>{LIVE_SAMPLE_REPO}</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setMode("paste");
                  setPaste(DOCKER_SAMPLE_COMPOSE);
                  runPaste(DOCKER_SAMPLE_COMPOSE);
                }}
              >
                <b>Docker 풀스택 예시</b>
                <span>docker-compose.yml</span>
              </button>
            </li>
          </ul>
        ) : null}

        <div className="watching" aria-label="주간 워치와 알림">
          {repos.length > 0 ? (
            <>
              <span className="muted">지켜보는 저장소 {repos.length}개</span>
              {repos.slice(0, 4).map((r) => (
                <button
                  key={r.repo}
                  type="button"
                  className="link-btn"
                  disabled={busy}
                  onClick={() => {
                    setMode("repo");
                    runRepo(r.repo);
                  }}
                >
                  {r.repo} <span className="num">경고 {r.warnings}건</span>
                </button>
              ))}
              <Link href="/stack">워치·.ics 관리</Link>
            </>
          ) : (
            <>
              <span className="muted">주간 워치 · 매주 월요일 GenRank 갱신</span>
              {imminentEol.map((item) => (
                <Link key={item.slug} href={`/tools/${item.slug}`} className="watch-eol">
                  {item.name} <span className="num num-ochre">EOL D-{item.daysLeft}</span>
                </Link>
              ))}
              <Link href="/stack">내 스택 저장·.ics 알림</Link>
            </>
          )}
        </div>
        <p className="bench-policy fine">
          실시간 원장 조회 상태 안내: {(fetchPolicy.slowMs / 1000).toFixed(1)}초 지연 시 취소 버튼,{" "}
          {Math.round(fetchPolicy.timeoutMs / 1000)}초 시간 초과·404/한도 초과 오류·빈 결과 시 원인 안내와 저장 스냅샷({week} 주) 전환을 제공합니다.
        </p>
      </div>

      <div ref={resultRef} className="result-anchor">
        {fetchState === "loading" ? (
          <StatePanel
            kind="loading"
            title="GitHub · endoflife.date · OSV.dev 원장을 실시간 조회 중입니다…"
            actions={
              <button type="button" className="btn" onClick={cancel}>
                취소
              </button>
            }
          >
            {lastRepo.current}의 의존성 파일을 읽고 있습니다.
          </StatePanel>
        ) : null}

        {fetchState === "slow" ? (
          <StatePanel
            kind="slow"
            title="응답이 2.5초 이상 지연되고 있습니다."
            actions={
              <>
                <button type="button" className="btn" onClick={cancel}>
                  요청 취소
                </button>
                <button type="button" className="btn" onClick={runSample}>
                  저장된 스냅샷으로 계속
                </button>
              </>
            }
          >
            네트워크 상태를 확인하거나 취소 후 {week} 저장 스냅샷으로 바로 진행할 수 있습니다.
          </StatePanel>
        ) : null}

        {fetchState === "error" && failure ? (
          <StatePanel
            kind="error"
            title={failure.title}
            actions={
              <>
                <button type="button" className="btn btn-primary" onClick={() => runRepo(lastRepo.current)}>
                  다시 시도
                </button>
                <button type="button" className="btn" onClick={runSample}>
                  저장된 스냅샷으로 계속
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setMode("paste");
                    setFetchState("idle");
                  }}
                >
                  파일 붙여넣기
                </button>
              </>
            }
          >
            {failure.detail}
          </StatePanel>
        ) : null}

        {fetchState === "empty" && empty ? (
          <StatePanel
            kind="empty"
            title={empty.title}
            actions={
              <>
                {empty.mentions.length > 0 ? (
                  <button type="button" className="btn btn-primary" onClick={() => runPicked(empty.mentions)}>
                    README에 나온 도구 {empty.mentions.length}개로 부검
                  </button>
                ) : null}
                <button type="button" className="btn" onClick={runSample}>
                  예시 스택으로 보기
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setMode("paste");
                    setFetchState("idle");
                    requestAnimationFrame(() => document.getElementById("paste-input")?.focus());
                  }}
                >
                  직접 붙여넣기
                </button>
              </>
            }
          >
            {empty.detail}
          </StatePanel>
        ) : null}

        {fetchState === "idle" || fetchState === "ready" ? (
          <StackReport
            key={result.id}
            result={result}
            bySlug={bySlug}
            products={products}
            week={week}
            refMs={refMs}
            onLookup={(term) => {
              setMode("browse");
              setLookupTerm(term);
              requestAnimationFrame(() => document.getElementById("live-pkg-input")?.focus());
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ---------- mode 3: pick tools ---------- */

function ToolPicker({
  autopsies,
  categories,
  picked,
  setPicked,
  onRun,
  onSample,
  lookupTerm,
  setLookupTerm,
}: {
  autopsies: ToolAutopsy[];
  categories: Props["categories"];
  picked: string[];
  setPicked: (slugs: string[]) => void;
  onRun: () => void;
  onSample: () => void;
  lookupTerm: string;
  setLookupTerm: (term: string) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = autopsies.filter(
    (a) =>
      !q ||
      a.tool.name.toLowerCase().includes(q) ||
      a.tool.aliases.some((al) => al.toLowerCase().includes(q)) ||
      a.tool.official_license_note.toLowerCase().includes(q)
  );
  const groups = categories
    .map((c) => ({ ...c, tools: visible.filter((a) => a.category.key === c.key) }))
    .filter((g) => g.tools.length > 0);

  return (
    <div className="picker">
      <div className="picker-bar">
        <label className="picker-search">
          <Icon name="search" />
          <span className="sr-only">도구나 라이선스 검색</span>
          <input
            type="search"
            className="field"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`${autopsies.length}개 도구 검색 (이름, AGPL, BSL)`}
          />
        </label>
        <button type="button" className="btn btn-primary btn-lg" disabled={picked.length === 0} onClick={onRun}>
          {picked.length > 0 ? `고른 ${picked.length}개 부검` : "도구를 골라 주세요"}
        </button>
      </div>

      {groups.length > 0 ? (
        <div className="picker-groups">
          {groups.map((g) => (
            <fieldset key={g.key}>
              <legend>
                <Link href={`/categories/${g.key}`}>{g.name_ko}</Link>
              </legend>
              {g.tools.map((a) => {
                const on = picked.includes(a.tool.slug);
                return (
                  <div key={a.tool.slug} className="pick">
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setPicked(on ? picked.filter((s) => s !== a.tool.slug) : [...picked, a.tool.slug])
                        }
                      />
                      <span>{a.tool.name}</span>
                    </label>
                    <Link href={`/tools/${a.tool.slug}`} aria-label={`${a.tool.name} 상세 보기`}>
                      {a.key_warnings.length > 0 ? `경고 ${a.key_warnings.length}` : "상세"}
                    </Link>
                  </div>
                );
              })}
            </fieldset>
          ))}
        </div>
      ) : (
        <StatePanel
          kind="empty"
          title={`"${query.trim()}"에 맞는 도구가 없습니다`}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={() => setLookupTerm(query.trim())}>
                외부 원장에서 조회
              </button>
              <button type="button" className="btn" onClick={() => setQuery("")}>
                검색 지우기
              </button>
              <button type="button" className="btn" onClick={onSample}>
                예시 스택으로 보기
              </button>
            </>
          }
        >
          추적하는 {autopsies.length}개 도구에는 없습니다. 아래에서 endoflife.date와 OSV.dev를 직접 조회할 수 있습니다.
        </StatePanel>
      )}

      <LiveLedgerVerifier mode="lookup" defaultQuery={lookupTerm} />
    </div>
  );
}
