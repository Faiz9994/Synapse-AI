import type { NotebookElement, NotebookPage } from "./use-notebook-doc";
import { noteFontFamily } from "./fonts";
import { PAGE_HEIGHT, alignElementToTemplate, contentGap, getTemplateLayout, nextContentStartY, snapDown, snapUp, type TemplateLayout } from "./template-layout";

export type ElementSpec = {
  type: string;
  data: Record<string, unknown>;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  preview?: boolean;
};

export type PlacementResult = {
  pages: NotebookPage[];
  pageIndex: number;
  created: NotebookElement[];
};

export function normalizeFlowData(type: string, data: Record<string, unknown>) {
  if (type === "text" && typeof data.text === "string") {
    const sentenceLines = (line: string) => line
      .replace(/\s+[•·]\s+/g, "\n• ")
      .split("\n")
      .flatMap((part) => part.trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“\"'])/))
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const text = data.text.replace(/\r/g, "").trim()
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.split("\n").flatMap(sentenceLines).join("\n"))
      .join("\n\n\n\n");
    return { ...data, text };
  }
  if ((type === "list" || type === "ordered" || type === "checklist") && Array.isArray(data.items)) {
    return { ...data, items: data.items.map((item) => String(item).replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim()) };
  }
  return data;
}

function measureRenderedHeight(type: string, data: Record<string, unknown>, layout: TemplateLayout, width = layout.width) {
  if (typeof document === "undefined" || !document.body || !["text", "list", "ordered", "checklist"].includes(type)) return null;
  const fontSize = fontSizeOf(data, layout);
  const lineValue = Number(type === "text" ? data.lineHeight : data.rowHeight);
  const requestedLine = Number.isFinite(lineValue) && lineValue > 0 ? lineValue : layout.unit;
  const lineHeight = layout.kind === "lined" ? Math.min(requestedLine, type === "text" && data.heading === true ? 22 : 18) : requestedLine;
  const box = document.createElement(type === "text" ? "div" : type === "ordered" ? "ol" : "ul");
  Object.assign(box.style, {
    position: "absolute",
    left: "-100000px",
    top: "0",
    width: `${width}px`,
    height: "auto",
    boxSizing: "border-box",
    margin: "0",
    padding: type === "text" ? String(data.padding ?? `0 ${layout.paddingX}px`) : "0 0 0 24px",
    overflow: "visible",
    whiteSpace: type === "text" ? "pre-wrap" : "normal",
    overflowWrap: "anywhere",
    fontFamily: noteFontFamily(data.font),
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}px`,
    fontWeight: type === "text" && data.heading === true ? "350" : "300",
    listStyleType: type === "ordered" ? "decimal" : type === "checklist" ? "none" : "disc",
  });
  if (type === "text") {
    box.textContent = String(data.text ?? "");
  } else {
    const items = Array.isArray(data.items) ? data.items : [];
    for (const item of items) {
      const row = document.createElement("li");
      row.textContent = String(item);
      box.appendChild(row);
    }
  }
  document.body.appendChild(box);
  const measured = box.getBoundingClientRect().height;
  box.remove();
  return measured > 0 ? snapUp(measured, layout.unit) : null;
}

const splittableTypes = new Set(["text", "list", "ordered", "checklist", "code", "table"]);
const flowContentTypes = new Set(["text", "list", "ordered", "checklist"]);

function defaultHeight(type: string, layout: TemplateLayout) {
  if (type === "diagram") return Math.max(layout.unit * 7, 200);
  if (type === "sticky") return 150;
  if (type === "image") return 160;
  if (type === "file") return 72;
  if (type === "equation") return 80;
  if (type === "link") return 140;
  if (type === "code") return 150;
  if (type === "text") return layout.unit * 2;
  return 90;
}

function charsPerLine(fontSize: number, width: number, paddingX: number) {
  return Math.max(8, Math.floor((width - paddingX * 2) / (fontSize * 0.62)));
}

function wrappedRows(text: string, fontSize: number, width: number, paddingX = 0) {
  const limit = charsPerLine(fontSize, width, paddingX);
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
}

function fontSizeOf(data: Record<string, unknown>, layout: TemplateLayout) {
  const value = Number(data.fontSize);
  return Number.isFinite(value) && value > 0 ? value : layout.fontSize;
}

export function estimateContentHeight(type: string, data: Record<string, unknown>, layout: TemplateLayout, width = layout.width): number | null {
  data = normalizeFlowData(type, data);
  const renderedHeight = measureRenderedHeight(type, data, layout, width);
  if (renderedHeight !== null) return renderedHeight;
  if (type === "text") {
    const text = String(data.text ?? "");
    if (!text.trim()) return null;
    const rows = wrappedRows(text, fontSizeOf(data, layout), width, layout.paddingX);
    return rows * layout.unit;
  }
  if (type === "list" || type === "ordered" || type === "checklist") {
    const items = Array.isArray(data.items) ? (data.items as unknown[]).map((item) => String(item)) : [];
    if (!items.length) return null;
    const fontSize = fontSizeOf(data, layout);
    const rows = items.reduce((sum, item) => sum + wrappedRows(item, fontSize, layout.width - 30), 0);
    return rows * layout.unit;
  }
  if (type === "table") {
    const rows = Array.isArray(data.rows) ? data.rows : [];
    return rows.length ? 12 + rows.length * 28 : null;
  }
  if (type === "code") {
    const lines = String(data.code ?? "").split("\n");
    return 20 + lines.length * 17;
  }
  return null;
}

function sliceTextByRows(text: string, fontSize: number, width: number, paddingX: number, budgetRows: number) {
  const limit = charsPerLine(fontSize, width, paddingX);
  const sourceLines = text.split("\n");
  const headLines: string[] = [];
  let used = 0;

  for (let index = 0; index < sourceLines.length; index++) {
    const line = sourceLines[index];
    const rows = Math.max(1, Math.ceil(line.length / limit));
    if (used + rows <= budgetRows) {
      headLines.push(line);
      used += rows;
      continue;
    }
    if (headLines.length === 0) {
      const capacity = Math.max(1, limit * budgetRows);
      let cut = Math.min(line.length, capacity);
      if (cut < line.length) {
        const space = line.lastIndexOf(" ", cut);
        if (space > capacity * 0.5) cut = space;
      }
      const headPart = line.slice(0, cut).trimEnd();
      const remainingLines = [line.slice(cut).trimStart(), ...sourceLines.slice(index + 1)].filter((part) => part.length > 0);
      return { head: headPart, tail: remainingLines.join("\n").trim() };
    }
    return { head: headLines.join("\n"), tail: sourceLines.slice(index).join("\n").trim() };
  }
  return { head: text, tail: "" };
}

function splitSpec(spec: ElementSpec, layout: TemplateLayout, remainingPx: number, maxBottom: number): { head: ElementSpec; tail: ElementSpec } | null {
  const budgetHere = Math.floor(remainingPx / layout.unit);
  const budgetPage = Math.floor((maxBottom - layout.top) / layout.unit);
  const budget = Math.min(budgetHere, budgetPage);
  if (budget < 1) return null;
  const data = spec.data ?? {};

  if (spec.type === "text") {
    const text = String(data.text ?? "");
    if (!text.trim()) return null;
    const fontSize = fontSizeOf(data, layout);
    const totalRows = wrappedRows(text, fontSize, layout.width, layout.paddingX);
    if (totalRows <= budget) return null;
    const { head, tail } = sliceTextByRows(text, fontSize, layout.width, layout.paddingX, budget);
    if (!head.trim() || !tail.trim()) return null;
    return {
      head: { ...spec, data: { ...data, text: head }, height: wrappedRows(head, fontSize, layout.width, layout.paddingX) * layout.unit },
      tail: { ...spec, data: { ...data, text: tail }, height: wrappedRows(tail, fontSize, layout.width, layout.paddingX) * layout.unit },
    };
  }

  if (spec.type === "list" || spec.type === "ordered" || spec.type === "checklist") {
    const items = Array.isArray(data.items) ? (data.items as unknown[]).map((item) => String(item)) : [];
    if (!items.length) return null;
    const fontSize = fontSizeOf(data, layout);
    const itemWidth = layout.width - 30;
    const rowsOf = (item: string) => wrappedRows(item, fontSize, itemWidth);
    let used = 0;
    const headItems: string[] = [];
    let index = 0;
    for (; index < items.length; index++) {
      const rows = rowsOf(items[index]);
      if (used + rows <= budget) {
        headItems.push(items[index]);
        used += rows;
        continue;
      }
      if (headItems.length === 0) {
        const { head, tail } = sliceTextByRows(items[index], fontSize, itemWidth, 0, budget);
        if (!head.trim() || !tail.trim()) return null;
        const tailItems = [tail, ...items.slice(index + 1)];
        return {
          head: { ...spec, data: { ...data, items: [head] }, height: rowsOf(head) * layout.unit },
          tail: { ...spec, data: { ...data, items: tailItems }, height: tailItems.reduce((sum, item) => sum + rowsOf(item), 0) * layout.unit },
        };
      }
      break;
    }
    if (index >= items.length) return null;
    const tailItems = items.slice(index);
    return {
      head: { ...spec, data: { ...data, items: headItems }, height: headItems.reduce((sum, item) => sum + rowsOf(item), 0) * layout.unit },
      tail: { ...spec, data: { ...data, items: tailItems }, height: tailItems.reduce((sum, item) => sum + rowsOf(item), 0) * layout.unit },
    };
  }

  if (spec.type === "code") {
    const lines = String(data.code ?? "").split("\n");
    if (lines.length <= 1) return null;
    const budgetHereLines = Math.max(1, Math.floor((remainingPx - 20) / 17));
    const budgetPageLines = Math.max(1, Math.floor((maxBottom - layout.top - 20) / 17));
    const take = Math.min(budgetHereLines, budgetPageLines);
    if (lines.length <= take) return null;
    const headLines = lines.slice(0, take);
    const tailLines = lines.slice(take);
    return {
      head: { ...spec, data: { ...data, code: headLines.join("\n") }, height: snapUp(20 + headLines.length * 17, layout.unit) },
      tail: { ...spec, data: { ...data, code: tailLines.join("\n") }, height: snapUp(20 + tailLines.length * 17, layout.unit) },
    };
  }

  if (spec.type === "table") {
    const rows = Array.isArray(data.rows) ? (data.rows as string[][]) : [];
    if (rows.length <= 2) return null;
    const budgetHereRows = Math.max(1, Math.floor((remainingPx - 12) / 28));
    const budgetPageRows = Math.max(1, Math.floor((maxBottom - layout.top - 12) / 28));
    const take = Math.min(budgetHereRows, budgetPageRows);
    if (take < 2 || rows.length <= take) return null;
    const headRows = rows.slice(0, take);
    const tailRows = [rows[0], ...rows.slice(take)];
    return {
      head: { ...spec, data: { ...data, rows: headRows }, height: snapUp(12 + headRows.length * 28, layout.unit) },
      tail: { ...spec, data: { ...data, rows: tailRows }, height: snapUp(12 + tailRows.length * 28, layout.unit) },
    };
  }

  return null;
}

export function placeElements(pages: NotebookPage[], startIndex: number, specs: ElementSpec[], createId: () => string): PlacementResult {
  const result = pages.map((page) => ({ ...page, elements: [...page.elements] }));
  let pageIndex = Math.min(Math.max(startIndex, 0), Math.max(result.length - 1, 0));
  const baseTemplate = result[pageIndex]?.template ?? "Blank";
  const created: NotebookElement[] = [];
  const queue: ElementSpec[] = specs.map((spec) => ({ ...spec, data: normalizeFlowData(spec.type, spec.data) }));
  let guard = 0;

  const appendPage = () => {
    result.push({ id: `page-${createId()}`, template: baseTemplate, elements: [] });
    pageIndex = result.length - 1;
  };

  const pushElement = (page: NotebookPage, element: Omit<NotebookElement, "id">) => {
    const createdElement = { id: createId(), ...element } as NotebookElement & { preview?: boolean };
    page.elements.push(createdElement as NotebookElement);
    created.push(createdElement as NotebookElement);
  };

  while (queue.length && guard++ < 300) {
    const page = result[pageIndex];
    if (!page) break;
    const layout = getTemplateLayout(page.template);
    const maxBottom = PAGE_HEIGHT - layout.unit;
    const usable = maxBottom - layout.top;
    const spec = queue[0];

    const aligned = alignElementToTemplate({
      type: spec.type,
      x: spec.x ?? layout.left,
      y: spec.y ?? layout.top,
      width: spec.width ?? layout.width,
      height: spec.height ?? defaultHeight(spec.type, layout),
      data: spec.data,
    }, layout);
    const measuredHeight = estimateContentHeight(spec.type, spec.data, layout);
    if (measuredHeight !== null) aligned.height = measuredHeight;

    const isFlowContent = flowContentTypes.has(spec.type);
    const hasPreviousContent = page.elements.some((element) => flowContentTypes.has(element.type));
    const startY = nextContentStartY(page.elements, layout) +
      (isFlowContent ? contentGap(spec.type, spec.data, layout.unit, hasPreviousContent) : 0);
    const remaining = maxBottom - startY;

    if (startY + layout.unit > maxBottom) {
      appendPage();
      continue;
    }

    const tooTall = startY + aligned.height > maxBottom;
    if (tooTall) {
      const fitsOnFreshPage = aligned.height <= usable;
      if (fitsOnFreshPage) {
        if (startY !== layout.top) {
          appendPage();
          continue;
        }
      } else if (splittableTypes.has(spec.type)) {
        if (startY !== layout.top) {
          appendPage();
          continue;
        }
        const split = splitSpec(spec, layout, remaining, maxBottom);
        if (split) {
          const headAligned = alignElementToTemplate({
            type: split.head.type,
            x: layout.left,
            y: layout.top,
            width: split.head.width ?? layout.width,
            height: split.head.height ?? layout.unit,
            data: split.head.data,
          }, layout);
          pushElement(page, {
            ...headAligned,
            y: startY,
            ...(spec.preview ? { preview: true } : {}),
          } as Omit<NotebookElement, "id">);
          queue[0] = split.tail;
          continue;
        }
        aligned.height = Math.max(layout.unit, snapDown(usable, layout.unit));
      } else {
        if (startY !== layout.top) {
          appendPage();
          continue;
        }
        aligned.height = Math.max(layout.unit, snapDown(usable, layout.unit));
      }
    }

    pushElement(page, {
      ...aligned,
      y: startY,
      ...(spec.preview ? { preview: true } : {}),
    } as Omit<NotebookElement, "id">);
    queue.shift();
  }

  return { pages: result, pageIndex, created };
}
