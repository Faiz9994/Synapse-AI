export type ResearchSource = {
  title: string;
  url: string;
  snippet: string;
  content?: string;
  status: "pending" | "reading" | "ok" | "blocked" | "error";
  blocked?: boolean;
  error?: string;
};

export type ResearchEvent =
  | { type: "plan"; text: string }
  | { type: "status"; text: string }
  | { type: "search_start"; query: string; turn: number }
  | { type: "search_done"; query: string; sources: ResearchSource[]; error?: string }
  | { type: "read_start"; url: string; turn: number }
  | {
      type: "read_done";
      url: string;
      title: string;
      snippet: string;
      content: string;
      blocked?: boolean;
      error?: string;
    };

export const RESEARCH_EVENT_PREFIX = "[[RESEARCH_EVENT]]";
