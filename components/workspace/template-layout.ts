import { DEFAULT_NOTE_FONT_ID, isFontableType, noteFontFamily } from "./fonts";

export const PAGE_WIDTH = 510;
export const PAGE_HEIGHT = 720;

export type TemplateKind = "blank" | "lined" | "grid" | "dotted" | "cornell" | "planner" | "structured";

export type TemplateLayout = {
  kind: TemplateKind;
  unit: number;
  left: number;
  top: number;
  width: number;
  fontSize: number;
  paddingX: number;
};

const fullWidthTypes = new Set(["code", "table", "equation", "list", "ordered", "checklist", "link", "image", "file", "diagram"]);

function fittedTextWidth(data: Record<string, unknown>, layout: TemplateLayout) {
  const lines = String(data.text ?? "").split("\n");
  const fontSizeValue = Number(data.fontSize);
  const fontSize = Number.isFinite(fontSizeValue) && fontSizeValue > 0 ? fontSizeValue : layout.fontSize;
  let measured = Math.max(0, ...lines.map((line) => line.length * fontSize * 0.58));
  if (typeof document !== "undefined") {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      const family = noteFontFamily(data.font).replace(/var\([^)]*\),?\s*/g, "");
      context.font = `${data.heading === true ? 350 : 300} ${fontSize}px ${family}`;
      if (context.font.includes(`${fontSize}px`)) measured = Math.max(0, ...lines.map((line) => context.measureText(line).width));
    }
  }
  const padding = typeof data.padding === "string" ? 20 : layout.paddingX * 2 + 20;
  return Math.min(layout.width, Math.max(layout.unit * 3, Math.ceil((measured + padding) / layout.unit) * layout.unit));
}

export function getTemplateLayout(template: string): TemplateLayout {
  const value = (template ?? "").toLowerCase();
  if (value.includes("lined")) {
    return { kind: "lined", unit: 20, left: 100, top: 32, width: 406, fontSize: 16, paddingX: 4 };
  }
  if (value.includes("grid")) {
    return { kind: "grid", unit: 18, left: 18, top: 18, width: 468, fontSize: 12, paddingX: 4 };
  }
  if (value.includes("dotted")) {
    return { kind: "dotted", unit: 28, left: 28, top: 28, width: 448, fontSize: 14, paddingX: 4 };
  }
  if (value.includes("cornell")) {
    return { kind: "cornell", unit: 24, left: 192, top: 26, width: 286, fontSize: 14, paddingX: 2 };
  }
  if (
    value.includes("planner") ||
    value.includes("planning") ||
    value.includes("daily") ||
    value.includes("weekly") ||
    value.includes("monthly")
  ) {
    return { kind: "planner", unit: 24, left: 36, top: 56, width: 420, fontSize: 14, paddingX: 4 };
  }
  if (
    value.includes("study") ||
    value.includes("research") ||
    value.includes("technical") ||
    value.includes("brainstorm") ||
    value.includes("idea") ||
    value.includes("journal") ||
    value.includes("content") ||
    value.includes("notes")
  ) {
    return { kind: "structured", unit: 28, left: 48, top: 48, width: 392, fontSize: 15, paddingX: 4 };
  }
  return { kind: "blank", unit: 28, left: 56, top: 56, width: 392, fontSize: 15, paddingX: 4 };
}

export function snapUp(value: number, unit: number) {
  return Math.ceil(value / unit) * unit;
}

export function snapDown(value: number, unit: number) {
  return Math.floor(value / unit) * unit;
}

export function alignElementToTemplate(
  input: { type: string; x: number; y: number; width: number; height: number; data: Record<string, unknown> },
  layout: TemplateLayout,
) {
  const fullWidth = fullWidthTypes.has(input.type);
  const right = layout.left + layout.width;
  let width: number;
  let x: number;

  if (input.type === "text") {
    width = input.data.widthFixed === true
      ? Math.max(40, Math.min(input.width, layout.width))
      : fittedTextWidth(input.data, layout);
    const requestedX = input.data.positionFixed === true
      ? input.x
      : layout.left + Math.round((input.x - layout.left) / layout.unit) * layout.unit;
    x = Math.min(Math.max(requestedX, 0), Math.max(0, right - width));
  } else if (fullWidth) {
    // Diagrams need the whole sheet so branch labels and details remain readable.
    x = input.type === "diagram" ? 18 : layout.left;
    width = input.type === "diagram" ? PAGE_WIDTH - 36 : layout.width;
  } else {
    const requestedWidth = Math.min(Math.max(input.width, layout.unit * 2), layout.width);
    const snappedX = layout.left + Math.round((input.x - layout.left) / layout.unit) * layout.unit;
    const minX = layout.left;
    const maxX = Math.max(minX, right - Math.max(layout.unit, snapDown(requestedWidth, layout.unit)));
    x = Math.min(Math.max(snappedX, minX), maxX);
    width = Math.max(layout.unit, snapDown(Math.min(requestedWidth, right - x), layout.unit));
  }

  const requestedY = input.type === "text" && input.data.positionFixed === true
    ? input.y
    : layout.top + Math.round((input.y - layout.top) / layout.unit) * layout.unit;
  const y = Math.min(Math.max(requestedY, input.type === "text" && input.data.positionFixed === true ? 0 : layout.top), Math.max(layout.top, PAGE_HEIGHT - layout.unit));
  let height = snapUp(Math.max(input.height, layout.unit), layout.unit);
  if (y + height > PAGE_HEIGHT) {
    height = Math.max(layout.unit, snapDown(PAGE_HEIGHT - y, layout.unit));
  }

  const data = { ...input.data };
  if (input.type === "text") {
    if (data.fontSize === undefined) data.fontSize = layout.fontSize;
    if (data.lineHeight === undefined) data.lineHeight = layout.unit;
    if (data.padding === undefined) data.padding = "3px 8px";
  } else if (input.type === "list" || input.type === "ordered" || input.type === "checklist") {
    if (data.fontSize === undefined) data.fontSize = layout.fontSize;
    if (data.rowHeight === undefined) data.rowHeight = layout.unit;
  }
  if (isFontableType(input.type) && data.font === undefined) data.font = DEFAULT_NOTE_FONT_ID;

  return { type: input.type, x, y, width, height, data };
}

export function nextContentStartY(
  elements: { type: string; x: number; y: number; width: number; height: number }[],
  layout: TemplateLayout,
) {
  const right = layout.left + layout.width;
  let bottom = layout.top;
  let found = false;
  for (const element of elements) {
    if (element.type === "stroke") continue;
    const overlapsX = element.x < right && element.x + element.width > layout.left;
    if (!overlapsX) continue;
    bottom = Math.max(bottom, element.y + element.height);
    found = true;
  }
  if (!found) return layout.top;
  const bottomFromTop = Math.max(0, bottom - layout.top);
  // Continue on the next ruled row after the occupied element. Adding a full
  // extra unit here skipped a blank row after every AI inserted block.
  return layout.top + snapUp(bottomFromTop, layout.unit);
}

export function contentGap(type: string, data: Record<string, unknown>, unit: number, hasPreviousContent: boolean) {
  if (!hasPreviousContent) return 0;
  return type === "text" && data.heading === true ? unit * 3 : unit;
}
