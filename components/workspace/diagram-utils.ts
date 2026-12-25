export type DiagramShape = "box" | "pill" | "diamond" | "circle";
export type DiagramLayout = "mindmap" | "flow" | "cycle" | "layers" | "grid";

export type DiagramNode = {
  id: string;
  label: string;
  x: number;
  y: number;
  shape: DiagramShape;
  color: string;
  icon?: string;
  details: string[];
  center: boolean;
};

export type DiagramEdge = {
  from: string;
  to: string;
  label?: string;
  color?: string;
};

export type DiagramData = {
  title?: string;
  layout: DiagramLayout;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
};

export type DiagramTheme = {
  border: string;
  soft: string;
  text: string;
};

export const themes: Record<string, DiagramTheme> = {
  blue: { border: "#3b82f6", soft: "#eff6ff", text: "#1d4ed8" },
  green: { border: "#22c55e", soft: "#f0fdf4", text: "#15803d" },
  orange: { border: "#f97316", soft: "#fff7ed", text: "#c2410c" },
  purple: { border: "#8b5cf6", soft: "#f5f3ff", text: "#6d28d9" },
  pink: { border: "#ec4899", soft: "#fdf2f8", text: "#be185d" },
  teal: { border: "#14b8a6", soft: "#f0fdfa", text: "#0f766e" },
  red: { border: "#ef4444", soft: "#fef2f2", text: "#b91c1c" },
  yellow: { border: "#eab308", soft: "#fefce8", text: "#a16207" },
  indigo: { border: "#6366f1", soft: "#eef2ff", text: "#4338ca" },
  cyan: { border: "#06b6d4", soft: "#ecfeff", text: "#0e7490" },
  slate: { border: "#64748b", soft: "#f8fafc", text: "#334155" },
};

const fallbackColors = ["blue", "green", "orange", "purple", "pink", "teal", "red", "yellow"];
const themeKeys = Object.keys(themes);

export function getColorTheme(value: unknown, index: number): DiagramTheme {
  const raw = String(value ?? "").trim().toLowerCase();
  if (themes[raw]) return themes[raw];
  const matchedKey = themeKeys.find((key) => raw.includes(key));
  if (matchedKey) return themes[matchedKey];
  if (/^#[0-9a-f]{6}$/i.test(raw)) return { border: raw, soft: `${raw}22`, text: "#1f2937" };
  if (raw.startsWith("rgb")) return { border: raw, soft: "#f8fafc", text: "#1f2937" };
  return themes[fallbackColors[index % fallbackColors.length]];
}

function normalizeShape(value: unknown): DiagramShape {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "pill" || raw === "rounded" || raw === "capsule" || raw === "cloud" || raw === "bubble") return "pill";
  if (raw === "diamond" || raw === "decision" || raw === "rhombus") return "diamond";
  if (raw === "circle" || raw === "ellipse" || raw === "oval") return "circle";
  return "box";
}

function normalizeLayout(value: unknown, nodes: DiagramNode[], edges: DiagramEdge[]): DiagramLayout {
  const raw = String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (raw.includes("mind") || raw.includes("radial") || raw.includes("infographic") || raw.includes("concept")) return "mindmap";
  if (raw.includes("cycle") || raw.includes("circular") || raw.includes("loop")) return "cycle";
  if (raw.includes("layer") || raw.includes("stack") || raw.includes("hierarch") || raw.includes("tree")) return "layers";
  if (raw.includes("grid") || raw.includes("compare") || raw.includes("column") || raw.includes("quadrant")) return "grid";
  if (raw.includes("flow") || raw.includes("process") || raw.includes("sequence")) return "flow";
  if (nodes.some((node) => node.center)) return "mindmap";
  if (nodes.length > 2 && edges.length >= nodes.length && nodes.every((node) => edges.some((edge) => edge.to === node.id) && edges.some((edge) => edge.from === node.id))) return "cycle";
  return nodes.length > 2 && edges.some((edge) => edge.from === nodes[0].id) && edges.length >= nodes.length - 1 && nodes.every((node, index) => index === 0 || edges.some((edge) => edge.to === node.id))
    ? "mindmap"
    : "flow";
}

function findNodeId(nodes: DiagramNode[], reference: string) {
  const ref = reference.trim().toLowerCase();
  if (!ref) return undefined;
  const exact = nodes.find((node) => node.id.toLowerCase() === ref || node.label.toLowerCase() === ref);
  if (exact) return exact.id;
  const index = Number(ref);
  if (Number.isInteger(index) && index >= 1 && index <= nodes.length) return nodes[index - 1].id;
  return nodes.find((node) => node.label.toLowerCase().includes(ref) || ref.includes(node.label.toLowerCase()))?.id;
}

