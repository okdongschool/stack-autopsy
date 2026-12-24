/**
 * src/lib/github-repo.ts
 * Reads one public repository from the browser. Uses at most three GitHub API calls
 * (anonymous quota is 60 per hour); file bodies come from raw.githubusercontent.com,
 * which does not count against that quota.
 */
import {
  DEFAULT_SLOW_THRESHOLD_MS,
  DEFAULT_TIMEOUT_MS,
  LiveFetchError,
  fetchWithDiagnostics,
} from "./live-fetch";
import { MANIFEST_PATHS, type ManifestFile } from "./manifest-parse";

export interface RepoRef {
  owner: string;
  repo: string;
}

export interface RepoSnapshot {
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  archived: boolean;
  pushedAt: string | null;
  license: string | null;
  files: ManifestFile[];
  /** Root entry names, plus `.github/workflows` when workflow files exist */
  rootEntries: string[];
  /** Files that exist but could not be downloaded */
  failedFiles: string[];
}

const NAME = /^[A-Za-z0-9._-]+$/;

/** Accepts `owner/repo`, a github.com URL (with any trailing path), or an SSH remote. */
export function parseRepoInput(input: string): RepoRef | null {
  let s = input.trim();
  if (!s) return null;
  const ssh = s.match(/^git@github\.com:(.+)$/i);
  if (ssh) s = ssh[1];
  else if (/^(https?:\/\/)?(www\.)?github\.com\//i.test(s)) s = s.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "");
  else if (/^https?:\/\//i.test(s)) return null;
  const [owner, rawRepo, ...rest] = s.split(/[?#]/)[0].split("/").filter(Boolean);
  if (!owner || !rawRepo) return null;
  // Bare `a/b/c` is not a repository; a full URL may carry /tree/main/...
  if (rest.length > 0 && !/github\.com/i.test(input)) return null;
  const repo = rawRepo.replace(/\.git$/i, "");
  if (!NAME.test(owner) || !NAME.test(repo) || /^\.+$/.test(repo) || owner.length > 39 || repo.length > 100) return null;
  return { owner, repo };
}

interface RepoResponse {
  full_name: string;
  html_url: string;
  default_branch: string;
  archived: boolean;
  pushed_at: string | null;
  license: { spdx_id: string | null } | null;
}

interface ContentEntry {
  name: string;
  path: string;
  type: "file" | "dir" | "symlink" | "submodule";
  size: number;
  download_url: string | null;
}

const MAX_FILE_BYTES = 400_000;

export async function fetchRepoSnapshot(
  ref: RepoRef,
  opts: {
    signal?: AbortSignal;
    onSlow?: () => void;
    slowThresholdMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<RepoSnapshot> {
  const started = Date.now();
  const slowMs = opts.slowThresholdMs ?? DEFAULT_SLOW_THRESHOLD_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let slowReported = false;
  const onSlow = () => {
    if (slowReported) return;
    slowReported = true;
    opts.onSlow?.();
  };
  // Every step shares one budget, so the user never waits longer than timeoutMs in total.
  const shared = () => {
    const elapsed = Date.now() - started;
    return {
      signal: opts.signal,
      fetchImpl: opts.fetchImpl,
      onSlow: slowReported ? undefined : onSlow,
      slowThresholdMs: Math.max(0, slowMs - elapsed),
      timeoutMs: Math.max(1, timeoutMs - elapsed),
    };
  };

  const api = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  const headers = { Accept: "application/vnd.github+json" };

  const meta = await fetchWithDiagnostics<RepoResponse>(api, { ...shared(), headers });

  let root: ContentEntry[] = [];
  try {
    const listing = await fetchWithDiagnostics<ContentEntry[]>(`${api}/contents/`, { ...shared(), headers });
    root = Array.isArray(listing) ? listing : [];
  } catch (err) {
    // A repository without commits answers 404 here. That is an empty result, not a failure.
    if (!(err instanceof LiveFetchError && err.kind === "not_found")) throw err;
  }

  const wanted = new Map(MANIFEST_PATHS.map((p) => [p.toLowerCase(), p as string]));
  const targets = root.filter(
    (e) => e.type === "file" && e.download_url && wanted.has(e.name.toLowerCase()) && e.size <= MAX_FILE_BYTES
  );

  const failedFiles: string[] = [];
  const failures: LiveFetchError[] = [];
  const filesPromise = Promise.all(
    targets.map(async (e): Promise<ManifestFile | null> => {
      try {
        const content = await fetchWithDiagnostics<string>(e.download_url!, { ...shared(), parse: "text" });
        return { path: e.path, content };
      } catch (err) {
        if (err instanceof LiveFetchError) {
          if (err.kind === "aborted") throw err;
          failures.push(err);
        }
        failedFiles.push(e.path);
        return null;
      }
    })
  );
  const workflowsPromise = root.some((e) => e.type === "dir" && e.name === ".github")
    ? fetchWithDiagnostics<ContentEntry[]>(`${api}/contents/.github/workflows`, { ...shared(), headers })
        .then((list) => Array.isArray(list) && list.some((f) => /\.ya?ml$/.test(f.name)))
        .catch((err) => {
          if (err instanceof LiveFetchError && err.kind === "aborted") throw err;
          return false;
        })
    : Promise.resolve(false);

  const [loaded, hasWorkflows] = await Promise.all([filesPromise, workflowsPromise]);
  const files = loaded.filter((f): f is ManifestFile => f !== null);
  // Every file failed: say so instead of pretending the repository is empty.
  if (targets.length > 0 && files.length === 0 && failures[0]) throw failures[0];

  return {
    fullName: meta.full_name,
    htmlUrl: meta.html_url,
    defaultBranch: meta.default_branch,
    archived: Boolean(meta.archived),
    pushedAt: meta.pushed_at ? meta.pushed_at.slice(0, 10) : null,
    license: meta.license?.spdx_id ?? null,
    files,
    rootEntries: [...root.map((e) => e.name), ...(hasWorkflows ? [".github/workflows"] : [])],
    failedFiles,
  };
}
