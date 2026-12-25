"use client";

import { FormEvent, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiMagicIcon, Attachment01Icon, ArrowUp01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { elementsFromMarkdown } from "./element-factory";
import { MarkdownMessage } from "./markdown-message";
import { estimateDiagramHeight, normalizeDiagram, parseDiagramBlocks } from "./diagram-utils";
import { DiagramView } from "./diagram-view";
import { estimateContentHeight, placeElements } from "./page-pagination";
import { getTemplateLayout } from "./template-layout";
import { summarizeElements, useNotebookDoc, type NotebookElement, type NotebookPage } from "./use-notebook-doc";
import { buildAiSelection } from "./ai-selection";
import { ResearchPreviewCard, type ResearchState } from "./research-preview-card";
import { RESEARCH_EVENT_PREFIX, type ResearchEvent, type ResearchSource } from "@/lib/agent/research-types";

type Props = {
  pages: NotebookPage[];
  activePage: number;
  setPages: (pages: NotebookPage[] | ((pages: NotebookPage[]) => NotebookPage[])) => void;
  snapshot: (pages: NotebookPage[]) => void;
  onActivePageChange: (index: number) => void;
  pendingSelection?: { key: number; elements: NotebookElement[] } | null;
};

type Message = { role: "user" | "assistant"; content: string; research?: ResearchState };
const models = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];

function applyResearchEvent(prev: ResearchState | undefined, event: ResearchEvent): ResearchState {
  const base: ResearchState = prev ?? {
    queries: [],
    status: "Researching…",
    active: true,
    sources: [],
  };

  const upsertSource = (list: ResearchSource[], next: ResearchSource): ResearchSource[] => {
    const idx = list.findIndex((item) => item.url === next.url);
    if (idx === -1) return [...list, next];
    const copy = [...list];
    copy[idx] = { ...copy[idx], ...next };
    return copy;
  };

  switch (event.type) {
    case "plan":
      return { ...base, plan: event.text, active: true };
    case "status":
      return { ...base, status: event.text, active: true };
    case "search_start":
      return {
        ...base,
        active: true,
        status: `Searching “${event.query}”…`,
        queries: base.queries.includes(event.query) ? base.queries : [...base.queries, event.query],
      };
    case "search_done": {
      let sources = base.sources;
      for (const s of event.sources) {
        sources = upsertSource(sources, s);
      }
      return {
        ...base,
        active: true,
        sources,
        error: event.error ?? base.error,
        status: event.error
          ? "Search encountered an issue"
          : `Found ${event.sources.length} source${event.sources.length === 1 ? "" : "s"}`,
      };
    }
    case "read_start": {
      const existing = base.sources.find((item) => item.url === event.url);
      const sources = upsertSource(base.sources, {
        title: existing?.title ?? event.url,
        url: event.url,
        snippet: existing?.snippet ?? "",
        content: existing?.content,
        status: "reading",
      });
      return {
        ...base,
        active: true,
        sources,
        status: "Reading source page…",
      };
    }
    case "read_done": {
      const status = event.blocked ? "blocked" : event.error ? "error" : "ok";
      const sources = upsertSource(base.sources, {
        title: event.title || event.url,
        url: event.url,
        snippet: event.snippet,
        content: event.content,
        blocked: event.blocked,
        error: event.error,
        status,
      });
      return {
        ...base,
        active: true,
        sources,
        status: event.blocked ? "Source requires manual access" : "Extracted page notes",
      };
    }
    default:
      return base;
  }
}

