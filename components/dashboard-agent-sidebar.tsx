"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiMagicIcon, ArrowUp01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { BookOpen, CheckCircle2, ExternalLink, Paperclip, X } from "lucide-react";
import { ResearchPreviewCard, type ResearchState } from "@/components/workspace/research-preview-card";
import { RESEARCH_EVENT_PREFIX, type ResearchEvent, type ResearchSource } from "@/lib/agent/research-types";
import { notebookHref } from "@/lib/notebooks/url";

type NotebookOption = {
  id: number;
  name: string;
  template: string;
};

type CreatedNotebookCard = {
  id: number;
  name: string;
  template: string;
};

type DashboardMessage = {
  role: "user" | "assistant";
  content: string;
  attachmentName?: string;
  research?: ResearchState;
  createdNotebook?: CreatedNotebookCard | null;
};

const MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];

const STARTER_CHIPS = [
  "How do I summarize a YouTube video?",
  "Find trending YouTube ideas in web dev",
  "Create a Research notebook for ML",
  "Summarize latest Next.js news",
];

function applyResearchEvent(prev: ResearchState | undefined, event: ResearchEvent): ResearchState {
  const base: ResearchState = prev ?? { queries: [], status: "Researching…", active: true, sources: [] };
  const upsert = (list: ResearchSource[], next: ResearchSource) => {
    const idx = list.findIndex((item) => item.url === next.url);
    if (idx === -1) return [...list, next];
    const copy = [...list];
    copy[idx] = { ...copy[idx], ...next };
    return copy;
  };
  switch (event.type) {
    case "plan": return { ...base, plan: event.text, active: true };
    case "status": return { ...base, status: event.text, active: true };
    case "search_start":
      return {
        ...base,
        active: true,
        status: `Searching “${event.query}”…`,
        queries: base.queries.includes(event.query) ? base.queries : [...base.queries, event.query],
      };
    case "search_done": {
      let sources = base.sources;
      for (const s of event.sources) sources = upsert(sources, s);
      return { ...base, active: true, sources, error: event.error ?? base.error, status: event.error ? "Search issue" : `Found ${event.sources.length} sources` };
    }
    case "read_start": {
      const existing = base.sources.find((item) => item.url === event.url);
      return { ...base, active: true, sources: upsert(base.sources, { title: existing?.title ?? event.url, url: event.url, snippet: existing?.snippet ?? "", content: existing?.content, status: "reading" }), status: "Reading source…" };
    }
    case "read_done":
      return {
        ...base,
        active: true,
        sources: upsert(base.sources, {
          title: event.title || event.url,
          url: event.url,
          snippet: event.snippet,
          content: event.content,
          blocked: event.blocked,
          error: event.error,
          status: event.blocked ? "blocked" : event.error ? "error" : "ok",
        }),
        status: event.blocked ? "Source requires manual access" : "Extracted notes",
      };
    default: return base;
  }
}

function parseResearchStreamBuffer(rawBuffer: string) {
  const events: ResearchEvent[] = [];
  let text = "";
  let cursor = 0;
  while (cursor < rawBuffer.length) {
    const idx = rawBuffer.indexOf(RESEARCH_EVENT_PREFIX, cursor);
    if (idx === -1) {
      const tailStart = Math.max(cursor, rawBuffer.length - RESEARCH_EVENT_PREFIX.length);
      const tail = rawBuffer.slice(tailStart);
      let partial = 0;
      for (let len = tail.length; len > 0; len--) {
        if (RESEARCH_EVENT_PREFIX.startsWith(tail.slice(-len))) { partial = len; break; }
      }
      text += rawBuffer.slice(cursor, rawBuffer.length - partial);
      return { text, events, remainder: partial ? rawBuffer.slice(rawBuffer.length - partial) : "" };
    }
    text += rawBuffer.slice(cursor, idx);
    const nl = rawBuffer.indexOf("\n", idx);
    if (nl === -1) return { text, events, remainder: rawBuffer.slice(idx) };
    const rawJson = rawBuffer.slice(idx + RESEARCH_EVENT_PREFIX.length, nl).trim();
    if (rawJson) {
      try { events.push(JSON.parse(rawJson) as ResearchEvent); } catch {}
    }
    cursor = nl + 1;
  }
  return { text, events, remainder: "" };
}