export function normalizeDiagram(raw: unknown): DiagramData {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawNodes = Array.isArray(source.nodes) ? source.nodes : [];
  const nodes: DiagramNode[] = [];
  rawNodes.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const node = item as Record<string, unknown>;
    const label = String(node.label ?? node.text ?? node.name ?? `Step ${index + 1}`).trim() || `Step ${index + 1}`;
    const rawDetails = node.details ?? node.bullets ?? node.points ?? node.items;
    const details = Array.isArray(rawDetails)
      ? rawDetails.map((detail) => String(detail).trim()).filter(Boolean)
      : typeof rawDetails === "string"
        ? rawDetails.split(/\r?\n/).map((detail) => detail.trim()).filter(Boolean)
        : [];
    const iconValue = node.icon ?? node.emoji;
    nodes.push({
      id: String(node.id ?? `n${index + 1}`),
      label,
      x: node.x !== undefined && node.x !== null && Number.isFinite(Number(node.x)) ? Math.min(96, Math.max(4, Number(node.x))) : Number.NaN,
      y: node.y !== undefined && node.y !== null && Number.isFinite(Number(node.y)) ? Math.min(94, Math.max(6, Number(node.y))) : Number.NaN,
      shape: normalizeShape(node.shape),
      color: typeof node.color === "string" ? node.color.trim() : "",
      icon: iconValue !== undefined && String(iconValue).trim() ? String(iconValue).trim() : undefined,
      details,
      center: node.center === true || node.central === true || node.main === true,
    });
  });

  const rawEdges = Array.isArray(source.edges) ? source.edges : [];
  let edges: DiagramEdge[] = rawEdges.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const edge = item as Record<string, unknown>;
    const from = findNodeId(nodes, String(edge.from ?? edge.source ?? edge.start ?? ""));
    const to = findNodeId(nodes, String(edge.to ?? edge.target ?? edge.end ?? ""));
    if (!from || !to || from === to) return [];
    const label = edge.label ?? edge.text;
    return [{
      from,
      to,
      label: label !== undefined && String(label).trim() ? String(label).trim() : undefined,
      color: typeof edge.color === "string" && edge.color.trim() ? edge.color.trim() : undefined,
    }];
  });

  const title = typeof source.title === "string" && source.title.trim() ? source.title.trim() : undefined;
  let layout = normalizeLayout(source.layout, nodes, edges);
  // Agent diagrams use the notebook's hub-and-branch infographic style by default.
  // A generated "cycle" often places large cards around a loop and makes them overlap;
  // keep the cycle stages but present them as branches around the named topic instead.
  if (layout === "cycle" && nodes.length > 2) {
    const center = nodes.find((node) => node.center);
    if (!center) {
      const centerId = "diagram-center";
      const centerLabel = title || "Overview";
      nodes.unshift({
        id: centerId,
        label: centerLabel,
        x: Number.NaN,
        y: Number.NaN,
        shape: "pill",
        color: "blue",
        details: [],
        center: true,
      });
      edges = nodes.slice(1).map((node) => ({ from: centerId, to: node.id }));
    }
    layout = "mindmap";
  }
  if (layout === "mindmap" && nodes.length > 1) {
    const center = nodes.find((node) => node.center) ?? nodes.find((node) => !edges.some((edge) => edge.to === node.id)) ?? nodes[0];
    center.center = true;
    if (!edges.length) {
      edges = nodes.filter((node) => node.id !== center.id).map((node) => ({ from: center.id, to: node.id }));
    }
  } else if (layout === "cycle" && nodes.length > 2 && !edges.length) {
    edges = nodes.map((node, index) => ({ from: node.id, to: nodes[(index + 1) % nodes.length].id }));
  } else if (layout !== "mindmap") {
    layout = layout === "flow" || layout === "cycle" || layout === "layers" || layout === "grid" ? layout : "flow";
  }

  return { title, layout, nodes, edges };
}

export function parseDiagramBlocks(content: string): DiagramData[] {
  const diagrams: DiagramData[] = [];
  const pattern = /```diagram\s*([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content))) {
    const body = match[1].trim();
    if (!body) continue;
    try {
      const diagram = normalizeDiagram(JSON.parse(body));
      if (diagram.nodes.length) diagrams.push(diagram);
    } catch {}
  }
  return diagrams;
}

export function estimateDiagramHeight(data: unknown, layout: { unit: number }): number {
  const raw = (data && typeof data === "object" ? data : {}) as { layout?: unknown; nodes?: unknown };
  if (String(raw.layout ?? "").trim().toLowerCase() === "mindmap") {
    const total = Array.isArray(raw.nodes) ? raw.nodes.length : 4;
    const perSide = Math.max(1, Math.ceil(Math.max(1, total - 1) / 2));
    const perCard = Math.max(layout.unit * 6, 150);
    const rawHeight = 26 + perSide * (perCard + 10) + 10;
    return Math.ceil(rawHeight / layout.unit) * layout.unit;
  }
  return Math.max(layout.unit * 8, 240);
}
