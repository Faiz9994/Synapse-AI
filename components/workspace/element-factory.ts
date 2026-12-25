import type { NotebookElement } from "./use-notebook-doc";
import { estimateDiagramHeight, normalizeDiagram } from "./diagram-utils";
import { DEFAULT_NOTE_FONT_ID } from "./fonts";
import { getTemplateLayout, PAGE_HEIGHT, snapUp } from "./template-layout";

function cleanInline(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ");
}

export function elementsFromMarkdown(markdown: string, template = "Blank", startY?: number): Omit<NotebookElement, "id">[] {
  const layout = getTemplateLayout(template);
  const lines = markdown.replace(/```tools[\s\S]*?```/g, "").trim().split(/\r?\n/);
  const elements: Omit<NotebookElement, "id">[] = [];
  const initialY = Math.max(startY ?? layout.top, layout.top);
  let cursor = layout.top + snapUp(initialY - layout.top, layout.unit);
  let textBuffer: string[] = [];

  const charsPerLine = (fontSize: number, width: number) =>
    Math.max(8, Math.floor((width - layout.paddingX * 2) / (fontSize * 0.62)));

  const wrappedRows = (text: string, fontSize: number, width = layout.width) => {
    const limit = charsPerLine(fontSize, width);
    const rowsForLine = (line: string) => {
      const words = line.trim().split(/\s+/).filter(Boolean);
      if (!words.length) return 1;
      let rows = 1;
      let used = 0;
      for (const word of words) {
        if (word.length > limit) {
          const chunks = Math.ceil(word.length / limit);
          if (used) rows++;
          rows += chunks - 1;
          used = word.length % limit || limit;
        } else if (!used) {
          used = word.length;
        } else if (used + 1 + word.length <= limit) {
          used += 1 + word.length;
        } else {
          rows++;
          used = word.length;
        }
      }
      return rows;
    };
    return text.split("\n").reduce((sum, part) => sum + rowsForLine(part), 0);
  };

  const pushText = (text: string, heading: boolean) => {
    const cleaned = text.split("\n").map(cleanInline).join("\n").trim();
    if (!cleaned) return;
    const fontSize = heading ? layout.fontSize + 4 : layout.fontSize;
    const rows = cleaned.split("\n").reduce((sum, part) => sum + wrappedRows(part, fontSize), 0);
    const height = rows * layout.unit;
    elements.push({
      type: "text",
      x: layout.left,
      y: cursor,
      width: layout.width,
      height,
      data: {
        text: cleaned,
        fontSize,
        lineHeight: layout.unit,
        padding: `0 ${layout.paddingX}px`,
        font: DEFAULT_NOTE_FONT_ID,
        ...(heading ? { heading: true } : {}),
      },
    });
    cursor += height;
  };

  const flushText = () => {
    if (!textBuffer.length) return;
    // Markdown line wraps inside a paragraph are soft breaks. Joining them as
    // spaces lets the notebook renderer wrap against the full ruled-line width.
    pushText(textBuffer.join(" "), false);
    textBuffer = [];
  };

  const pushBlock = (type: string, naturalHeight: number, data: Record<string, unknown>) => {
    const height = snapUp(naturalHeight, layout.unit);
    const fontable = type === "list" || type === "ordered" || type === "checklist" || type === "table" || type === "sticky";
    const blockData = fontable && data.font === undefined ? { ...data, font: DEFAULT_NOTE_FONT_ID } : data;
    elements.push({ type, x: layout.left, y: cursor, width: layout.width, height, data: blockData });
    cursor += height;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^```diagram\b/.test(line)) {
      flushText();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) body.push(lines[i++]);
      try {
        const diagram = normalizeDiagram(JSON.parse(body.join("\n")));
        if (diagram.nodes.length) {
          pushBlock("diagram", estimateDiagramHeight(diagram, layout), diagram as unknown as Record<string, unknown>);
        }
      } catch {}
      continue;
    }

    const codeStart = line.match(/^```([\w-]*)/);
    if (codeStart) {
      flushText();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      pushBlock("code", 20 + code.length * 17, { code: code.join("\n"), language: codeStart[1] });
      continue;
    }

    if (/^\$\$/.test(line)) {
      flushText();
      let equation = line.replace(/\$\$/g, "");
      i++;
      while (i < lines.length && !lines[i].includes("$$")) equation += ` ${lines[i++]}`;
      pushBlock("equation", layout.unit * 2, { equation: equation.trim() });
      continue;
    }

    if (/^\|.+?\|/.test(line) && i + 1 < lines.length && /^\|?\s*:?-+:?\s*\|/.test(lines[i + 1])) {
      flushText();
      const parse = (row: string) => row.split("|").slice(1, -1).map((cell) => cleanInline(cell.trim()));
      const rows = [parse(line)];
      i += 2;
      while (i < lines.length && /^\|.+?\|/.test(lines[i])) rows.push(parse(lines[i++]));
      i--;
      pushBlock("table", 12 + rows.length * 28, { rows });
      continue;
    }

    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      flushText();
      pushText(heading[1], true);
      continue;
    }

    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      flushText();
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) {
        items.push(cleanInline(lines[i].replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "")));
        i++;
      }
      i--;
      const rows = items.reduce((sum, item) => sum + wrappedRows(item, layout.fontSize, layout.width - 28), 0);
      pushBlock("checklist", rows * layout.unit, { items, fontSize: layout.fontSize, rowHeight: layout.unit });
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      flushText();
      const items: string[] = [];
      const ordered = /^\s*\d+\.\s+/.test(line);
      const pattern = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*+]\s+/;
      while (i < lines.length && pattern.test(lines[i])) {
        const parts = [lines[i].replace(pattern, "").trim()];
        i++;
        while (i < lines.length) {
          const continuation = lines[i].trim();
          if (!continuation || /^#{1,6}\s+|^[-*+]\s+|^\d+\.\s+|^>|^```|^\$\$/.test(continuation)) break;
          parts.push(continuation);
          i++;
        }
        items.push(cleanInline(parts.join(" ")));
      }
      i--;
      const maxRows = Math.max(4, Math.floor((PAGE_HEIGHT - layout.top - layout.unit) / layout.unit) - 2);
      let batch: string[] = [];
      let batchRows = 0;
      let batchStart = 1;
      for (const item of items) {
        const itemRows = wrappedRows(item, layout.fontSize, layout.width - 30);
        if (batch.length && batchRows + itemRows > maxRows) {
          pushBlock(ordered ? "ordered" : "list", batchRows * layout.unit, { items: batch, start: batchStart, fontSize: layout.fontSize, rowHeight: layout.unit });
          batchStart += batch.length;
          batch = [];
          batchRows = 0;
        }
        batch.push(item);
        batchRows += itemRows;
      }
      if (batch.length) pushBlock(ordered ? "ordered" : "list", batchRows * layout.unit, { items: batch, start: batchStart, fontSize: layout.fontSize, rowHeight: layout.unit });
      continue;
    }

    if (line.trim()) {
      textBuffer.push(line.replace(/^>\s?/, ""));
    } else {
      flushText();
    }
  }
  flushText();
  return elements;
}

export function selectionElement(text: string, sticky = false): Omit<NotebookElement, "id"> {
  return sticky
    ? { type: "sticky", x: 70, y: 70, width: 220, height: 150, data: { text, color: "#fff2a8", font: DEFAULT_NOTE_FONT_ID } }
    : { type: "text", x: 70, y: 70, width: 370, height: 80, data: { text, font: DEFAULT_NOTE_FONT_ID } };
}