function parseResearchStreamBuffer(rawBuffer: string): {
  text: string;
  events: ResearchEvent[];
  remainder: string;
} {
  const events: ResearchEvent[] = [];
  let text = "";
  let cursor = 0;

  while (cursor < rawBuffer.length) {
    const markerIdx = rawBuffer.indexOf(RESEARCH_EVENT_PREFIX, cursor);
    if (markerIdx === -1) {
      // Keep trailing partial prefix if buffer might end mid-marker
      const tailStart = Math.max(cursor, rawBuffer.length - RESEARCH_EVENT_PREFIX.length);
      const maybePartial = rawBuffer.slice(tailStart);
      let partialMatchLen = 0;
      for (let len = maybePartial.length; len > 0; len--) {
        if (RESEARCH_EVENT_PREFIX.startsWith(maybePartial.slice(-len))) {
          partialMatchLen = len;
          break;
        }
      }
      if (partialMatchLen > 0) {
        text += rawBuffer.slice(cursor, rawBuffer.length - partialMatchLen);
        return { text, events, remainder: rawBuffer.slice(rawBuffer.length - partialMatchLen) };
      }
      text += rawBuffer.slice(cursor);
      return { text, events, remainder: "" };
    }

    text += rawBuffer.slice(cursor, markerIdx);
    const newlineIdx = rawBuffer.indexOf("\n", markerIdx);
    if (newlineIdx === -1) {
      return { text, events, remainder: rawBuffer.slice(markerIdx) };
    }

    const jsonStr = rawBuffer.slice(markerIdx + RESEARCH_EVENT_PREFIX.length, newlineIdx).trim();
    if (jsonStr) {
      try {
        events.push(JSON.parse(jsonStr) as ResearchEvent);
      } catch {
        // Ignore malformed event line
      }
    }
    cursor = newlineIdx + 1;
  }

  return { text, events, remainder: "" };
}

const elementTypes = new Set(["text", "sticky", "shape", "code", "table", "equation", "link", "list", "ordered", "checklist", "diagram", "image", "file", "stroke"]);
const elementTypeAliases: Record<string, string> = {
  sticky_note: "sticky",
  stickynote: "sticky",
  note: "sticky",
  text_box: "text",
  textbox: "text",
  heading: "text",
  paragraph: "text",
  bullet_list: "list",
  bullets: "list",
  numbered_list: "ordered",
  todo: "checklist",
  task_list: "checklist",
  math: "equation",
};

function normalizeElementType(value: unknown) {
  const raw = String(value ?? "text").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const mapped = elementTypeAliases[raw] ?? raw;
  return elementTypes.has(mapped) ? mapped : "text";
}

function newId() {
  return crypto.randomUUID();
}