function parseCreateNotebookBlock(text: string): { name: string; template: string } | null {
  const match = text.match(/```create_notebook\s*([\s\S]*?)```/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as { name?: string; template?: string };
    const name = String(parsed.name ?? "").trim();
    if (!name) return null;
    return { name, template: String(parsed.template ?? "Research").trim() || "Research" };
  } catch {
    return null;
  }
}

export function DashboardAgentSidebar({
  open,
  onClose,
  notebooks,
  onDataChanged,
}: {
  open: boolean;
  onClose: () => void;
  notebooks: NotebookOption[];
  onDataChanged: () => void;
}) {
  const [messages, setMessages] = useState<DashboardMessage[]>([]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState("gemini-4-hydrogen");
  const [streaming, setStreaming] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState("");

  if (!open) return null;

  async function send(messageText = input) {
    const text = messageText.trim();
    const file = attachment;
    if ((!text && !file) || streaming) return;
    const prompt = text || "Please read and summarize the attached file.";
    const userMessage: DashboardMessage = { role: "user", content: prompt, ...(file ? { attachmentName: file.name } : {}) };
    setInput("");
    setAttachment(null);
    setAttachmentError("");
    setStreaming(true);

    const nextMessages = [...messages, userMessage];
    setMessages([...nextMessages, { role: "assistant", content: "" }]);

    const notebookListContext = notebooks.length
      ? notebooks.map((nb) => `- ID ${nb.id}: "${nb.name}" (${nb.template})`).join("\n")
      : "The user has no notebooks yet.";

    const chunks: string[] = [];
    let eventBuffer = "";
    let researchState: ResearchState | undefined;
    let handledCreateNotebook = false;

    try {
      const payload = {
        messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        model,
        mode: "reply",
        surface: "dashboard" as const,
        maxTurns: 4,
        context: `Existing user notebooks:\n${notebookListContext}`,
      };
      let response: Response;
      if (file) {
        const form = new FormData();
        form.set("file", file);
        form.set("messages", JSON.stringify(payload.messages));
        form.set("message", prompt);
        form.set("model", model);
        form.set("mode", "reply");
        form.set("surface", "dashboard");
        form.set("maxTurns", "4");
        form.set("context", payload.context);
        response = await fetch("/api/agent", { method: "POST", body: form });
      } else {
        response = await fetch("/api/agent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok || !response.body) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        setMessages((cur) => cur.map((m, i) => (i === cur.length - 1 ? { ...m, content: result?.error || "AI Agent is unavailable right now." } : m)));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const raw = decoder.decode(value, { stream: true });
        if (!raw) continue;
        eventBuffer += raw;
        const parsed = parseResearchStreamBuffer(eventBuffer);
        eventBuffer = parsed.remainder;
        for (const ev of parsed.events) researchState = applyResearchEvent(researchState, ev);
        if (parsed.text) chunks.push(parsed.text);

        const reply = chunks.join("");
        const currentResearch = researchState;
        setMessages((cur) =>
          cur.map((m, i) =>
            i === cur.length - 1
              ? { ...m, content: reply, ...(currentResearch ? { research: currentResearch } : {}) }
              : m,
          ),
        );
      }

      const tail = eventBuffer + decoder.decode();
      if (tail) {
        const parsed = parseResearchStreamBuffer(tail);
        for (const ev of parsed.events) researchState = applyResearchEvent(researchState, ev);
        if (parsed.text) chunks.push(parsed.text);
      }

      if (researchState) {
        const okCount = researchState.sources.filter((s) => s.status === "ok").length;
        researchState = { ...researchState, active: false, status: okCount ? `Researched ${okCount} source${okCount === 1 ? "" : "s"}` : "Research complete" };
      }

      const reply = chunks.join("");
      let createdNotebook: CreatedNotebookCard | null = null;

      const createSpec = parseCreateNotebookBlock(reply);
      if (createSpec && !handledCreateNotebook) {
        handledCreateNotebook = true;
        try {
          const res = await fetch("/api/notebooks", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: createSpec.name, template: createSpec.template, coverUrl: "preset:sage" }),
          });
          if (res.ok) {
            const data = (await res.json()) as { notebook?: CreatedNotebookCard };
            if (data.notebook) {
              createdNotebook = data.notebook;
              onDataChanged();
            }
          }
        } catch {}
      }

      const finalResearch = researchState;
      setMessages((cur) =>
        cur.map((m, i) =>
          i === cur.length - 1
            ? {
                ...m,
                content: reply,
                ...(finalResearch ? { research: finalResearch } : {}),
                ...(createdNotebook ? { createdNotebook } : {}),
              }
            : m,
        ),
      );
    } catch {
      setMessages((cur) => cur.map((m, i) => (i === cur.length - 1 ? { ...m, content: m.content || "The request failed. Please try again." } : m)));
    } finally {
      setStreaming(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  function chooseAttachment(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setAttachmentError("Choose a file smaller than 5 MB.");
      return;
    }
    setAttachment(file);
    setAttachmentError("");
  }

  return (
    <aside
      aria-label="Dashboard AI Agent sidebar"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l border-zinc-200 bg-white shadow-2xl"
    >
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-zinc-950 text-[#c7f36a]">
          <HugeiconsIcon icon={AiMagicIcon} size={17} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-zinc-950">AI Agent</p>
          <p className="truncate text-[11px] text-zinc-500">Research, notebooks &amp; YouTube notes</p>
        </div>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="ml-auto max-w-[130px] rounded-lg border border-zinc-200 bg-transparent px-2 py-1 text-[11px]"
        >
          {MODELS.map((m) => <option key={m}>{m}</option>)}
        </select>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Agent"
          className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100"
        >
          <HugeiconsIcon icon={Cancel01Icon} size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {messages.length === 0 && (
          <div className="mb-4 rounded-xl border border-zinc-200 bg-[#f7f8f4] p-3.5">
            <p className="text-xs font-semibold text-zinc-900">What would you like to automate or research?</p>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
              Ask me to create a notebook, research a topic, or paste a YouTube link to write a video summary onto your page.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STARTER_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void send(chip)}
                  className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition hover:border-zinc-400"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => {
          const isStreamingMsg = streaming && index === messages.length - 1 && message.role === "assistant";
          const visibleText =
            message.role === "assistant"
              ? message.content
                  .replace(/```create_notebook\s*[\s\S]*?```/g, "")
                  .trim()
              : message.content;

          return (
            <div
              key={index}
              className={`mb-3 rounded-xl p-3 text-sm ${
                message.role === "user"
                  ? "ml-8 bg-zinc-100 text-zinc-900"
                  : "mr-2 border border-zinc-200 bg-white text-zinc-900"
              }`}
            >
              {message.role === "assistant" && message.research && (
                <ResearchPreviewCard research={message.research} />
              )}
              {visibleText && <div className="whitespace-pre-wrap text-[13px] leading-relaxed">{visibleText}</div>}
              {message.attachmentName && (
                <div className="mt-2 flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-500">
                  <Paperclip className="size-3 shrink-0" />
                  <span className="truncate">{message.attachmentName}</span>
                </div>
              )}
              {isStreamingMsg && !visibleText && !message.research && (
                <p className="text-xs text-zinc-400">Thinking…</p>
              )}

              {message.createdNotebook && (
                <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-emerald-950">{message.createdNotebook.name}</p>
                    <p className="text-[11px] text-emerald-800">{message.createdNotebook.template} notebook created</p>
                  </div>
                  <Link
                    href={notebookHref(message.createdNotebook)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-zinc-950 px-2.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                  >
                    <BookOpen className="size-3" />
                    Open
                    <ExternalLink className="size-2.5" />
                  </Link>
                </div>
              )}

            </div>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 border-t border-zinc-200 p-3">
        {attachment && (
          <div className="mb-2 flex min-w-0 items-center gap-2 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs text-zinc-700">
            <Paperclip className="size-3.5 shrink-0" />
            <span className="truncate">{attachment.name}</span>
            <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment" className="ml-auto grid size-5 shrink-0 place-items-center rounded hover:bg-zinc-200">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        {attachmentError && <p role="alert" className="mb-2 text-xs text-red-600">{attachmentError}</p>}
        <div className="flex items-end gap-2 rounded-xl border border-zinc-200 bg-white p-2 focus-within:border-zinc-400">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder="Schedule a task, create a notebook, or search the web…"
            rows={2}
            className="min-h-8 flex-1 resize-none bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach a file"
            title="Attach a file (up to 5 MB)"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
          >
            <Paperclip className="size-4" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.csv,.json"
            className="hidden"
            onChange={(event) => {
              chooseAttachment(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <button
            type="submit"
            disabled={streaming || (!input.trim() && !attachment)}
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-950 text-white transition hover:bg-zinc-800 disabled:opacity-40"
          >
            <HugeiconsIcon icon={ArrowUp01Icon} size={17} />
          </button>
        </div>
      </form>
    </aside>
  );
}
