export type AiSelectableElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  data: Record<string, unknown>;
};

export type AiSelectionPayload = {
  text: string;
  files: { name: string; url: string }[];
  images: { name: string; url: string }[];
};

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asList(value: unknown) {
  return Array.isArray(value) ? value.map((item) => asString(item)).filter(Boolean) : [];
}

function strokeBox(element: AiSelectableElement) {
  const points = Array.isArray(element.data?.points) ? (element.data.points as { x?: unknown; y?: unknown }[]) : [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    const px = Number(point.x);
    const py = Number(point.y);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    left = Math.min(left, px);
    top = Math.min(top, py);
    right = Math.max(right, px);
    bottom = Math.max(bottom, py);
  }
  if (!Number.isFinite(left)) return { x: element.x, y: element.y, r: element.x + element.width, b: element.y + element.height };
  return { x: left, y: top, r: right, b: bottom };
}

export function selectionBox(elements: AiSelectableElement[]) {
  if (!elements.length) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const element of elements) {
    const box = element.type === "stroke"
      ? strokeBox(element)
      : { x: element.x, y: element.y, r: element.x + element.width, b: element.y + element.height };
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.r);
    bottom = Math.max(bottom, box.b);
  }
  const x = Math.max(0, Math.min(510, left));
  const y = Math.max(0, Math.min(720, top));
  const r = Math.max(x + 1, Math.min(510, right));
  const b = Math.max(y + 1, Math.min(720, bottom));
  return { x, y, right: r, bottom: b, width: r - x, height: b - y };
}

function describeDiagram(data: Record<string, unknown>) {
  const title = asString(data.title) || "Diagram";
  const layout = asString(data.layout) || "diagram";
  const nodes = Array.isArray(data.nodes)
    ? (data.nodes as { id?: unknown; label?: unknown; icon?: unknown; details?: unknown }[])
    : [];
  const labelById = new Map<string, string>();
  const lines = nodes.map((node) => {
    const id = asString(node.id);
    const label = asString(node.label) || "Topic";
    if (id) labelById.set(id, label);
    const icon = asString(node.icon);
    const details = asList(node.details);
    return `- ${label}${icon ? ` (${icon})` : ""}${details.length ? `: ${details.join("; ")}` : ""}`;
  });
  const edges = Array.isArray(data.edges) ? (data.edges as { from?: unknown; to?: unknown; label?: unknown }[]) : [];
  const links = edges.map((edge) => {
    const from = labelById.get(asString(edge.from)) ?? asString(edge.from);
    const to = labelById.get(asString(edge.to)) ?? asString(edge.to);
    const label = asString(edge.label);
    return from && to ? `${from} -> ${to}${label ? ` (${label})` : ""}` : "";
  }).filter(Boolean);
  return [`Diagram "${title}" (${layout}):`, ...lines, links.length ? `Connections: ${links.join(", ")}` : ""].filter(Boolean).join("\n");
}

export function describeElement(element: AiSelectableElement): string {
  const data = element.data ?? {};
  switch (element.type) {
    case "text":
      return `Text: ${asString(data.text)}`;
    case "sticky":
      return `Sticky note: ${asString(data.text)}`;
    case "list":
      return `Bullet list:\n${asList(data.items).map((item) => `- ${item}`).join("\n")}`;
    case "ordered":
      return `Numbered list:\n${asList(data.items).map((item, index) => `${index + 1}. ${item}`).join("\n")}`;
    case "checklist":
      return `Checklist:\n${asList(data.items).map((item) => `[ ] ${item}`).join("\n")}`;
    case "table": {
      const rows = Array.isArray(data.rows) ? (data.rows as unknown[][]) : [];
      return `Table:\n${rows.map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? "")).join(" | ") : "")).join("\n")}`;
    }
    case "code":
      return `Code:\n${asString(data.code)}`;
    case "equation":
      return `Equation: ${asString(data.equation)}`;
    case "link":
      return `Link: ${asString(data.title) || asString(data.url)} (${asString(data.url)})`;
    case "diagram":
      return describeDiagram(data);
    case "image":
      return `Image: ${asString(data.name) || "uploaded image"}`;
    case "file":
      return `Uploaded file: ${asString(data.name) || "document"}`;
    case "shape":
      return `Drawn shape: ${asString(data.shape) || "shape"}`;
    case "stroke": {
      const points = Array.isArray(data.points) ? data.points : [];
      const box = strokeBox(element);
      const width = Math.round(box.r - box.x);
      const height = Math.round(box.b - box.y);
      const kind = asString(data.kind) || "pen";
      return `Hand-drawn ink (${kind}): ${points.length} points, about ${width} by ${height} pixels near x ${Math.round(box.x)}, y ${Math.round(box.y)}. The user made this drawing or handwriting by hand.`;
    }
    default:
      return `${element.type}: ${JSON.stringify(data).slice(0, 300)}`;
  }
}

export function buildAiSelection(elements: AiSelectableElement[], pageContext?: string): AiSelectionPayload {
  const files: { name: string; url: string }[] = [];
  const images: { name: string; url: string }[] = [];
  for (const element of elements) {
    const data = element.data ?? {};
    const url = asString(data.url);
    const name = asString(data.name);
    if (!url) continue;
    const remote = /^https?:\/\//i.test(url) || url.startsWith("/");
    if (element.type === "image" && (remote || url.startsWith("data:image/"))) images.push({ name: name || "image", url });
    if (!remote) continue;
    if (element.type === "file" && /\.(pdf|docx?|txt)$/i.test(name)) files.push({ name, url });
  }
  const parts = elements.map(describeElement).filter(Boolean);
  const hasInk = elements.some((element) => element.type === "stroke" || element.type === "shape");
  let text = parts.join("\n\n");
  if (hasInk && pageContext && pageContext.trim() && pageContext !== "The page is empty.") {
    text += `\n\nOther content on the same page (for context):\n${pageContext}`;
  }
  return { text, files: files.slice(0, 4), images: images.slice(0, 4) };
}
