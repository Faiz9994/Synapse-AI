import { NextRequest } from "next/server";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { buildSkillsPrompt } from "@/lib/agent/skills";
import { summarizeYoutube } from "@/lib/youtube";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  RESEARCH_EVENT_PREFIX,
  createResearchCache,
  type ResearchEvent,
} from "@/lib/agent/jina";

export const runtime = "nodejs";

const DEFAULT_MODEL = "gemini-4-hydrogen";
const FALLBACK_MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
const DEFAULT_MAX_TURNS = 4;
const HARD_MAX_TURNS = 5;

const RESEARCH_TOOLS = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the live web using Jina Reader (s.jina.ai) to retrieve the top 5 up-to-date results with titles, URLs, snippets, and clean Markdown content. Use this whenever the user asks for latest news, current facts, docs, releases, benchmarks, or web research.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Focused search query (e.g. 'Next.js 16 release notes').",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_url",
      description:
        "Read and extract clean Markdown from a webpage or PDF URL using Jina Reader (r.jina.ai). Read-only: cannot log in, click, fill forms, or solve CAPTCHAs. If blocked, notify the user with the clickable link so they can open it manually.",
      parameters: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "Full http:// or https:// URL to read.",
          },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "summarize_youtube",
      description: "Fetch a YouTube video's captions and generate structured video notes with key takeaways, timestamped chapters, and a recap. Use this whenever a user provides a YouTube video URL.",
      parameters: {
        type: "object",
        properties: { url: { type: "string", description: "Full YouTube video URL." } },
        required: ["url"],
      },
    },
  },
];

type AccumulatedToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

function readErrorMessage(raw: string) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    const data = Array.isArray(parsed) ? parsed[0] : parsed;
    return String(data?.error?.message ?? data?.error ?? data?.message ?? "").slice(0, 300);
  } catch {
    return raw.slice(0, 300);
  }
}

function templateGuidance(raw: string) {
  const value = raw.toLowerCase();
  if (value.includes("cornell")) return "Use Cornell notes format: a short title, then Cue questions on the left and detailed Notes on the right. In write mode put cue text at x 30 width 138 and notes at x 192 width 286.";
  if (value.includes("lined")) return "Keep lines short so they fit the ruled lines (about 55 characters per line). Use short paragraphs and lists.";
  if (value.includes("grid")) return "Use compact bullet points and short lines that fit the 18px square grid rows.";
  if (value.includes("dotted")) return "Use concise bullet points and short paragraphs that fit the dot grid rows.";
  if (value.includes("planner") || value.includes("planning") || value.includes("daily") || value.includes("weekly") || value.includes("monthly")) return "Start with a clear title, then organize the content into short sections and list items for the planner layout.";
  if (value.includes("study") || value.includes("research") || value.includes("technical") || value.includes("notes")) return "Use structured headings, short notes, and bullet lists.";
  if (value.includes("brainstorm") || value.includes("idea") || value.includes("journal") || value.includes("content")) return "Use headings with short bullet points and ideas.";
  return "Use clear headings and short sections.";
}

type SelectionInput = {
  text?: string;
  files?: { name?: string; url?: string }[];
  images?: { name?: string; url?: string }[];
};

type SelectionImagePart = { type: "image_url"; image_url: { url: string } };

