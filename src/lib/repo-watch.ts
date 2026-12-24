"use client";

/** Repositories saved in this browser, with the numbers seen last time so changes can be shown. */

const KEY = "stack-autopsy-repos-v1";
const EVENT = "stack-autopsy-repos-change";
const MAX = 20;

export interface WatchedRepo {
  repo: string;
  slugs: string[];
  warnings: number;
  week: string;
  /** YYYY-MM-DD */
  savedAt: string;
}

function isWatchedRepo(x: unknown): x is WatchedRepo {
  const r = x as WatchedRepo;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.repo === "string" &&
    Array.isArray(r.slugs) &&
    typeof r.warnings === "number" &&
    typeof r.week === "string" &&
    typeof r.savedAt === "string"
  );
}

export function readRepos(): WatchedRepo[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isWatchedRepo) : [];
  } catch {
    return [];
  }
}

function write(list: WatchedRepo[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVENT));
    return true;
  } catch {
    // storage disabled or full
    return false;
  }
}

/** Newest first. Returns false when the browser refused to store it. */
export function saveRepo(entry: WatchedRepo): boolean {
  const rest = readRepos().filter((r) => r.repo.toLowerCase() !== entry.repo.toLowerCase());
  return write([entry, ...rest].slice(0, MAX));
}

export function removeRepo(repo: string): boolean {
  return write(readRepos().filter((r) => r.repo !== repo));
}

export function subscribeRepos(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
