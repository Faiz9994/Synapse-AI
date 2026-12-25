import { YoutubeTranscript } from "youtube-transcript";
import { isSafeExternalUrl } from "@/lib/url-safety";

export type YoutubeSummary = {
  title: string;
  summary: string[];
  chapters: { timestamp: string; title: string }[];
  recap: string;
};

function videoIdFromUrl(rawUrl: string) {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error("Enter a valid YouTube video URL.");
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Enter a valid YouTube video URL.");
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let id = "";
  if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
  else if (["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)) {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ?? "";
  }
  if (!/^[\w-]{11}$/.test(id)) throw new Error("Enter a valid YouTube video URL.");
  return id;
}

function formatTimestamp(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export async function getYoutubeTranscript(url: string) {
  if (!await isSafeExternalUrl(url)) throw new Error("Enter a public YouTube video URL.");
  videoIdFromUrl(url);
  let transcript;
  try {
    transcript = await YoutubeTranscript.fetchTranscript(url.trim());
  } catch {
    throw new Error("Captions are unavailable for this video. Try a public video with captions enabled.");
  }
  if (!transcript.length) throw new Error("This video has no captions available to summarize.");

  const lines = transcript.map((line) => {
    const offset = Number(line.offset);
    const duration = Number(line.duration);
    const isMillisecondClock = Number.isFinite(duration) && duration > 100;
    const seconds = Number.isFinite(offset) ? (isMillisecondClock ? offset / 1000 : offset) : 0;
    return `[${formatTimestamp(seconds)}] ${line.text.replace(/\s+/g, " ").trim()}`;
  }).filter((line) => !line.endsWith("] "));
  const joined = lines.join("\n");
  if (!joined.trim()) throw new Error("This video has no usable captions to summarize.");
  return joined.length > 15_000 ? `${joined.slice(0, 14_985).trimEnd()}\n[Transcript shortened]` : joined;
}

async function getVideoTitle(url: string) {
  const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!response?.ok) return "YouTube video summary";
  const data = await response.json().catch(() => null) as { title?: string } | null;
  return String(data?.title ?? "YouTube video summary").slice(0, 240);
}

const summaryInstruction = "Summarize the provided video as valid JSON only. Return {\"summary\":[3-6 concise bullet strings],\"chapters\":[{\"timestamp\":\"MM:SS\",\"title\":\"...\"}],\"recap\":\"one short sticky-note recap\"}. Use only timestamps supported by the source. Do not invent details.";

function parseSummary(rawContent: unknown, title: string): YoutubeSummary {
  const raw = (typeof rawContent === "string" ? rawContent : Array.isArray(rawContent) ? rawContent.map((part) => {
    if (part && typeof part === "object" && "text" in part) return String(part.text ?? "");
    return "";
  }).join("\n") : "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(raw) as Partial<YoutubeSummary>;
    const summary = Array.isArray(parsed.summary) ? parsed.summary.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 8) : [];
    const chapters = Array.isArray(parsed.chapters) ? parsed.chapters.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const timestamp = String(item.timestamp ?? "").trim();
      const chapterTitle = String(item.title ?? "").trim();
      return /^\d{2,}:\d{2}$/.test(timestamp) && chapterTitle ? [{ timestamp, title: chapterTitle }] : [];
    }).slice(0, 12) : [];
    const recap = String(parsed.recap ?? "").trim();
    if (!summary.length || !recap) throw new Error("missing summary fields");
    return { title, summary, chapters, recap };
  } catch {
    throw new Error("Gemini replied, but the notes were not in the expected format. Please try again.");
  }
}

function modelCandidates() {
  return Array.from(new Set([
    process.env.AI_DEFAULT_MODEL || "",
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
  ].map((model) => model.trim()).filter(Boolean)));
}

async function summarizeTranscript(url: string, title: string, transcript: string, baseUrl: string, apiKey: string) {
  let lastError = "";
  for (const model of modelCandidates()) {
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: "system", content: summaryInstruction },
            { role: "user", content: `Video title: ${title}\nVideo URL: ${url}\nCaption transcript:\n${transcript}` },
          ],
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) {
        const details = (await response.text().catch(() => "")).slice(0, 300);
        lastError = `${model} returned ${response.status}${details ? `: ${details}` : ""}`;
        continue;
      }
      const payload = await response.json().catch(() => null) as { choices?: { message?: { content?: unknown } }[] } | null;
      return parseSummary(payload?.choices?.[0]?.message?.content, title);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Network request failed";
    }
  }
  throw new Error(`Transcript summary failed with the configured Gemini models (${lastError || "no response"}).`);
}

async function summarizeNativeYoutube(url: string, title: string, apiKey: string) {
  const host = new URL(process.env.AI_BASE_URL ?? "").hostname;
  if (host !== "generativelanguage.googleapis.com") {
    throw new Error("Native YouTube video input is only available when AI_BASE_URL uses Google’s Gemini API host.");
  }
  let lastError = "";
  for (const model of modelCandidates()) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [
            { fileData: { fileUri: url, mimeType: "video/mp4" } },
            { text: `Video title: ${title}\n${summaryInstruction}` },
          ] }],
          generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok) {
        const details = (await response.text().catch(() => "")).slice(0, 300);
        lastError = `${model} returned ${response.status}${details ? `: ${details}` : ""}`;
        continue;
      }
      const payload = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      return parseSummary(payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("\n"), title);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Network request failed";
    }
  }
  throw new Error(`Gemini could not process the YouTube video URL directly (${lastError || "no response"}).`);
}

export async function summarizeYoutube(url: string): Promise<YoutubeSummary> {
  if (!await isSafeExternalUrl(url)) throw new Error("Enter a public YouTube video URL.");
  videoIdFromUrl(url);
  const title = await getVideoTitle(url);
  const baseUrl = (process.env.AI_BASE_URL ?? "").replace(/\/$/, "");
  const apiKey = process.env.AI_API_KEY;
  if (!baseUrl || !apiKey) throw new Error("Gemini is not configured. Check AI_BASE_URL and AI_API_KEY in .env.");
  let transcript: string;
  try {
    transcript = await getYoutubeTranscript(url);
  } catch (captionError) {
    try {
      return await summarizeNativeYoutube(url, title, apiKey);
    } catch (nativeError) {
      throw new Error(`${captionError instanceof Error ? captionError.message : "Captions could not be read."} Direct video fallback: ${nativeError instanceof Error ? nativeError.message : "unavailable"}`);
    }
  }
  try {
    return await summarizeTranscript(url, title, transcript, baseUrl, apiKey);
  } catch (transcriptError) {
    try {
      return await summarizeNativeYoutube(url, title, apiKey);
    } catch (nativeError) {
      throw new Error(`${transcriptError instanceof Error ? transcriptError.message : "Transcript summary failed."} Direct video fallback: ${nativeError instanceof Error ? nativeError.message : "unavailable"}`);
    }
  }
}