async function loadSelection(selection: SelectionInput | undefined, origin: string) {
  const text = String(selection?.text ?? "").slice(0, 20000);
  const fileParts: string[] = [];
  let total = 0;
  for (const file of selection?.files ?? []) {
    const url = String(file.url ?? "");
    const name = String(file.name ?? "document");
    if (!url || total >= 30000 || (!/^https?:\/\//i.test(url) && !url.startsWith("/"))) continue;
    try {
      const response = await fetch(url.startsWith("/") ? `${origin}${url}` : url);
      if (!response.ok) continue;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > 15 * 1024 * 1024) { fileParts.push(`[The file "${name}" is too large to read.]`); continue; }
      let content = "";
      if (name.toLowerCase().endsWith(".pdf")) {
        const parser = new PDFParse({ data: new Uint8Array(buffer) });
        content = (await parser.getText()).text;
        await parser.destroy();
      } else if (name.toLowerCase().endsWith(".docx")) {
        content = (await mammoth.extractRawText({ buffer })).value;
      } else {
        content = buffer.toString("utf8");
      }
      content = content.trim().slice(0, 30000 - total);
      total += content.length;
      if (content) fileParts.push(`Document "${name}":\n${content}`);
    } catch {
      fileParts.push(`[The file "${name}" could not be read.]`);
    }
  }
  const imageParts: SelectionImagePart[] = [];
  for (const image of selection?.images ?? []) {
    const url = String(image.url ?? "");
    if (!url || imageParts.length >= 4) continue;
    try {
      if (url.startsWith("data:image/")) { imageParts.push({ type: "image_url", image_url: { url } }); continue; }
      if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) continue;
      const response = await fetch(url.startsWith("/") ? `${origin}${url}` : url);
      if (!response.ok) continue;
      const kind = response.headers.get("content-type") ?? "image/png";
      if (!kind.startsWith("image/")) continue;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > 6 * 1024 * 1024) continue;
      imageParts.push({ type: "image_url", image_url: { url: `data:${kind};base64,${buffer.toString("base64")}` } });
    } catch {}
  }
  return { text, fileText: fileParts.join("\n\n"), imageParts };
}

function encodeResearchEvent(event: ResearchEvent): string {
  return `\n${RESEARCH_EVENT_PREFIX}${JSON.stringify(event)}\n`;
}

function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function openUpstreamStream(
  baseUrl: string,
  apiKey: string,
  candidates: string[],
  messages: { role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string }[],
  useTools: boolean,
  forceYoutubeSummary = false,
): Promise<{ body: ReadableStream<Uint8Array> | null; status: number; message: string; toolsRejected: boolean }> {
  let failureStatus = 502;
  let failureMessage = "";
  let toolsRejected = false;

  for (const candidate of candidates) {
    const payload: Record<string, unknown> = {
      model: candidate,
      stream: true,
      messages,
    };
    if (useTools) {
      payload.tools = RESEARCH_TOOLS;
      payload.tool_choice = forceYoutubeSummary
        ? { type: "function", function: { name: "summarize_youtube" } }
        : "auto";
    }

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
    });

    if (upstream.ok && upstream.body) {
      return { body: upstream.body, status: 200, message: "", toolsRejected: false };
    }

    const raw = await upstream.text().catch(() => "");
    failureStatus = upstream.status;
    failureMessage = readErrorMessage(raw);
    if (useTools && (upstream.status === 400 || upstream.status === 422) && /tool|function/i.test(raw)) {
      toolsRejected = true;
      break;
    }
    const retryable = upstream.status === 503 || upstream.status === 429 || /UNAVAILABLE|overloaded|high demand/i.test(raw);
    if (!retryable) break;
  }

  return { body: null, status: failureStatus, message: failureMessage, toolsRejected };
}

async function readCompletionStream(
  body: ReadableStream<Uint8Array>,
  onText: (delta: string) => void,
): Promise<{ content: string; toolCalls: AccumulatedToolCall[] }> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let buffer = "";
  let content = "";
  const toolCallMap = new Map<number, AccumulatedToolCall>();

  const processBlock = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") return;
    try {
      const json = JSON.parse(data) as {
        choices?: Array<{
          delta?: {
            content?: string;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              type?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
          message?: {
            content?: string;
          };
        }>;
      };
      const delta = json.choices?.[0]?.delta;
      const textChunk = delta?.content ?? json.choices?.[0]?.message?.content ?? "";
      if (typeof textChunk === "string" && textChunk) {
        content += textChunk;
        onText(textChunk);
      }

      if (Array.isArray(delta?.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = typeof tc.index === "number" ? tc.index : 0;
          const existing = toolCallMap.get(idx) ?? {
            id: tc.id || `call_${idx}_${Date.now()}`,
            type: "function" as const,
            function: { name: "", arguments: "" },
          };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.function.name += tc.function.name;
          if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
          toolCallMap.set(idx, existing);
        }
      }
    } catch {}
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? "";
    for (const block of blocks) processBlock(block);
  }
  buffer += decoder.decode();
  if (buffer.trim()) processBlock(buffer);

  const toolCalls = Array.from(toolCallMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([, call]) => call)
    .filter((call) => Boolean(call.function.name));

  return { content, toolCalls };
}

