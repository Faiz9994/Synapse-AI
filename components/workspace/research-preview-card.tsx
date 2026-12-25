"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Maximize2,
  Search,
  Sparkles,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ResearchSource } from "@/lib/agent/research-types";
import { isSafeHttpUrl } from "@/lib/url-safety-client";

export type ResearchState = {
  plan?: string;
  queries: string[];
  status: string;
  active: boolean;
  sources: ResearchSource[];
  error?: string;
};

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function ResearchPreviewCard({ research }: { research: ResearchState }) {
  const [expanded, setExpanded] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);
  const [copied, setCopied] = useState(false);

  const visibleSources = showAllSources ? research.sources : research.sources.slice(0, 3);
  const hasSources = research.sources.length > 0;
  const blockedCount = research.sources.filter((s) => s.blocked || s.status === "blocked").length;

  function buildFullNotesMarkdown() {
    const lines: string[] = [];
    if (research.queries.length) {
      lines.push(`# Web Research: ${research.queries.join(" · ")}`, "");
    } else {
      lines.push("# Web Research Notes", "");
    }
    if (research.plan) {
      lines.push(`> Plan: ${research.plan}`, "");
    }
    for (const source of research.sources) {
      lines.push(`## [${source.title}](${source.url})`);
      if (source.blocked) {
        lines.push(`*Blocked / login or CAPTCHA required — open manually: ${source.url}*`, "");
      } else if (source.error) {
        lines.push(`*Error: ${source.error}*`, "");
      } else if (source.content) {
        lines.push(source.content, "");
      } else if (source.snippet) {
        lines.push(source.snippet, "");
      }
    }
    return lines.join("\n").trim();
  }

  function handleCopyAll() {
    const md = buildFullNotesMarkdown();
    navigator.clipboard.writeText(md).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }).catch(() => undefined);
  }

  function handleOpenSources() {
    if (!hasSources) return;
    setShowAllSources(true);
    // Open the top readable source in a new tab on explicit user click
    const primary = research.sources.find((s) => !s.blocked && s.status !== "error") ?? research.sources[0];
    if (primary?.url) {
      window.open(primary.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-blue-200/80 bg-gradient-to-b from-blue-50/70 to-white text-xs shadow-sm dark:border-blue-900/60 dark:from-blue-950/30 dark:to-zinc-900">
      {/* Header status bar */}
      <div className="flex items-center gap-2 border-b border-blue-100/90 px-3 py-2 dark:border-blue-900/40">
        {research.active ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
        ) : research.error ? (
          <AlertTriangle className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        ) : (
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
        <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
          {research.status || (research.active ? "Researching the web…" : "Research complete")}
        </span>
        <span className="ml-auto shrink-0 rounded-full bg-blue-100/80 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
          Jina Reader
        </span>
      </div>

      {/* Agent plan */}
      {research.plan && (
        <div className="flex items-start gap-1.5 border-b border-blue-100/70 bg-white/60 px-3 py-1.5 text-[11px] text-zinc-600 dark:border-blue-900/30 dark:bg-zinc-900/40 dark:text-zinc-400">
          <Sparkles className="mt-0.5 size-3 shrink-0 text-violet-500" />
          <span className="leading-snug">{research.plan}</span>
        </div>
      )}

      {/* Search queries */}
      {research.queries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
          {research.queries.map((query, idx) => (
            <span
              key={`${query}-${idx}`}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <Search className="size-3 text-zinc-400" />
              <span className="max-w-[200px] truncate">{query}</span>
            </span>
          ))}
        </div>
      )}

      {/* Error notice */}
      {research.error && (
        <div className="mx-3 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          {research.error}
        </div>
      )}

      {/* Sources & snippets */}
      {hasSources && (
        <div className="space-y-1.5 p-2.5">
          {visibleSources.map((source) => {
            const isReading = source.status === "reading";
            const isBlocked = source.blocked || source.status === "blocked";
            const isError = source.status === "error";
            return (
              <div
                key={source.url}
                className="rounded-lg border border-zinc-200/80 bg-white/90 p-2 transition hover:border-blue-300 dark:border-zinc-700/80 dark:bg-zinc-800/70 dark:hover:border-blue-700"
              >
                <div className="flex items-start gap-2">
                  <Globe className="mt-0.5 size-3.5 shrink-0 text-zinc-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isSafeHttpUrl(source.url) ? <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {source.title || domainFromUrl(source.url)}
                      </a> : <span className="truncate font-semibold">{source.title || "Unavailable source"}</span>}
                      <ExternalLink className="size-2.5 shrink-0 text-zinc-400" />
                      <span
                        className={`ml-auto shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                          isReading
                            ? "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300"
                            : isBlocked
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300"
                              : isError
                                ? "bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300"
                                : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                        }`}
                      >
                        {isReading ? "Reading" : isBlocked ? "Open manually" : isError ? "Error" : "Read"}
                      </span>
                    </div>
                    <p className="truncate text-[10px] text-zinc-400">{domainFromUrl(source.url)}</p>
                    {source.snippet && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                        {source.snippet}
                      </p>
                    )}
                    {source.error && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                        {source.error}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {research.sources.length > 3 && !showAllSources && (
            <button
              type="button"
              onClick={() => setShowAllSources(true)}
              className="w-full rounded-md py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
            >
              Show {research.sources.length - 3} more source{research.sources.length - 3 > 1 ? "s" : ""}
            </button>
          )}
        </div>
      )}

      {/* Action bar below preview card */}
      <div className="flex items-center gap-2 border-t border-zinc-200/70 bg-zinc-50/70 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
        <button
          type="button"
          onClick={handleOpenSources}
          disabled={!hasSources}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <ExternalLink className="size-3" />
          Open Sources{hasSources ? ` (${research.sources.length})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          disabled={!hasSources && !research.plan}
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-zinc-900 px-2.5 text-[11px] font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-45 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Maximize2 className="size-3" />
          Expand
        </button>
        {blockedCount > 0 && (
          <span className="ml-auto text-[10px] font-medium text-amber-700 dark:text-amber-400">
            {blockedCount} blocked
          </span>
        )}
      </div>

      {/* Full-view dialog for complete extracted Markdown research notes */}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex max-h-[85vh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-4 pr-6">
              <div>
                <DialogTitle className="text-base font-semibold">
                  Research Notes
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500">
                  {research.queries.length
                    ? `Extracted via Jina Reader for: ${research.queries.join(" · ")}`
                    : "Full extracted Markdown notes from web sources"}
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy Markdown"}
              </button>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {research.plan && (
              <div className="rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2 text-xs text-violet-900 dark:border-violet-800/50 dark:bg-violet-950/30 dark:text-violet-200">
                <span className="font-semibold">Plan: </span>
                {research.plan}
              </div>
            )}

            {research.sources.map((source) => (
              <article
                key={source.url}
                className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {isSafeHttpUrl(source.url) ? <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      <span className="truncate">{source.title || domainFromUrl(source.url)}</span>
                      <ExternalLink className="size-3.5 shrink-0" />
                    </a> : <span className="text-sm font-semibold">Unavailable source</span>}
                    <p className="truncate text-[11px] text-zinc-400">{source.url}</p>
                  </div>
                  {(source.blocked || source.status === "blocked") && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                      Open manually
                    </span>
                  )}
                </div>

                {source.error && (
                  <p className="mb-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    {source.error}
                  </p>
                )}

                {(source.content || source.snippet) ? (
                  <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 font-sans text-xs leading-relaxed text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    {source.content || source.snippet}
                  </pre>
                ) : !source.error ? (
                  <p className="text-xs italic text-zinc-400">No text content extracted.</p>
                ) : null}
              </article>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
