import "server-only";
import { isSafeExternalUrl } from "@/lib/url-safety";
import { RESEARCH_EVENT_PREFIX, type ResearchEvent, type ResearchSource } from "@/lib/agent/research-types";
export { RESEARCH_EVENT_PREFIX, type ResearchEvent, type ResearchSource } from "@/lib/agent/research-types";

export type ResearchSearchResult = {
  query: string;
  sources: ResearchSource[];
  error?: string;
};

export type ResearchPageResult = {
  url: string;
  title: string;
  snippet: string;
  content: string;
  blocked?: boolean;
  error?: string;
};

export const MAX_SEARCH_RESULTS = 5;
export const MAX_PAGE_CHARS = 5500;
export const MAX_SNIPPET_CHARS = 380;

const BLOCKED_BODY_PATTERNS = [
  /just a moment\.\.\./i,
  /enable javascript and cookies/i,
  /cf-browser-verification/i,
  /checking your browser before accessing/i,
  /attention required!\s*\|\s*cloudflare/i,
  /verify you are human/i,
  /captcha/i,
  /sign in to continue/i,
  /log in to view/i,
  /please log in/i,
  /access denied/i,
  /403 forbidden/i,
];

export function trimMarkdown(raw: string, maxChars = MAX_PAGE_CHARS): string {
  const cleaned = raw
    .replace(/\r\n/g, "\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // Remove image markdown to save tokens
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "));
  return (lastBreak > maxChars * 0.65 ? slice.slice(0, lastBreak + 1) : slice).trim() + "\n\n[…trimmed for speed]";
}

export function makeSnippet(raw: string, maxChars = MAX_SNIPPET_CHARS): string {
  const singleLine = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_`>~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (singleLine.length <= maxChars) return singleLine;
  const slice = singleLine.slice(0, maxChars);
  const space = slice.lastIndexOf(" ");
  return (space > maxChars * 0.6 ? slice.slice(0, space) : slice).trim() + "…";
}

function looksBlocked(text: string): boolean {
  if (!text) return false;
  const sample = text.slice(0, 1200);
  // Only flag as blocked when the extracted body is short and matches a wall/captcha pattern.
  if (text.length > 2200) return false;
  return BLOCKED_BODY_PATTERNS.some((pattern) => pattern.test(sample));
}

function getJinaHeaders(useKey: boolean, includeNoImages: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (includeNoImages) {
    headers["X-Retain-Images"] = "none";
  }
  const key = process.env.JINA_API_KEY?.trim();
  if (useKey && key) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function hostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export async function jinaWebSearch(query: string): Promise<ResearchSearchResult> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { query: "", sources: [], error: "Search query was empty." };
  }

  const endpoint = `https://s.jina.ai/?q=${encodeURIComponent(cleanQuery)}`;
  const hasKey = Boolean(process.env.JINA_API_KEY?.trim());

  const runFetch = async (useKey: boolean) => {
    return fetch(endpoint, {
      method: "GET",
      headers: getJinaHeaders(useKey, true),
      signal: AbortSignal.timeout(12000),
    });
  };

  try {
    let response = await runFetch(hasKey);
    // If the API key fails auth/quota, attempt a quick keyless fallback once.
    if ((response.status === 401 || response.status === 403) && hasKey) {
      response = await runFetch(false);
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      if (response.status === 401 || response.status === 403) {
        return {
          query: cleanQuery,
          sources: [],
          error: hasKey
            ? "Jina Search rejected the API key or blocked this request."
            : "JINA_API_KEY is not set in .env. Add your Jina API key to enable live web search (s.jina.ai).",
        };
      }
      if (response.status === 429) {
        return {
          query: cleanQuery,
          sources: [],
          error: "Jina Search rate limit reached. Please wait a moment and try again.",
        };
      }
      return {
        query: cleanQuery,
        sources: [],
        error: `Search failed (${response.status})${errorText ? `: ${errorText.slice(0, 140)}` : "."}`,
      };
    }

    const payload = (await response.json()) as {
      data?: Array<{
        title?: string;
        url?: string;
        description?: string;
        content?: string;
      }>;
    };

    const items = Array.isArray(payload?.data) ? payload.data.slice(0, MAX_SEARCH_RESULTS) : [];
    const safeItems: NonNullable<typeof payload.data> = [];
    for (const item of items) {
      if (typeof item?.url === "string" && await isSafeExternalUrl(item.url)) safeItems.push(item);
    }
    const sources: ResearchSource[] = safeItems.map((item) => {
        const url = String(item.url);
        const content = item.content ? trimMarkdown(String(item.content), 2200) : "";
        const rawSnippet = String(item.description ?? item.content ?? "");
        return {
          title: String(item.title || hostnameLabel(url)).trim(),
          url,
          snippet: makeSnippet(rawSnippet),
          content,
          status: "ok" as const,
        };
      });

    return { query: cleanQuery, sources };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error during web search.";
    return { query: cleanQuery, sources: [], error: message };
  }
}

export async function jinaReadUrl(rawUrl: string): Promise<ResearchPageResult> {
  const url = rawUrl.trim();
  if (!await isSafeExternalUrl(url)) {
    return {
      url,
      title: url,
      snippet: "",
      content: "",
      error: "Invalid URL. Only http:// and https:// links are supported.",
    };
  }

  const endpoint = `https://r.jina.ai/${url}`;
  const hasKey = Boolean(process.env.JINA_API_KEY?.trim());

  const runFetch = async (useKey: boolean) => {
    return fetch(endpoint, {
      method: "GET",
      headers: getJinaHeaders(useKey, true),
      signal: AbortSignal.timeout(15000),
    });
  };

  try {
    let response = await runFetch(hasKey);
    // Optional API key — fall back cleanly to keyless mode if needed.
    if ((response.status === 401 || response.status === 403 || response.status === 429) && hasKey) {
      response = await runFetch(false);
    }

    if (!response.ok) {
      const blocked = response.status === 401 || response.status === 403 || response.status === 451;
      return {
        url,
        title: hostnameLabel(url),
        snippet: "",
        content: "",
        blocked,
        error: blocked
          ? `This site blocked automated reading (${response.status}) or requires login/CAPTCHA. Open it manually.`
          : `Could not read page (HTTP ${response.status}).`,
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    let title = hostnameLabel(url);
    let rawContent = "";

    if (contentType.includes("application/json")) {
      const payload = (await response.json()) as {
        data?: { title?: string; content?: string; description?: string; url?: string };
        title?: string;
        content?: string;
        description?: string;
      };
      const data = payload?.data ?? payload;
      title = String(data?.title || hostnameLabel(url)).trim();
      rawContent = String(data?.content || data?.description || "");
    } else {
      rawContent = await response.text();
    }

    const trimmed = trimMarkdown(rawContent, MAX_PAGE_CHARS);
    if (!trimmed) {
      return {
        url,
        title,
        snippet: "",
        content: "",
        blocked: true,
        error: "No readable text could be extracted. The page may require JavaScript, login, or a CAPTCHA.",
      };
    }

    if (looksBlocked(trimmed)) {
      return {
        url,
        title,
        snippet: makeSnippet(trimmed, 180),
        content: "",
        blocked: true,
        error: "This website appears to require login or a CAPTCHA check. Open it manually to view.",
      };
    }

    return {
      url,
      title,
      snippet: makeSnippet(trimmed),
      content: trimmed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch page.";
    return {
      url,
      title: hostnameLabel(url),
      snippet: "",
      content: "",
      error: message,
    };
  }
}

export function createResearchCache() {
  const searchCache = new Map<string, Promise<ResearchSearchResult>>();
  const urlCache = new Map<string, Promise<ResearchPageResult>>();

  return {
    search(query: string): Promise<ResearchSearchResult> {
      const key = query.trim().toLowerCase();
      const existing = searchCache.get(key);
      if (existing) return existing;
      const promise = jinaWebSearch(query);
      searchCache.set(key, promise);
      return promise;
    },
    read(url: string): Promise<ResearchPageResult> {
      const key = url.trim().replace(/\/+$/, "").toLowerCase();
      const existing = urlCache.get(key);
      if (existing) return existing;
      const promise = jinaReadUrl(url);
      urlCache.set(key, promise);
      return promise;
    },
  };
}

