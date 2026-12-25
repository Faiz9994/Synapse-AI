import type { ReactNode } from "react";

function inlineMarkdown(source: string): ReactNode[] {
  const tokens = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  const output: ReactNode[] = [];
  let cursor = 0;
  for (const match of source.matchAll(tokens)) {
    const index = match.index ?? 0;
    if (index > cursor) output.push(source.slice(cursor, index));
    const token = match[0];
    if (token.startsWith("`")) output.push(<code key={index} className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[0.92em] dark:bg-zinc-800">{token.slice(1, -1)}</code>);
    else if (token.startsWith("**") || token.startsWith("__")) output.push(<strong key={index}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith("*") || token.startsWith("_")) output.push(<em key={index}>{token.slice(1, -1)}</em>);
    else {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (link) output.push(<a key={index} href={link[2]} target="_blank" rel="noreferrer" className="font-medium text-violet-700 underline decoration-violet-300 underline-offset-2 hover:text-violet-900 dark:text-violet-300">{link[1]}</a>);
      else output.push(token);
    }
    cursor = index + token.length;
  }
  if (cursor < source.length) output.push(source.slice(cursor));
  return output;
}

export function MarkdownMessage({ content }: { content: string }) {
  const lines = content.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index++; continue; }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const className = level === 1 ? "mb-2 mt-3 text-base font-bold" : level === 2 ? "mb-1.5 mt-3 text-[15px] font-bold" : "mb-1 mt-2 text-sm font-semibold";
      blocks.push(<h3 key={`h-${index}`} className={className}>{inlineMarkdown(heading[2])}</h3>);
      index++;
      continue;
    }

    const unordered = line.match(/^[-*+]\s+(.+)$/);
    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered);
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const current = lines[index].trim();
        const item = current.match(isOrdered ? /^\d+[.)]\s+(.+)$/ : /^[-*+]\s+(.+)$/);
        if (!item) break;
        const itemIndex = index;
        const parts = [item[1]];
        index++;
        // Models often wrap a single bullet onto a plain continuation line.
        // Keep those lines inside the list item instead of rendering them as
        // separate paragraphs with paragraph margins.
        while (index < lines.length) {
          const continuation = lines[index].trim();
          if (!continuation || /^(#{1,4})\s+|^[-*+]\s+|^\d+[.)]\s+|^>/.test(continuation)) break;
          parts.push(continuation);
          index++;
        }
        items.push(<li key={`li-${itemIndex}`} className="leading-snug">{inlineMarkdown(parts.join(" "))}</li>);
      }
      const List = isOrdered ? "ol" : "ul";
      blocks.push(<List key={`list-${index}`} className={`my-1.5 w-full space-y-0 pl-5 leading-snug ${isOrdered ? "list-decimal" : "list-disc"}`}>{items}</List>);
      continue;
    }

    if (line.startsWith(">")) {
      blocks.push(<blockquote key={`q-${index}`} className="my-2 border-l-2 border-violet-300 pl-3 text-zinc-600 dark:text-zinc-300">{inlineMarkdown(line.replace(/^>\s?/, ""))}</blockquote>);
      index++;
      continue;
    }

    const paragraph = [line];
    index++;
    while (index < lines.length && lines[index].trim() && !/^(#{1,4})\s+|^[-*+]\s+|^\d+[.)]\s+|^>/.test(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index++;
    }
    blocks.push(<p key={`p-${index}`} className="my-1.5 w-full leading-snug">{inlineMarkdown(paragraph.join(" "))}</p>);
  }
  return <div className="w-full min-w-0 break-words text-sm leading-snug">{blocks}</div>;
}
