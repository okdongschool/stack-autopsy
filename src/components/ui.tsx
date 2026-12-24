"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/* ---------- icons: 16px strokes only ---------- */

const PATHS = {
  copy: "M5.5 5.5V3h7.5v7.5h-2.5M3 5.5h7.5V13H3z",
  download: "M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13h10",
  check: "M3.2 8.6 6.4 11.8 12.8 4.6",
  search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.4 10.4l3.1 3.1",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d={PATHS[name]} strokeLinecap="square" />
    </svg>
  );
}

/* ---------- copy / download ---------- */

export function CopyButton({
  text,
  label,
  primary = false,
}: {
  text: string | (() => string);
  label: string;
  primary?: boolean;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      setState("done");
    } catch {
      setState("failed");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2600);
  }

  return (
    <button type="button" className={primary ? "btn btn-primary" : "btn"} onClick={copy}>
      <Icon name={state === "done" ? "check" : "copy"} />
      <span aria-live="polite">
        {state === "done" ? "복사했습니다" : state === "failed" ? "복사가 막혔습니다. 직접 선택해 주세요" : label}
      </span>
    </button>
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function DownloadButton({
  content,
  filename,
  mime,
  label,
}: {
  content: string | (() => string);
  filename: string;
  mime: string;
  label: string;
}) {
  return (
    <button
      type="button"
      className="btn"
      onClick={() =>
        downloadBlob(
          new Blob([typeof content === "function" ? content() : content], { type: `${mime};charset=utf-8` }),
          filename
        )
      }
    >
      <Icon name="download" />
      {label}
    </button>
  );
}

/* ---------- tabs ---------- */

export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
  label,
  idPrefix,
  className = "tabs",
}: {
  tabs: Array<{ key: K; label: string }>;
  active: K;
  onChange: (key: K) => void;
  label: string;
  idPrefix: string;
  className?: string;
}) {
  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.key === active);
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onChange(next.key);
    document.getElementById(`${idPrefix}-tab-${next.key}`)?.focus();
  }
  return (
    <div className={className} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.key}
          id={`${idPrefix}-tab-${t.key}`}
          type="button"
          role="tab"
          aria-selected={t.key === active}
          aria-controls={`${idPrefix}-panel`}
          tabIndex={t.key === active ? 0 : -1}
          className="tab"
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- loading / slow / error / empty ---------- */

export type PanelKind = "loading" | "slow" | "error" | "empty";

/** One look and one ARIA contract for every waiting, failing or empty moment. */
export function StatePanel({
  kind,
  title,
  children,
  actions,
}: {
  kind: PanelKind;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      className={`state state-${kind}`}
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "error" ? "assertive" : "polite"}
      aria-busy={kind === "loading" || kind === "slow" ? true : undefined}
    >
      <div className="state-body">
        {kind === "loading" || kind === "slow" ? <span className="spinner" aria-hidden="true" /> : null}
        <div>
          <strong className="state-title">{title}</strong>
          {children ? <div className="state-detail">{children}</div> : null}
        </div>
      </div>
      {actions ? <div className="state-actions">{actions}</div> : null}
    </div>
  );
}