export function AgentPanel({ pages, activePage, setPages, snapshot, onActivePageChange, pendingSelection }: Props) {
  const doc = useNotebookDoc(pages, activePage);
  const pagesRef = useRef(pages);
  useEffect(() => { pagesRef.current = pages; }, [pages]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [mode, setMode] = useState<"reply" | "write">("reply");
  const [model, setModel] = useState("gemini-4-hydrogen");
  const [attachmentText, setAttachmentText] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentError, setAttachmentError] = useState("");
  const [selection, setSelection] = useState<{ text: string; x: number; y: number; width: number; height: number } | null>(null);
  const [previewIds, setPreviewIds] = useState<string[]>([]);
  const [attachedAi, setAttachedAi] = useState<NotebookElement[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!pendingSelection) return;
    setAttachedAi(pendingSelection.elements);
    inputRef.current?.focus();
  }, [pendingSelection]);

  const chips = useMemo(() => {
    const text = doc.summary.toLowerCase();
    if (text.includes("code")) return ["Explain code", "Find bugs", "Add comments", "Refactor ideas"];
    if (text.includes("draw") || text.includes("freehand")) return ["Summarize drawing", "Create diagram", "Add labels", "Explain this"];
    if (!pages[activePage]?.elements.length) return ["Create an outline", "Brainstorm ideas", "Make notes", "Draw diagram"];
    return ["Summarize", "Make notes", "Draw diagram", "Explain"];
  }, [doc.summary, pages, activePage]);

  function commitPlacement(result: { pages: NotebookPage[]; pageIndex: number; created: NotebookElement[] }, working: NotebookPage[]) {
    if (result.pages !== working) setPages(result.pages);
    if (result.created.length) setPreviewIds((current) => [...current, ...result.created.map((element) => element.id)]);
    if (result.pageIndex !== activePage) onActivePageChange(result.pageIndex);
    return result.pages;
  }

  function applyToolCommands(reply: string, working: NotebookPage[]) {
    const match = reply.match(/```tools\s*([\s\S]*?)```/);
    if (!match) return { pages: working, pageIndex: activePage, created: [] as NotebookElement[] };
    try {
      const commands = JSON.parse(match[1]) as { tool: string; arguments: Record<string, unknown> }[];
      let nextPages = working;
      let cursorIndex = activePage;
      const created: NotebookElement[] = [];
      for (const command of commands) {
        if (command.tool === "add_element") {
          const args = command.arguments;
          const template = nextPages[cursorIndex]?.template ?? "Blank";
          const layout = getTemplateLayout(template);
          const type = normalizeElementType(args.type);
          const rawData = (args.data as Record<string, unknown>) ?? {};
          const data = type === "diagram" ? (normalizeDiagram(rawData) as unknown as Record<string, unknown>) : rawData;
          const width = Math.max(40, Number.isFinite(Number(args.width)) ? Number(args.width) : type === "diagram" ? layout.width : 220);
          const providedHeight = Number.isFinite(Number(args.height)) ? Number(args.height) : 0;
          const estimatedHeight = type === "diagram" ? estimateDiagramHeight(data, layout) : (estimateContentHeight(type, data, layout) ?? 0);
          const height = Math.max(24, providedHeight, estimatedHeight);
          const placed = placeElements(nextPages, cursorIndex, [{
            type,
            data,
            x: Number.isFinite(Number(args.x)) ? Number(args.x) : layout.left,
            y: Number.isFinite(Number(args.y)) ? Number(args.y) : layout.top,
            width,
            height,
            preview: true,
          }], newId);
          nextPages = placed.pages;
          cursorIndex = placed.pageIndex;
          created.push(...placed.created);
        } else if (command.tool === "update_element") {
          const id = String(command.arguments.id);
          const patch = command.arguments.patch as Record<string, unknown>;
          nextPages = nextPages.map((page) => ({
            ...page,
            elements: page.elements.map((element) => element.id === id ? {
              ...element,
              ...patch,
              data: { ...element.data, ...((patch.data as Record<string, unknown>) ?? {}) },
            } : element),
          }));
        } else if (command.tool === "create_page") {
          const template = String(command.arguments.template ?? "Blank");
          nextPages = [...nextPages, { id: `page-${crypto.randomUUID()}`, template, elements: [] }];
          cursorIndex = nextPages.length - 1;
        }
      }
      return { pages: nextPages, pageIndex: cursorIndex, created };
    } catch {
      return { pages: working, pageIndex: activePage, created: [] as NotebookElement[] };
    }
  }

  function applyDiagramBlocks(content: string, alreadyPlaced: number, working: NotebookPage[]) {
    const diagrams = parseDiagramBlocks(content);
    if (diagrams.length <= alreadyPlaced) return { pages: working, pageIndex: activePage, placed: alreadyPlaced, created: [] as NotebookElement[] };
    const fresh = diagrams.slice(alreadyPlaced);
    const template = working[activePage]?.template ?? "Blank";
    const layout = getTemplateLayout(template);
    const placed = placeElements(working, activePage, fresh.map((diagram) => ({
      type: "diagram",
      data: diagram as unknown as Record<string, unknown>,
      width: layout.width,
      height: estimateDiagramHeight(diagram, layout),
      preview: true,
    })), newId);
    return { pages: placed.pages, pageIndex: placed.pageIndex, placed: diagrams.length, created: placed.created };
  }

  async function send(messageText = input) {
    const text = messageText.trim();
    if (!text || streaming) return;
    const autoWriteYouTube = /https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(text);
    const shouldWrite = mode === "write" || autoWriteYouTube;
    setInput("");
    setStreaming(true);
    const template = pages[activePage]?.template ?? "Blank";
    const currentDoc = doc.refreshContext();
    const context = JSON.stringify(currentDoc);
    const nextMessages = [...messages, { role: "user" as const, content: text }];
    setMessages([...nextMessages, { role: "assistant", content: "" }]);
    const chunks: string[] = [];
    let appliedTools = false;
    let placedDiagrams = 0;
    let workingPages = pagesRef.current;
    let researchState: ResearchState | undefined;
    let eventBuffer = "";

    const processStreamContent = (content: string) => {
      if (shouldWrite && !appliedTools && /```tools[\s\S]*?```/.test(content)) {
        appliedTools = true;
        const applied = applyToolCommands(content, workingPages);
        workingPages = commitPlacement(applied, workingPages);
      }
      const diagramResult = applyDiagramBlocks(content, placedDiagrams, workingPages);
      if (diagramResult.placed !== placedDiagrams) {
        placedDiagrams = diagramResult.placed;
        workingPages = commitPlacement(diagramResult, workingPages);
      }
    };

    const placeResearchPreview = (markdown: string, currentWorking: NotebookPage[]) => {
      const templateName = currentWorking[activePage]?.template ?? "Blank";
      const layout = getTemplateLayout(templateName);
      const textOnly = markdown
        .replace(/```diagram\s*[\s\S]*?```/g, "")
        .replace(/```tools\s*[\s\S]*?```/g, "")
        .trim();
      const blocks = elementsFromMarkdown(textOnly, templateName, layout.top);
      if (!blocks.length) return currentWorking;
      const placed = placeElements(
        currentWorking,
        activePage,
        blocks.map((block) => ({
          type: block.type,
          data: block.data,
          x: block.x,
          y: block.y,
          width: block.width,
          height: block.height,
          preview: true,
        })),
        newId,
      );
      return commitPlacement(placed, currentWorking);
    };

    try {
      const otherElements = (pagesRef.current[activePage]?.elements ?? []).filter((element) => !attachedAi.some((item) => item.id === element.id));
      const selectionPayload = attachedAi.length ? buildAiSelection(attachedAi, summarizeElements(otherElements)) : undefined;
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages,
          context,
          model,
          mode: shouldWrite ? "write" : mode,
          template,
          maxTurns: 4,
          attachmentText,
          ...(selectionPayload ? { selection: selectionPayload } : {}),
        }),
      });
      if (!response.ok || !response.body) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        const errorText = result?.error || "The agent is unavailable. Please check AI configuration.";
        setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: errorText } : message));
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const rawChunk = decoder.decode(value, { stream: true });
        if (!rawChunk) continue;
        eventBuffer += rawChunk;
        const parsed = parseResearchStreamBuffer(eventBuffer);
        eventBuffer = parsed.remainder;

        if (parsed.events.length) {
          for (const ev of parsed.events) {
            researchState = applyResearchEvent(researchState, ev);
          }
        }
        if (parsed.text) {
          chunks.push(parsed.text);
        }

        const reply = chunks.join("");
        const currentResearch = researchState;
        setMessages((current) =>
          current.map((message, index) =>
            index === current.length - 1
              ? { ...message, content: reply, ...(currentResearch ? { research: currentResearch } : {}) }
              : message,
          ),
        );
        if (parsed.text) processStreamContent(reply);
      }

      const tail = eventBuffer + decoder.decode();
      if (tail) {
        const parsed = parseResearchStreamBuffer(tail);
        for (const ev of parsed.events) {
          researchState = applyResearchEvent(researchState, ev);
        }
        if (parsed.text) chunks.push(parsed.text);
      }

      if (researchState) {
        const readableCount = researchState.sources.filter((s) => s.status === "ok").length;
        researchState = {
          ...researchState,
          active: false,
          status: researchState.error
            ? "Research completed with warnings"
            : readableCount > 0
              ? `Researched ${readableCount} source${readableCount === 1 ? "" : "s"}`
              : "Research complete",
        };
      }

      const reply = chunks.join("");
      const finalResearch = researchState;
      setMessages((current) =>
        current.map((message, index) =>
          index === current.length - 1
            ? { ...message, content: reply, ...(finalResearch ? { research: finalResearch } : {}) }
            : message,
        ),
      );

      if (reply) {
        if (shouldWrite && !appliedTools && /```tools[\s\S]*?```/.test(reply)) {
          appliedTools = true;
          const applied = applyToolCommands(reply, workingPages);
          workingPages = commitPlacement(applied, workingPages);
        }
        const diagramResult = applyDiagramBlocks(reply, placedDiagrams, workingPages);
        if (diagramResult.placed !== placedDiagrams) {
          placedDiagrams = diagramResult.placed;
          workingPages = commitPlacement(diagramResult, workingPages);
        }
        // Automatically preview summarized research findings on the active notebook page (Keep/Discard)
        if (finalResearch && !appliedTools) {
          workingPages = placeResearchPreview(reply, workingPages);
        }
      }
    } catch {
      setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: message.content || "The request failed. Please try again." } : message));
    } finally {
      setStreaming(false);
    }
  }

  async function upload(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setAttachmentError("Choose a file smaller than 5 MB.");
      return;
    }
    setAttachmentName(file.name);
    setAttachmentError("");
    const lower = file.name.toLowerCase();
    if (file.type === "application/pdf" || lower.endsWith(".pdf") || lower.endsWith(".docx")) {
      const form = new FormData();
      form.set("file", file);
      form.set("message", "Extract the uploaded document text.");
      form.set("context", doc.summary);
      form.set("model", model);
      form.set("mode", "reply");
      form.set("extractOnly", "1");
      try {
        const response = await fetch("/api/agent", { method: "POST", body: form });
        const text = await response.text();
        if (!response.ok) throw new Error(text);
        setAttachmentText(text.slice(0, 80000));
      } catch {
        setAttachmentName("");
        setAttachmentText("");
        setAttachmentError("Could not read that file. Try a PDF, DOCX, TXT, Markdown, CSV, or JSON file.");
      }
      return;
    }
    try {
      setAttachmentText((await file.text()).slice(0, 80000));
    } catch {
      setAttachmentName("");
      setAttachmentText("");
      setAttachmentError("Could not read that file. Try a PDF, DOCX, TXT, Markdown, CSV, or JSON file.");
    }
  }

  function addReply(markdown: string) {
    const template = pages[activePage]?.template ?? "Blank";
    const layout = getTemplateLayout(template);
    const textOnly = markdown.replace(/```diagram\s*[\s\S]*?```/g, "").replace(/```tools\s*[\s\S]*?```/g, "");
    const blocks = elementsFromMarkdown(textOnly, template, layout.top);
    if (!blocks.length) return;
    const placed = placeElements(pages, activePage, blocks.map((block) => ({
      type: block.type,
      data: block.data,
      x: block.x,
      y: block.y,
      width: block.width,
      height: block.height,
    })), newId);
    snapshot(placed.pages);
    if (placed.pageIndex !== activePage) onActivePageChange(placed.pageIndex);
  }

  function keepPreview() {
    if (!previewIds.length) return;
    snapshot(pages.map((page) => ({
      ...page,
      elements: page.elements.map((element) => {
        if (!previewIds.includes(element.id)) return element;
        const clean = { ...element } as NotebookElement & { preview?: boolean };
        delete clean.preview;
        return clean;
      }),
    })));
    setPreviewIds([]);
  }

  function discardPreview() {
    if (!previewIds.length) return;
    setPages(pages.map((page) => ({
      ...page,
      elements: page.elements.filter((element) => !previewIds.includes(element.id)),
    })));
    setPreviewIds([]);
  }

  function onSelection(event: MouseEvent<HTMLDivElement>) {
    const selection = window.getSelection();
    if (!selection?.toString().trim()) return;
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const panelRect = event.currentTarget.getBoundingClientRect();
    setSelection({ text: selection.toString(), x: rect.left + rect.width / 2 - panelRect.left, y: rect.bottom - panelRect.top, width: panelRect.width, height: panelRect.height });
  }

  function submit(event: FormEvent) { event.preventDefault(); send(); }

  return (
    <div className="relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-white text-zinc-950 dark:bg-zinc-900 dark:text-zinc-100" onMouseUp={onSelection}>
      <div className="flex items-center gap-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
        <HugeiconsIcon icon={AiMagicIcon} size={19} />
        <span className="font-semibold">AI Agent</span>
        <select value={model} onChange={(event) => setModel(event.target.value)} className="ml-auto max-w-36 min-w-0 rounded-lg border border-zinc-200 bg-transparent px-2 py-1 text-xs dark:border-zinc-700">
          {models.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <div className="flex items-center gap-1 border-b border-zinc-200 p-2 text-xs dark:border-zinc-800">
        <button type="button" onClick={() => setMode("reply")} className={`rounded-lg px-2.5 py-1.5 ${mode === "reply" ? "bg-zinc-950 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>Reply in chat</button>
        <button type="button" onClick={() => setMode("write")} className={`rounded-lg px-2.5 py-1.5 ${mode === "write" ? "bg-zinc-950 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>Write to notebook</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3">
        {messages.length === 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {chips.map((chip) => <button type="button" key={chip} onClick={() => send(chip)} className="rounded-full border border-zinc-200 px-3 py-1.5 text-xs hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800">{chip}</button>)}
          </div>
        )}
        {messages.map((message, index) => {
          const isStreamingMessage = streaming && index === messages.length - 1 && message.role === "assistant";
          const withoutTools = message.content.replace(/```tools[\s\S]*?```/g, "").trim();
          const diagrams = message.role === "assistant" ? parseDiagramBlocks(withoutTools) : [];
          const visibleText = message.role === "assistant" ? withoutTools.replace(/```diagram\s*[\s\S]*?```/g, "").trim() : withoutTools;
          return (
            <div key={index} className={`mb-3 rounded-xl p-3 text-sm ${message.role === "user" ? "ml-8 bg-zinc-100 dark:bg-zinc-800" : "w-full border border-zinc-200 dark:border-zinc-700"}`}>
              {message.role === "assistant" && message.research && (
                <ResearchPreviewCard research={message.research} />
              )}
              {visibleText && (message.role === "assistant" ? <MarkdownMessage content={visibleText} /> : <div className="whitespace-pre-wrap">{visibleText}</div>)}
              {diagrams.map((diagram, diagramIndex) => {
                const mindmap = diagram.layout === "mindmap";
                return (
                  <div key={diagramIndex} className={`overflow-hidden rounded-lg ${mindmap ? "h-72" : "h-56"} ${visibleText || diagramIndex > 0 ? "mt-2" : ""}`}>
                    <DiagramView data={diagram as unknown as Record<string, unknown>} width={340} height={mindmap ? 288 : 224} />
                  </div>
                );
              })}
              {isStreamingMessage && !visibleText && diagrams.length === 0 && !message.research && <p className="text-xs text-zinc-400">Thinking…</p>}
              {message.role === "assistant" && visibleText && !isStreamingMessage && (
                <button type="button" onClick={() => addReply(message.content)} className="mt-3 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-medium">Add to notebook</button>
              )}
            </div>
          );
        })}
        {previewIds.length > 0 && <div className="mt-3 flex gap-2"><button type="button" onClick={keepPreview} className="flex-1 rounded-lg bg-zinc-950 px-2 py-2 text-xs text-white">Keep</button><button type="button" onClick={discardPreview} className="flex-1 rounded-lg border px-2 py-2 text-xs">Discard</button></div>}
      </div>
      {attachedAi.length > 0 && <div className="mx-3 mb-2 flex items-center gap-2 rounded-lg bg-violet-50 px-2 py-1 text-xs text-violet-900 dark:bg-violet-950/50 dark:text-violet-100"><HugeiconsIcon icon={AiMagicIcon} size={14} /><span className="truncate">{attachedAi.length} selected item{attachedAi.length > 1 ? "s" : ""}: {attachedAi.map((element) => element.type === "sticky" || element.type === "text" ? String(element.data.text ?? "").slice(0, 24) : element.type).join(", ").slice(0, 60)}</span><button type="button" className="ml-auto" title="Remove selection" onClick={() => setAttachedAi([])}><HugeiconsIcon icon={Cancel01Icon} size={14} /></button></div>}
      {attachmentName && <div className="mx-3 mb-2 flex items-center gap-2 rounded-lg bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800"><HugeiconsIcon icon={Attachment01Icon} size={14} /><span className="truncate">{attachmentName}</span><button type="button" onClick={() => { setAttachmentName(""); setAttachmentText(""); }}><HugeiconsIcon icon={Cancel01Icon} size={14} /></button></div>}
      {attachmentError && <p role="alert" className="mx-3 mb-2 text-xs text-red-600">{attachmentError}</p>}
      <form onSubmit={submit} className="shrink-0 border-t border-zinc-200 p-3 dark:border-zinc-800">
        <div className="flex items-end gap-2 rounded-xl border border-zinc-200 p-2 dark:border-zinc-700">
          <button type="button" onClick={() => fileRef.current?.click()} className="grid size-8 place-items-center" title="Upload a document (up to 5 MB)"><HugeiconsIcon icon={Attachment01Icon} size={18} /></button>
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md,.csv,.json" hidden onChange={(event) => { if (event.target.files?.[0]) void upload(event.target.files[0]); event.currentTarget.value = ""; }} />
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={attachedAi.length ? "Ask about the selected items…" : "Ask about this page…"}
            rows={2}
            className="min-h-8 flex-1 resize-none bg-transparent text-sm outline-none"
          />
          <button type="submit" className="grid size-8 place-items-center rounded-lg bg-zinc-950 text-white"><HugeiconsIcon icon={ArrowUp01Icon} size={17} /></button>
        </div>
      </form>
      {selection && (
        <div style={{ left: Math.min(Math.max(selection.x, 155), Math.max(155, selection.width - 155)), top: Math.min(Math.max(selection.y, 96), Math.max(96, selection.height - 52)) }} className="absolute z-[70] flex -translate-x-1/2 gap-1 rounded-lg border bg-white p-1 shadow-lg dark:bg-zinc-900">
          <button type="button" onClick={() => { addReply(selection.text); setSelection(null); }} className="px-2 py-1 text-xs">Add selection</button>
          <button type="button" onClick={() => {
            const template = pages[activePage]?.template ?? "Blank";
            const layout = getTemplateLayout(template);
            const placed = placeElements(pages, activePage, [{ type: "sticky", data: { text: selection.text, color: "#fff2a8" }, x: layout.left, y: layout.top, width: 220, height: 150 }], newId);
            snapshot(placed.pages);
            if (placed.pageIndex !== activePage) onActivePageChange(placed.pageIndex);
            setSelection(null);
          }} className="px-2 py-1 text-xs">Add as sticky</button>
          <button type="button" onClick={() => { setInput(`Follow up: ${selection.text}`); setSelection(null); }} className="px-2 py-1 text-xs">Ask follow-up</button>
        </div>
      )}
    </div>
  );
}