export async function POST(request: NextRequest) {
  let identity;
  try {
    identity = await getAuthenticatedUser();
  } catch {
    return Response.json({ error: "Authentication is temporarily unavailable." }, { status: 503 });
  }
  if (!identity) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const limit = checkRateLimit(`agent:user:${identity.user.id}`, 20, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);

  let body: {
    messages?: { role: string; content: string }[];
    context?: string;
    model?: string;
    mode?: string;
    template?: string;
    quick?: boolean;
    maxTurns?: number;
    surface?: "notebook" | "dashboard";
    selection?: SelectionInput;
    attachmentText?: string;
  } = {};
  let attachmentText = "";

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    const extractOnly = form.get("extractOnly") === "1";
    let messages: { role: string; content: string }[] = [];
    const rawMessages = form.get("messages");
    if (typeof rawMessages === "string") {
      try {
        const parsed = JSON.parse(rawMessages) as unknown;
        if (Array.isArray(parsed)) {
          messages = parsed.filter((message): message is { role: string; content: string } =>
            Boolean(message && typeof message === "object" &&
              ((message as { role?: unknown }).role === "user" || (message as { role?: unknown }).role === "assistant") &&
              typeof (message as { content?: unknown }).content === "string"),
          );
        }
      } catch {
        messages = [];
      }
    }
    const message = String(form.get("message") ?? "");
    body = {
      messages: messages.length ? messages : [{ role: "user", content: message }],
      context: String(form.get("context") ?? ""),
      model: String(form.get("model") ?? process.env.AI_DEFAULT_MODEL ?? DEFAULT_MODEL),
      mode: String(form.get("mode") ?? "reply"),
      template: String(form.get("template") ?? ""),
      surface: form.get("surface") === "dashboard" ? "dashboard" : "notebook",
      maxTurns: Number(form.get("maxTurns") ?? DEFAULT_MAX_TURNS),
    };
    if (file instanceof File) {
      if (file.size > 5 * 1024 * 1024) return Response.json({ error: "Maximum upload size is 5 MB." }, { status: 413 });
      const buffer = Buffer.from(await file.arrayBuffer());
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const parser = new PDFParse({ data: new Uint8Array(buffer) });
        attachmentText = (await parser.getText()).text;
        await parser.destroy();
      } else if (file.name.toLowerCase().endsWith(".docx") || file.type.includes("word")) {
        attachmentText = (await mammoth.extractRawText({ buffer })).value;
      } else {
        attachmentText = buffer.toString("utf8");
      }
    }
    if (extractOnly) {
      return new Response(attachmentText.slice(0, 80000), { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
  } else {
    body = await request.json().catch(() => ({}));
  }
  attachmentText ||= String(body.attachmentText ?? "");

  const baseUrl = (process.env.AI_BASE_URL ?? "").replace(/\/$/, "");
  const apiKey = process.env.AI_API_KEY;
  if (!baseUrl || !apiKey) return Response.json({ error: "AI_BASE_URL and AI_API_KEY must be configured." }, { status: 500 });

  const model = body.model || process.env.AI_DEFAULT_MODEL || DEFAULT_MODEL;
  const lastUserText = [...(body.messages ?? [])].reverse().find((message) => message.role === "user")?.content ?? "";
  const youtubeUrl = lastUserText.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/|embed\/|live\/)[^\s]+|youtu\.be\/[^\s]+)/i)?.[0].replace(/[),.;!?]+$/, "");
  const writeMode = body.mode === "write" || Boolean(youtubeUrl);
  const template = String(body.template ?? "");
  const quick = body.quick === true;
  const requestedTurns = Number(body.maxTurns);
  const maxTurns = Number.isFinite(requestedTurns)
    ? Math.max(1, Math.min(HARD_MAX_TURNS, Math.floor(requestedTurns)))
    : DEFAULT_MAX_TURNS;

  const selection = await loadSelection(body.selection, new URL(request.url).origin);
  const selectionBlock = [
    selection.text ? `Selected notebook content:\n${selection.text}` : "",
    selection.fileText ? `Selected documents:\n${selection.fileText}` : "",
  ].filter(Boolean).join("\n\n");
  const webResearchPrompt = [
    "Web research tools (Jina Reader — read-only, no interactive browser):",
    "- Use web_search(query) to find up-to-date information from the live web (top 5 results).",
    "- Use read_url(url) to extract clean Markdown from the best 1–2 source URLs or PDF links.",
    "- When the user provides a YouTube URL, call summarize_youtube(url) before answering. It returns a video title, takeaways, timestamped chapters, and a recap.",
    "- Before running research tools, briefly think and state your short plan in one concise sentence.",
    "- Avoid redundant searches or re-reading the same URL. Work quickly and focus on high-signal sources.",
    "- If a site blocks access or requires login/CAPTCHA, tell the user clearly with a clickable markdown link [Title](url) so they can open it manually.",
    "- After completing research, write a crisp, well-structured summary in clean markdown (with clickable source links) tailored to the active page template.",
  ].join("\n");

  const dashboardPrompt = body.surface === "dashboard"
    ? [
        "Dashboard actions:",
        "- You are in the Notebook AI dashboard sidebar. You can research the web, summarize YouTube videos, and create notebooks.",
        "- If the user explicitly asks to create a new notebook right now, reply briefly and include ONE fenced ```create_notebook JSON block:",
        '```create_notebook\n{"name":"Notebook Name","template":"Research"}\n```',
        "- Templates available: Research, Study, Lined, Grid, Dotted, Cornell, Planner, Blank.",
      ].join("\n")
    : "";

  const normalSystem = [
    "You are a helpful notebook workspace assistant.",
    template ? `Current page template: ${template}. ${templateGuidance(template)}` : "",
    body.context ? `Current page context:\n${body.context}` : "",
    attachmentText ? `Uploaded document text:\n${attachmentText.slice(0, 80000)}` : "",
    selectionBlock ? `The user selected these items in the notebook:\n${selectionBlock}` : "",
    selection.imageParts.length ? "An image of the selected notebook content is attached. Use it to understand the selected drawing, diagram, photo, or file." : "",
    webResearchPrompt,
    dashboardPrompt,
    buildSkillsPrompt(writeMode ? "write" : "reply", lastUserText),
    writeMode
      ? [
          "Write mode: respond briefly, then include one JSON array fenced as ```tools containing commands:",
          '{"tool":"add_element","arguments":...}, {"tool":"update_element","arguments":{id,patch}}, or {"tool":"create_page","arguments":{template}}.',
          "The add_element arguments use type (one of: text, sticky, shape, code, table, equation, link, list, ordered, checklist, diagram) and data. For sticky and text use data.text. Omit x, y, width, and height; the app measures and lays out every block below existing content, with safe spacing and page overflow handling.",
          "Make notebook content easy to scan: one short heading, a brief explanation, then 3–5 concise bullets and a short takeaway when useful. Keep each text block to 2–4 short lines and each list to at most 5 items. Do not repeat headings or put the same content in multiple blocks.",
          "For YouTube summaries, write the title, key takeaways, timestamped chapters, and recap to the active page using several well-spaced text blocks and one sticky recap. Use only the summary returned by summarize_youtube.",
          "Always use the matching skill from above when the user asks for notes or a diagram.",
        ].join(" ")
      : [
          "Reply mode: answer in readable markdown with a short descriptive heading, concise explanation, useful bullets, and a brief takeaway when appropriate. Avoid a single dense paragraph.",
          "Always use the matching skill from above when the user asks for notes or a diagram.",
        ].join(" "),
  ].filter(Boolean).join("\n\n");

  const system = quick
    ? [
        "You explain selected notebook content for a student.",
        "Write one very short explanation in 2 to 4 simple sentences, at most 55 words.",
        "Plain text only. No markdown, no headings, no lists, no code fences, no quotes around the answer.",
        selectionBlock,
        selection.imageParts.length ? "An image of the selected notebook content is attached. Use it to understand drawings, diagrams, or photos." : "",
      ].filter(Boolean).join("\n\n")
    : normalSystem;

  const candidates = Array.from(new Set([model, ...FALLBACK_MODELS]));

  const buildInitialMessages = (imageParts: typeof selection.imageParts) => {
    const list: { role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string }[] = [
      { role: "system", content: system },
      ...(body.messages ?? []),
    ];
    if (!imageParts.length) return list;
    for (let index = list.length - 1; index >= 0; index--) {
      if (list[index].role === "user") {
        list[index] = {
          role: "user",
          content: [{ type: "text", text: String(list[index].content ?? "") }, ...imageParts],
        };
        break;
      }
    }
    return list;
  };

  // Fast path for quick inline explanation (no research tools, plain text stream).
  if (quick) {
    let quickBody: ReadableStream<Uint8Array> | null = null;
    let failureStatus = 502;
    let failureMessage = "";
    const imageVariants = selection.imageParts.length ? [selection.imageParts, []] : [[]];
    for (const variant of imageVariants) {
      const result = await openUpstreamStream(baseUrl, apiKey, candidates, buildInitialMessages(variant), false);
      if (result.body) {
        quickBody = result.body;
        break;
      }
      failureStatus = result.status;
      failureMessage = result.message;
    }
    if (!quickBody) {
      return Response.json({ error: failureMessage || "The AI service is unavailable. Please try again." }, { status: failureStatus });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          await readCompletionStream(quickBody!, (delta) => controller.enqueue(encoder.encode(delta)));
        } catch (error) {
          console.error("Quick explain stream failed", error);
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" } });
  }

  // Multi-turn streaming agent loop with Jina Reader research tools.
  const encoder = new TextEncoder();
  const researchCache = createResearchCache();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emitText = (text: string) => {
        if (text) controller.enqueue(encoder.encode(text));
      };
      const emitEvent = (event: ResearchEvent) => {
        controller.enqueue(encoder.encode(encodeResearchEvent(event)));
      };

      const imageVariants = selection.imageParts.length ? [selection.imageParts, []] : [[]];
      let conversation = buildInitialMessages(imageVariants[0]);
      let useTools = true;

      try {
        for (let turn = 1; turn <= maxTurns; turn++) {
          let openResult = await openUpstreamStream(baseUrl, apiKey, candidates, conversation, useTools, Boolean(youtubeUrl) && turn === 1);

          // Fall back if model rejects image parts on first turn.
          if (!openResult.body && turn === 1 && imageVariants.length > 1) {
            conversation = buildInitialMessages(imageVariants[1]);
            openResult = await openUpstreamStream(baseUrl, apiKey, candidates, conversation, useTools, Boolean(youtubeUrl) && turn === 1);
          }

          // Fall back cleanly to non-tool mode if upstream endpoint rejects OpenAI tools.
          if (!openResult.body && openResult.toolsRejected && useTools) {
            useTools = false;
            openResult = await openUpstreamStream(baseUrl, apiKey, candidates, conversation, false);
          }

          if (!openResult.body) {
            if (turn === 1) {
              emitText(openResult.message || "The AI service is unavailable. Please try again.");
            }
            break;
          }

          const { content, toolCalls } = await readCompletionStream(openResult.body, emitText);

          // No tool calls -> final answer complete.
          if (!toolCalls.length || turn >= maxTurns) {
            break;
          }

          // If the assistant emitted a brief thought/plan before calling tools, surface it in the preview card.
          const planText = content.trim();
          if (planText) {
            emitEvent({ type: "plan", text: planText.slice(0, 320) });
          }

          // Append assistant tool-calling turn.
          conversation = [
            ...conversation,
            {
              role: "assistant",
              content: content || null,
              tool_calls: toolCalls,
            },
          ];

          // Execute requested Jina Reader tools in parallel for speed.
          const toolResults = await Promise.all(
            toolCalls.map(async (call) => {
              const args = safeParseArgs(call.function.arguments);

              if (call.function.name === "web_search") {
                const query = String(args.query ?? "").trim();
                emitEvent({ type: "search_start", query, turn });
                emitEvent({ type: "status", text: `Searching the web for “${query}”…` });
                const result = await researchCache.search(query);
                emitEvent({
                  type: "search_done",
                  query: result.query,
                  sources: result.sources,
                  ...(result.error ? { error: result.error } : {}),
                });
                return {
                  tool_call_id: call.id,
                  content: JSON.stringify({
                    query: result.query,
                    error: result.error,
                    results: result.sources.map((s) => ({
                      title: s.title,
                      url: s.url,
                      snippet: s.snippet,
                      content: s.content,
                    })),
                  }),
                };
              }

              if (call.function.name === "read_url") {
                const url = String(args.url ?? "").trim();
                emitEvent({ type: "read_start", url, turn });
                emitEvent({ type: "status", text: `Reading ${url}…` });
                const result = await researchCache.read(url);
                emitEvent({
                  type: "read_done",
                  url: result.url,
                  title: result.title,
                  snippet: result.snippet,
                  content: result.content,
                  ...(result.blocked ? { blocked: true } : {}),
                  ...(result.error ? { error: result.error } : {}),
                });
                return {
                  tool_call_id: call.id,
                  content: JSON.stringify({
                    url: result.url,
                    title: result.title,
                    blocked: result.blocked ?? false,
                    error: result.error,
                    markdown: result.content,
                  }),
                };
              }

              if (call.function.name === "summarize_youtube") {
                const url = String(args.url ?? youtubeUrl ?? "").trim().replace(/[),.;!?]+$/, "");
                emitEvent({ type: "status", text: "Reading YouTube captions and preparing notes…" });
                try {
                  const summary = await summarizeYoutube(url);
                  return { tool_call_id: call.id, content: JSON.stringify(summary) };
                } catch (error) {
                  return { tool_call_id: call.id, content: JSON.stringify({ error: error instanceof Error ? error.message : "Could not summarize this video." }) };
                }
              }

              return {
                tool_call_id: call.id,
                content: JSON.stringify({ error: `Unknown tool: ${call.function.name}` }),
              };
            }),
          );

          const youtubeFailure = toolCalls.find((call) => call.function.name === "summarize_youtube");
          if (youtubeFailure) {
            const result = toolResults.find((item) => item.tool_call_id === youtubeFailure.id);
            try {
              const parsed = JSON.parse(result?.content ?? "{}") as { error?: string };
              if (parsed.error) {
                emitText(`Could not summarize this video: ${parsed.error}`);
                break;
              }
            } catch {}
          }

          for (const res of toolResults) {
            conversation.push({
              role: "tool",
              tool_call_id: res.tool_call_id,
              content: res.content,
            });
          }

          emitEvent({ type: "status", text: "Synthesizing research findings…" });
          if (content.trim()) {
            emitText("\n\n");
          }
        }
      } catch (error) {
        console.error("Agent stream failed", error);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" },
  });
}
