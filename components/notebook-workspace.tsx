"use client";

import "katex/dist/katex.min.css";
import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon, ViewSidebarLeftIcon, Cursor01Icon, TextIcon, StickyNote01Icon,
  ImageUploadIcon, FileUploadIcon, ZoomInIcon, ZoomOutIcon, PlusIcon,
  MoreVerticalIcon, PenTool01Icon, SquareIcon,
  UndoIcon, RedoIcon, Link01Icon,
  CursorMagicSelection01Icon, BulbIcon, ChatQuestion01Icon, Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { BlockMath } from "react-katex";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Group as PanelGroup, Panel, Separator as PanelResizeHandle } from "react-resizable-panels";
import { WorkspaceHeaderActions } from "@/components/workspace/workspace-header";
import { AgentPanel } from "@/components/workspace/agent-panel";
import { DiagramView } from "@/components/workspace/diagram-view";
import { summarizeElements, type NotebookPage as AgentNotebookPage } from "@/components/workspace/use-notebook-doc";
import { DEFAULT_NOTE_FONT_ID, NOTE_FONTS, isFontableType, normalizeNoteFont, noteFontFamily } from "@/components/workspace/fonts";
import { buildAiSelection, selectionBox } from "@/components/workspace/ai-selection";
import { alignElementToTemplate, contentGap, getTemplateLayout, snapUp } from "@/components/workspace/template-layout";
import { estimateContentHeight, normalizeFlowData } from "@/components/workspace/page-pagination";
import { ExportNotebookDialog } from "@/components/workspace/export-notebook-dialog";
import { Download } from "lucide-react";
import { isSafeHttpUrl } from "@/lib/url-safety-client";

type ElementData = Record<string, unknown>;
type EditorElement = { id: string; type: string; x: number; y: number; width: number; height: number; data: ElementData };
type EditorPage = { id: number | string; template: string; elements: EditorElement[] };
type Props = {
  notebookId: number;
  notebookName: string;
  template: string;
  initialPages?: EditorPage[];
};
type Tool = "select" | "hand" | "lasso" | "text" | "sticky" | "shape" | "pen" | "pencil" | "highlighter" | "eraser" | "ai";
type DrawingTool = "pen" | "pencil" | "highlighter" | "eraser" | "lasso";
type StrokePoint = { x: number; y: number; pressure: number };

const colors = ["#fff2a8", "#ffd6d6", "#d6edff", "#dff5d8"];
const flowTextTypes = new Set(["text", "list", "ordered", "checklist"]);

function editableElementText(element: EditorElement): string | null {
  const data = element.data;
  if (element.type === "text" || element.type === "sticky") return String(data.text ?? "");
  if (element.type === "shape") return String(data.label ?? data.text ?? "");
  if (element.type === "diagram") return JSON.stringify({ title: data.title, layout: data.layout, nodes: data.nodes, edges: data.edges }, null, 2);
  if (element.type === "code") return String(data.code ?? "");
  if (element.type === "equation") return String(data.equation ?? "");
  if (element.type === "link") return String(data.title ?? "");
  if (element.type === "image" || element.type === "file") return String(data.name ?? "");
  if (element.type === "list" || element.type === "ordered" || element.type === "checklist") return Array.isArray(data.items) ? data.items.map(String).join("\n") : "";
  if (element.type === "table") return Array.isArray(data.rows) ? (data.rows as unknown[][]).map((row) => row.map(String).join("\t")).join("\n") : "";
  return null;
}

function editableElementData(element: EditorElement, value: string): ElementData | null {
  if (element.type === "text" || element.type === "sticky") return { ...element.data, text: value };
  if (element.type === "shape") return { ...element.data, label: value };
  if (element.type === "diagram") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      const diagram = parsed as Record<string, unknown>;
      if (diagram.nodes !== undefined && !Array.isArray(diagram.nodes)) return null;
      if (diagram.edges !== undefined && !Array.isArray(diagram.edges)) return null;
      return { ...element.data, ...diagram };
    } catch {
      return null;
    }
  }
  if (element.type === "code") return { ...element.data, code: value };
  if (element.type === "equation") return { ...element.data, equation: value };
  if (element.type === "link") return { ...element.data, title: value };
  if (element.type === "image" || element.type === "file") return { ...element.data, name: value };
  if (element.type === "list" || element.type === "ordered" || element.type === "checklist") return { ...element.data, items: value.split(/\r?\n/) };
  if (element.type === "table") return { ...element.data, rows: value.split(/\r?\n/).map((row) => row.split("\t")) };
  return null;
}

function repairLinedPageFlow(page: EditorPage): EditorPage {
  const layout = getTemplateLayout(page.template);
  if (layout.kind !== "lined") return page;
  const ordered = page.elements.filter((element) => element.type !== "stroke").sort((a, b) => a.y - b.y);
  const contentElements = ordered.filter((element) => flowTextTypes.has(element.type));
  const likelyAgentFlow = contentElements.filter((element) =>
    element.x === layout.left && element.width >= layout.width - layout.unit * 2,
  );
  // Leave hand-positioned text boxes alone. Agent output uses the page margin
  // and nearly the full writing width, so a run of those elements is safe to
  // compact and normalize.
  if (likelyAgentFlow.length < 3 || likelyAgentFlow.length < contentElements.length * 0.75) return page;
  let expectedY = layout.top;
  let hasBrokenFlow = false;
  let hasPreviousAgentText = false;
  for (const element of ordered) {
    const isAgentText = likelyAgentFlow.some((candidate) => candidate.id === element.id);
    const data = isAgentText ? normalizeFlowData(element.type, element.data) : element.data;
    const height = isAgentText
      ? estimateContentHeight(element.type, data, layout) ?? element.height
      : element.height;
    const requiredGap = isAgentText ? contentGap(element.type, data, layout.unit, hasPreviousAgentText) : 0;
    if (isAgentText && (
      element.x !== layout.left ||
      element.width < layout.width - 2 ||
      element.y < expectedY + requiredGap - 1 ||
      element.y > expectedY + requiredGap + layout.unit * 2
    )) {
      hasBrokenFlow = true;
    }
    if (isAgentText) hasPreviousAgentText = true;
    expectedY = Math.max(expectedY, element.y + height);
  }
  if (!hasBrokenFlow) return page;

  let cursor = layout.top;
  let hasPlacedAgentText = false;
  const replacements = new Map<string, EditorElement>();
  for (const element of ordered) {
    const isAgentText = likelyAgentFlow.some((candidate) => candidate.id === element.id);
    if (!isAgentText) {
      cursor = Math.max(cursor, element.y + element.height);
      continue;
    }
    const data = normalizeFlowData(element.type, element.data);
    const y = layout.top + snapUp(Math.max(0, cursor - layout.top), layout.unit) +
      contentGap(element.type, data, layout.unit, hasPlacedAgentText);
    const height = estimateContentHeight(element.type, data, layout) ?? element.height;
    replacements.set(String(element.id), { ...element, x: layout.left, y, width: layout.width, height, data });
    cursor = y + height;
    hasPlacedAgentText = true;
  }
  return { ...page, elements: page.elements.map((element) => replacements.get(String(element.id)) ?? element) };
}

export function NotebookWorkspace({ notebookId, notebookName, template, initialPages }: Props) {
  const [pages, setPages] = useState<EditorPage[]>(initialPages?.length ? initialPages : [{ id: "page-1", template, elements: [] }]);
  const [activePage, setActivePage] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  const [trayTool, setTrayTool] = useState<DrawingTool>("pen");
  const [trayOpen, setTrayOpen] = useState(false);
  const [drawSettings, setDrawSettings] = useState({
    pen: { color: "#2563eb", width: 3 },
    pencil: { color: "#334155", width: 2 },
    highlighter: { color: "#fde047", width: 14, opacity: 0.35 },
    eraser: { width: 24, mode: "stroke" as "stroke" | "pixel" },
  });
  const drawing = useRef<{ pre: EditorPage[]; elementId: string } | null>(null);
  const [shape, setShape] = useState("rectangle");
  const [stickyColor, setStickyColor] = useState(colors[0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const selectedElement = pages[activePage]?.elements.find((element) => element.id === selected);
  const [aiSelected, setAiSelected] = useState<string[]>([]);
  const [quickNote, setQuickNote] = useState<{ pageIndex: number; x: number; y: number; status: "loading" | "done" | "error"; text: string } | null>(null);
  const [aiRect, setAiRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [pendingSelection, setPendingSelection] = useState<{ key: number; elements: EditorElement[] } | null>(null);
  const activePageElements = pages[activePage]?.elements ?? [];
  const aiElements = activePageElements.filter((element) => aiSelected.includes(element.id));
  const aiBox = selectionBox(aiElements);
  const [zoom, setZoom] = useState(100);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [agentOpen, setAgentOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [saving, setSaving] = useState<"Saving…" | "Saved">("Saved");
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragPreview, setDragPreview] = useState<{ id: string; element: EditorElement; template: string; left: number; top: number; width: number; height: number; scaleX: number; scaleY: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const history = useRef<EditorPage[][]>([]);
  const future = useRef<EditorPage[][]>([]);
  const drag = useRef<{ id: string; element: EditorElement; sourcePageIndex: number; startX: number; startY: number; x: number; y: number; width: number; height: number; pageIndex: number; offsetX: number; offsetY: number; transition?: { from: number; to: number; direction: -1 | 1 }; resize?: boolean } | null>(null);
  const panDrag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const lassoDrag = useRef<{ x: number; y: number } | null>(null);
  const [lassoRect, setLassoRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const copiedElement = useRef<EditorElement | null>(null);
  const pastePoint = useRef<{ pageIndex: number; x: number; y: number } | null>(null);
  const pagesRef = useRef(pages);
  useEffect(() => { pagesRef.current = pages; }, [pages]);
  const repairedLayouts = useRef(false);
  useEffect(() => {
    if (repairedLayouts.current) return;
    repairedLayouts.current = true;
    setPages((current) => {
      let changed = false;
      const next = current.map((page) => {
        const normalized = { ...page, elements: page.elements.map((element) => {
          if (element.type !== "text") return element;
          const data = normalizeFlowData("text", element.data);
          if (data.text === element.data.text) return element;
          changed = true;
          return { ...element, height: estimateContentHeight("text", data, getTemplateLayout(page.template)) ?? element.height, data };
        }) };
        const repaired = repairLinedPageFlow(normalized);
        changed ||= repaired !== page;
        return repaired;
      });
      return changed ? next : current;
    });
  }, []);
  const activePageRef = useRef(activePage);
  useEffect(() => { activePageRef.current = activePage; }, [activePage]);
  const aiDrag = useRef<{ x: number; y: number; rect: DOMRect; pageIndex: number } | null>(null);
  const aiRectRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const explainReq = useRef(0);
  const pendingKey = useRef(0);

  useEffect(() => {
    if (tool !== "ai") {
      setAiSelected([]);
      setQuickNote(null);
      setAiRect(null);
      aiDrag.current = null;
      aiRectRef.current = null;
    }
  }, [tool]);
  useEffect(() => {
    setAiSelected([]);
    setQuickNote(null);
    setAiRect(null);
    aiDrag.current = null;
    aiRectRef.current = null;
  }, [activePage]);

  function snapshot(next: EditorPage[]) {
    history.current.push(JSON.parse(JSON.stringify(pagesRef.current)));
    if (history.current.length > 60) history.current.shift();
    future.current = [];
    setPages(next);
  }
  function undo() {
    const previous = history.current.pop();
    if (!previous) return;
    future.current.push(JSON.parse(JSON.stringify(pages)));
    setPages(previous);
  }
  function redo() {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(JSON.parse(JSON.stringify(pages)));
    setPages(next);
  }
  function updateActive(updater: (page: EditorPage) => EditorPage) {
    setPages((current) => current.map((page, index) => index === activePage ? updater(page) : page));
  }
  function addElement(element: Omit<EditorElement, "id">) {
    snapshot(pages.map((page, index) => index === activePage ? { ...page, elements: [...page.elements, { ...element, id: crypto.randomUUID() }] } : page));
  }
  function setSelectedFont(font: string) {
    if (!selected) return;
    snapshot(pages.map((page, index) => index === activePage ? {
      ...page,
      elements: page.elements.map((element) => element.id === selected ? { ...element, data: { ...element.data, font } } : element),
    } : page));
  }

  useEffect(() => {
    setSaving("Saving…");
    const timer = window.setTimeout(async () => {
      await fetch(`/api/notebooks/${notebookId}/state`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pages: pages.map((page) => ({
            template: page.template,
            elements: page.elements.map(({ id, type, x, y, width, height, data }) => ({ id, type, x, y, width, height, data })),
          })),
        }),
      }).catch(() => undefined);
      setSaving("Saved");
    }, 700);
    return () => window.clearTimeout(timer);
  }, [pages, notebookId]);

  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;
      if (event.code === "Space") { event.preventDefault(); setSpaceDown(true); }
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "c" && selected) {
        const element = pages[activePage]?.elements.find((item) => item.id === selected);
        if (element) copiedElement.current = JSON.parse(JSON.stringify(element)) as EditorElement;
        event.preventDefault();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "v") {
        if (!copiedElement.current) return;
        event.preventDefault();
        const element = copiedElement.current;
        const target = pastePoint.current ?? { pageIndex: activePage, x: element.x + 20, y: element.y + 20 };
        const width = Math.min(element.width, 510);
        const height = Math.min(element.height, 720);
        const pasted: EditorElement = {
          ...JSON.parse(JSON.stringify(element)) as EditorElement,
          id: crypto.randomUUID(),
          x: Math.max(0, Math.min(510 - width, target.x)),
          y: Math.max(0, Math.min(720 - height, target.y)),
          width,
          height,
        };
        snapshot(pages.map((page, index) => index === target.pageIndex ? { ...page, elements: [...page.elements, pasted] } : page));
        setActivePage(target.pageIndex);
        setSelected(pasted.id);
        setTool("select");
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (selected) snapshot(pages.map((page, index) => index === activePage ? { ...page, elements: page.elements.filter((item) => item.id !== selected) } : page));
      }
      if (event.key === "Escape") { setTool("select"); setTrayOpen(false); }
      if (key === "v") setTool("select");
      if (key === "a") setTool("ai");
      if (key === "h") setTool("hand");
      if (key === "l") setTool("lasso");
      if (key === "p") { setTrayTool("pen"); setTool("pen"); }
      if (key === "b") { setTrayTool("pencil"); setTool("pencil"); }
      if (key === "e") { setTrayTool("eraser"); setTool("eraser"); }
      if (key === "t") setTool("text");
      if (key === "n") setTool("sticky");
      if (key === "s") setTool("shape");
    }
    function keyUp(event: KeyboardEvent) { if (event.code === "Space") setSpaceDown(false); }
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); };
  });

  async function upload(file: File, kind: "image" | "file") {
    const response = await fetch("/api/notebooks/upload-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: file.type, name: file.name, size: file.size, folder: "assets", notebookId }) });
    const upload = await response.json();
    if (!response.ok) return;
    await fetch(upload.url, { method: "PUT", headers: { "content-type": file.type }, body: file });
    addElement({
      type: kind,
      x: 170, y: 140,
      width: kind === "image" ? 220 : 260,
      height: kind === "image" ? 160 : 72,
      data: { url: upload.downloadUrl, name: file.name, key: upload.key },
    });
  }

  function canvasPointerDown(event: ReactPointerEvent, pageIndex: number) {
    setSelected(null);
    setEditingTextId(null);
    if (pageIndex !== activePage) setActivePage(pageIndex);
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (510 / rect.width);
    const y = (event.clientY - rect.top) * (720 / rect.height);
    pastePoint.current = { pageIndex, x, y };
    if (tool === "ai") {
      aiDrag.current = { x, y, rect, pageIndex };
      aiRectRef.current = { x, y, width: 0, height: 0 };
      setAiRect({ x, y, width: 0, height: 0 });
      return;
    }
    if (tool === "pen" || tool === "pencil" || tool === "highlighter") {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const id = crypto.randomUUID();
      const setting = tool === "pen" ? drawSettings.pen : tool === "pencil" ? drawSettings.pencil : drawSettings.highlighter;
      drawing.current = { pre: JSON.parse(JSON.stringify(pages)), elementId: id };
      const stroke: EditorElement = {
        id,
        type: "stroke",
        x: 0,
        y: 0,
        width: 510,
        height: 720,
        data: { kind: tool, points: [{ x, y, pressure: event.pressure || 0.5 }], color: setting.color, width: setting.width, opacity: tool === "highlighter" ? drawSettings.highlighter.opacity : 1 },
      };
      setPages((current) => current.map((page, index) => index === activePage || index === pageIndex ? { ...page, elements: [...page.elements, stroke] } : page));
      return;
    }
    if (tool === "eraser") {
      event.currentTarget.setPointerCapture(event.pointerId);
      eraseAt(x, y, pageIndex);
      drawing.current = { pre: JSON.parse(JSON.stringify(pages)), elementId: "" };
      return;
    }
    if (tool === "hand" || spaceDown) {
      panDrag.current = { startX: event.clientX, startY: event.clientY, x: pan.x, y: pan.y };
      return;
    }
    if (tool === "lasso") {
      lassoDrag.current = { x, y };
      setLassoRect({ x, y, width: 0, height: 0 });
      return;
    }
    if (tool === "text") addElement({ type: "text", x, y, width: 220, height: 50, data: { text: "Type here" } });
    if (tool === "sticky") addElement({ type: "sticky", x, y, width: 170, height: 140, data: { text: "New note", color: stickyColor } });
    if (tool === "shape") addElement({ type: "shape", x, y, width: 140, height: 90, data: { shape } });
  }

  function eraseAt(x: number, y: number, pageIndex = activePage) {
    const radius = drawSettings.eraser.width / 2;
    setPages((current) => current.map((page, index) => index !== pageIndex ? page : {
      ...page,
      elements: page.elements.flatMap((element) => {
        if (element.type !== "stroke") return [element];
        const points = (element.data.points as StrokePoint[]) ?? [];
        if (drawSettings.eraser.mode === "stroke") {
          const hit = points.some((point, i) => {
            if (i === 0) return Math.hypot(point.x - x, point.y - y) < radius;
            const previous = points[i - 1];
            const dx = point.x - previous.x;
            const dy = point.y - previous.y;
            const lengthSq = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((x - previous.x) * dx + (y - previous.y) * dy) / lengthSq));
            return Math.hypot(previous.x + t * dx - x, previous.y + t * dy - y) < radius;
          });
          return hit ? [] : [element];
        }
        const kept = points.filter((point) => Math.hypot(point.x - x, point.y - y) >= radius);
        if (!kept.length) return [];
        if (kept.length === points.length) return [element];
        return [{ ...element, data: { ...element.data, points: kept } }];
      }),
    }));
  }

  function elementPointerDown(event: ReactPointerEvent, element: EditorElement, pageIndex = activePage) {
    // Drawing tools must pass through existing content so a new stroke can begin
    // anywhere on the page, including directly over an older stroke or note.
    if (tool === "pen" || tool === "pencil" || tool === "highlighter" || tool === "eraser") return;
    event.stopPropagation();
    // Pointer events from an active editor bubble through this wrapper. Keep
    // the editor open so caret placement and selection do not start a drag.
    if (editingTextId === element.id) return;
    if (tool === "ai") {
      event.preventDefault();
      explainReq.current += 1;
      setQuickNote(null);
      setAiSelected((current) => current.includes(element.id) ? current.filter((item) => item !== element.id) : [...current, element.id]);
      return;
    }
    if (pageIndex !== activePage) setActivePage(pageIndex);
    setEditingTextId(null);
    setSelected(element.id);
    // A placed shape or sticky note should be movable immediately, even if
    // its creation tool is still active. Clicking existing content switches
    // back to selection and starts the drag from that same pointer gesture.
    if (tool === "sticky" || tool === "shape" || tool === "text") setTool("select");
    else if (tool !== "select") return;
    event.preventDefault();
    const page = pages[pageIndex];
    const bounds = element.type === "text" && page ? alignElementToTemplate(element, getTemplateLayout(page.template)) : element;
    const paper = document.querySelector<HTMLElement>(`[data-notebook-page-index="${pageIndex}"]`);
    const paperRect = paper?.getBoundingClientRect();
    const scaleX = paperRect ? paperRect.width / 510 : zoom / 100;
    const scaleY = paperRect ? paperRect.height / 720 : zoom / 100;
    const localPointerX = paperRect ? (event.clientX - paperRect.left) / scaleX : bounds.x;
    const localPointerY = paperRect ? (event.clientY - paperRect.top) / scaleY : bounds.y;
    pastePoint.current = { pageIndex, x: localPointerX, y: localPointerY };
    const captureTarget = document.querySelector<HTMLElement>(".notebook-workspace-shell");
    captureTarget?.setPointerCapture(event.pointerId);
    drag.current = { id: element.id, element, sourcePageIndex: pageIndex, startX: event.clientX, startY: event.clientY, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, pageIndex, offsetX: localPointerX - bounds.x, offsetY: localPointerY - bounds.y };
  }
  function pointerMove(event: ReactPointerEvent) {
    if (drawing.current && (tool === "pen" || tool === "pencil" || tool === "highlighter" || tool === "eraser")) {
      const page = (event.target as HTMLElement).closest("section");
      if (page) {
        const rect = page.getBoundingClientRect();
        const x = (event.clientX - rect.left) * (510 / rect.width);
        const y = (event.clientY - rect.top) * (720 / rect.height);
        if (tool === "eraser") eraseAt(x, y, activePage);
        else {
          setPages((current) => current.map((pageState, index) => index !== activePage ? pageState : {
            ...pageState,
            elements: pageState.elements.map((element) => element.id === drawing.current?.elementId
              ? { ...element, data: { ...element.data, points: [...((element.data.points as StrokePoint[]) ?? []), { x, y, pressure: event.pressure || 0.5 }] } }
              : element),
          }));
        }
      }
    }
    if (panDrag.current) {
      setPan({ x: panDrag.current.x + event.clientX - panDrag.current.startX, y: panDrag.current.y + event.clientY - panDrag.current.startY });
    }
    if (lassoDrag.current) {
      const target = event.target as HTMLElement;
      const page = target.closest("section");
      if (page) {
        const rect = page.getBoundingClientRect();
        const x = (event.clientX - rect.left) * (510 / rect.width);
        const y = (event.clientY - rect.top) * (720 / rect.height);
        setLassoRect({
          x: Math.min(lassoDrag.current.x, x),
          y: Math.min(lassoDrag.current.y, y),
          width: Math.abs(x - lassoDrag.current.x),
          height: Math.abs(y - lassoDrag.current.y),
        });
      }
    }
    if (aiDrag.current) {
      const dragState = aiDrag.current;
      const cx = Math.max(0, Math.min(510, (event.clientX - dragState.rect.left) * (510 / dragState.rect.width)));
      const cy = Math.max(0, Math.min(720, (event.clientY - dragState.rect.top) * (720 / dragState.rect.height)));
      const box = {
        x: Math.max(0, Math.min(dragState.x, cx)),
        y: Math.max(0, Math.min(dragState.y, cy)),
        width: Math.abs(cx - dragState.x),
        height: Math.abs(cy - dragState.y),
      };
      aiRectRef.current = box;
      setAiRect(box);
    }
    if (!drag.current) return;
    if (drag.current.resize) {
      const activePaper = document.querySelector<HTMLElement>(`[data-notebook-page-index="${drag.current.pageIndex}"]`);
      const paperRect = activePaper?.getBoundingClientRect();
      const renderScaleX = paperRect ? paperRect.width / 510 : zoom / 100;
      const renderScaleY = paperRect ? paperRect.height / 720 : zoom / 100;
      const deltaX = (event.clientX - drag.current.startX) / renderScaleX;
      const deltaY = (event.clientY - drag.current.startY) / renderScaleY;
      const dragState = drag.current;
      const currentPage = pagesRef.current[dragState.pageIndex];
      const selectedForResize = currentPage?.elements.find((element) => element.id === dragState.id);
      const layout = currentPage ? getTemplateLayout(currentPage.template) : null;
      const width = Math.max(40, Math.min(layout?.width ?? 510, dragState.width + deltaX));
      const height = selectedForResize?.type === "text" && layout
        ? Math.max(estimateContentHeight("text", { ...selectedForResize.data, widthFixed: true }, layout, width) ?? layout.unit, dragState.height + deltaY)
        : Math.max(24, dragState.height + deltaY);
      setPages((current) => current.map((page, index) => index !== dragState.pageIndex ? page : {
        ...page,
        elements: page.elements.map((element) => element.id !== dragState.id ? element : {
          ...element,
          width,
          height,
          ...(element.type === "text" ? { data: { ...element.data, widthFixed: true } } : {}),
        }),
      }));
      return;
    }

    const stage = document.querySelector<HTMLElement>(".workspace-paper-stage");
    if (stage) {
      const stageRect = stage.getBoundingClientRect();
      if (event.clientX >= stageRect.left && event.clientX <= stageRect.right) {
        if (event.clientY > stageRect.bottom - 34) stage.scrollTop += 18;
        else if (event.clientY < stageRect.top + 34) stage.scrollTop -= 18;
      }
    }
    const dragState = drag.current;
    const paperNodes = Array.from(document.querySelectorAll<HTMLElement>("[data-notebook-page-index]"));
    if (!paperNodes.length) return;
    const exactPaper = paperNodes.find((paper) => {
      const rect = paper.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    const currentPaper = paperNodes.find((paper) => Number(paper.dataset.notebookPageIndex) === dragState.pageIndex);
    const currentRect = currentPaper?.getBoundingClientRect();
    let targetPaper: HTMLElement | undefined = exactPaper;
    if (!targetPaper && dragState.transition) {
      const fromPaper = paperNodes.find((paper) => Number(paper.dataset.notebookPageIndex) === dragState.transition?.from);
      const toPaper = paperNodes.find((paper) => Number(paper.dataset.notebookPageIndex) === dragState.transition?.to);
      const fromRect = fromPaper?.getBoundingClientRect();
      const toRect = toPaper?.getBoundingClientRect();
      if (fromRect && toRect && dragState.transition.direction === 1 && event.clientY > fromRect.bottom && event.clientY < toRect.top) targetPaper = toPaper;
      if (fromRect && toRect && dragState.transition.direction === -1 && event.clientY < fromRect.top && event.clientY > toRect.bottom) targetPaper = toPaper;
    }
    if (!targetPaper && currentRect && event.clientY > currentRect.bottom) {
      targetPaper = paperNodes.find((paper) => Number(paper.dataset.notebookPageIndex) === dragState.pageIndex + 1);
    } else if (!targetPaper && currentRect && event.clientY < currentRect.top) {
      targetPaper = paperNodes.find((paper) => Number(paper.dataset.notebookPageIndex) === dragState.pageIndex - 1);
    }
    if (!targetPaper) {
      targetPaper = paperNodes.reduce((closest, paper) => {
        const distance = (candidate: HTMLElement) => {
          const rect = candidate.getBoundingClientRect();
          return event.clientY < rect.top ? rect.top - event.clientY : event.clientY > rect.bottom ? event.clientY - rect.bottom : 0;
        };
        return distance(paper) < distance(closest) ? paper : closest;
      }, paperNodes[0]);
    }
    const targetIndex = Number(targetPaper.dataset.notebookPageIndex);
    const previousIndex = dragState.pageIndex;
    const targetRect = targetPaper.getBoundingClientRect();
    const scaleX = targetRect.width / 510;
    const scaleY = targetRect.height / 720;
    const x = Math.max(0, Math.min(510 - dragState.width, (event.clientX - targetRect.left) / scaleX - dragState.offsetX));
    const rawY = (event.clientY - targetRect.top) / scaleY - dragState.offsetY;
    const crossingBetweenPages = !exactPaper && (targetIndex !== previousIndex || dragState.transition?.to === targetIndex);
    const y = crossingBetweenPages ? rawY : Math.max(0, Math.min(720 - dragState.height, rawY));
    dragState.pageIndex = targetIndex;
    dragState.x = x;
    dragState.y = y;
    if (exactPaper) dragState.transition = undefined;
    else if (targetIndex !== previousIndex) dragState.transition = { from: previousIndex, to: targetIndex, direction: targetIndex > previousIndex ? 1 : -1 };
    setDragPreview({ id: dragState.id, element: dragState.element, template: pagesRef.current[targetIndex]?.template ?? "Lined", left: event.clientX - dragState.offsetX * scaleX, top: event.clientY - dragState.offsetY * scaleY, width: dragState.width, height: dragState.height, scaleX, scaleY });
  }
  function pointerUp() {
    if (aiDrag.current) {
      const dragState = aiDrag.current;
      const box = aiRectRef.current;
      aiDrag.current = null;
      aiRectRef.current = null;
      setAiRect(null);
      const pageElements = pagesRef.current[dragState.pageIndex]?.elements ?? [];
      if (box && (box.width > 6 || box.height > 6)) {
        setAiSelected(pageElements
          .filter((element) => element.type !== "stroke" && element.x >= box.x && element.y >= box.y && element.x + element.width <= box.x + box.width && element.y + element.height <= box.y + box.height)
          .map((element) => element.id));
      } else {
        setAiSelected([]);
      }
      setQuickNote(null);
      explainReq.current += 1;
    }
    if (drawing.current) {
      if (drawing.current.pre) {
        history.current.push(drawing.current.pre);
        if (history.current.length > 60) history.current.shift();
        future.current = [];
      }
      drawing.current = null;
    }
    if (lassoDrag.current && lassoRect) {
      const selectedElement = pages[activePage]?.elements.find((element) =>
        element.x >= lassoRect.x && element.y >= lassoRect.y &&
        element.x + element.width <= lassoRect.x + lassoRect.width &&
        element.y + element.height <= lassoRect.y + lassoRect.height
      );
      setSelected(selectedElement?.id ?? null);
    }
    setLassoRect(null);
    lassoDrag.current = null;
    if (drag.current && !drag.current.resize) {
      const completedDrag = drag.current;
      const targetIndex = completedDrag.pageIndex;
      const targetTemplate = pagesRef.current[targetIndex]?.template ?? completedDrag.element.type;
      const layout = getTemplateLayout(targetTemplate);
      const moved = { ...completedDrag.element, x: completedDrag.x, y: completedDrag.y };
      const positioned = moved.type === "text"
        ? { ...moved, data: { ...moved.data, positionFixed: true } }
        : moved;
      const bounds = positioned.type === "text" ? alignElementToTemplate(positioned, layout) : positioned;
      const finalElement = {
        ...positioned,
        x: Math.max(0, Math.min(510 - bounds.width, bounds.x)),
        y: Math.max(0, Math.min(720 - bounds.height, bounds.y)),
      };
      setPages((current) => {
        const sourceIndex = completedDrag.sourcePageIndex;
        const sourcePage = current[sourceIndex];
        if (!sourcePage) return current;
        const sourceElement = sourcePage.elements.find((element) => element.id === completedDrag.id) ?? completedDrag.element;
        // Preserve position metadata from the drag result. Spreading the
        // source element after finalElement replaced its data and discarded
        // positionFixed, which made the next render snap text toward the
        // template margin again.
        const committedElement = {
          ...sourceElement,
          ...finalElement,
          data: { ...sourceElement.data, ...finalElement.data },
          x: finalElement.x,
          y: finalElement.y,
        };
        if (sourceIndex === targetIndex) return current.map((page, index) => index !== sourceIndex ? page : { ...page, elements: page.elements.map((element) => element.id === completedDrag.id ? committedElement : element) });
        return current.map((page, index) => {
          if (index === sourceIndex) return { ...page, elements: page.elements.filter((element) => element.id !== completedDrag.id) };
          if (index === targetIndex) return { ...page, elements: [...page.elements, committedElement] };
          return page;
        });
      });
      if (targetIndex !== activePage) setActivePage(targetIndex);
      setSelected(completedDrag.id);
    }
    setDragPreview(null);
    drag.current = null;
    panDrag.current = null;
  }

  function popoverPosition(box: { x: number; y: number; right: number; bottom: number }) {
    // The action bar is about 320 page pixels wide. Keep its center inside the
    // paper so labels do not get squeezed or spill past the page edge.
    const left = Math.max(168, Math.min(342, (box.x + box.right) / 2));
    if (box.y >= 56) return { left, top: Math.max(6, box.y - 10), transform: "translate(-50%, -100%)" };
    return { left, top: Math.min(660, box.bottom + 10), transform: "translate(-50%, 0)" };
  }
  function quickNotePosition(box: { x: number; y: number; right: number; bottom: number }) {
    const width = 196;
    if (box.right + 10 + width <= 506) return { left: box.right + 10, top: Math.max(8, Math.min(box.y, 720 - 200)) };
    const left = Math.max(8, Math.min(510 - width - 8, box.x));
    if (box.bottom + 10 + 120 <= 714) return { left, top: box.bottom + 10 };
    return { left, top: Math.max(8, box.y - 140) };
  }
  async function explainSelection() {
    if (!aiBox || !aiElements.length) return;
    const position = quickNotePosition(aiBox);
    const requestId = explainReq.current + 1;
    explainReq.current = requestId;
    setQuickNote({ pageIndex: activePage, x: position.left, y: position.top, status: "loading", text: "" });
    const others = activePageElements.filter((element) => !aiSelected.includes(element.id));
    const payload = buildAiSelection(aiElements, summarizeElements(others));
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: "Explain the selected notebook content in 2 to 4 short sentences." }],
          model: "gemini-4-hydrogen",
          mode: "reply",
          quick: true,
          selection: payload,
        }),
      });
      if (!response.ok || !response.body) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(result?.error || "Could not explain this right now.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (explainReq.current !== requestId) { await reader.cancel().catch(() => undefined); return; }
        text += decoder.decode(value, { stream: true });
        const clean = text.replace(/```[\s\S]*?```/g, "").trim();
        setQuickNote((note) => note ? { ...note, status: "done", text: clean } : note);
      }
      text += decoder.decode();
      const clean = text.replace(/```[\s\S]*?```/g, "").trim();
      if (explainReq.current === requestId) setQuickNote((note) => note ? { ...note, status: "done", text: clean || note.text } : note);
    } catch (error) {
      if (explainReq.current !== requestId) return;
      setQuickNote((note) => note ? { ...note, status: "error", text: error instanceof Error ? error.message : "Could not explain this right now." } : note);
    }
  }
  function saveQuickNote() {
    if (!quickNote || !quickNote.text.trim() || !aiBox) return;
    const text = quickNote.text.trim();
    const width = 200;
    const height = Math.min(260, 56 + Math.max(2, Math.ceil(text.length / 30)) * 20);
    const fitsRight = aiBox.right + 10 + width <= 506;
    const x = Math.max(6, Math.min(510 - width - 6, fitsRight ? aiBox.right + 10 : aiBox.x));
    let y = aiBox.bottom + 10;
    if (y + height > 714) y = Math.max(6, aiBox.y - height - 10);
    const nextPages = pages.map((page, index) => index === quickNote.pageIndex ? {
      ...page,
      elements: [...page.elements, { id: crypto.randomUUID(), type: "sticky", x, y, width, height, data: { text, color: "#fff2a8", font: DEFAULT_NOTE_FONT_ID } }],
    } : page);
    snapshot(nextPages);
    setQuickNote(null);
  }
  function askAiAboutSelection() {
    if (!aiElements.length) return;
    pendingKey.current += 1;
    setPendingSelection({ key: pendingKey.current, elements: aiElements });
    setQuickNote(null);
    setAgentOpen(true);
  }

  function insert(kind: string) {
    const defaults: Record<string, Omit<EditorElement, "id">> = {
      table: { type: "table", x: 100, y: 100, width: 300, height: 180, data: { rows: [["Heading 1", "Heading 2"], ["", ""]] } },
      link: { type: "link", x: 100, y: 100, width: 320, height: 170, data: { url: "https://example.com", title: "Example link" } },
      code: { type: "code", x: 100, y: 100, width: 320, height: 150, data: { code: "console.log('Hello')" } },
      equation: { type: "equation", x: 100, y: 100, width: 280, height: 80, data: { equation: "\\\\frac{a}{b}" } },
      list: { type: "list", x: 100, y: 100, width: 240, height: 150, data: { items: ["First item", "Second item"] } },
      ordered: { type: "ordered", x: 100, y: 100, width: 240, height: 150, data: { items: ["First item", "Second item"] } },
      checklist: { type: "checklist", x: 100, y: 100, width: 240, height: 150, data: { items: ["Task one", "Task two"] } },
    };
    if (defaults[kind]) addElement(defaults[kind]);
  }

  function addPage() {
    const currentPages = pagesRef.current;
    const currentIndex = Math.min(activePageRef.current, Math.max(0, currentPages.length - 1));
    const currentTemplate = currentPages[currentIndex]?.template;
    const nextTemplate = currentTemplate?.trim() || template || "Blank";
    const nextPages = [...currentPages, { id: `page-${crypto.randomUUID()}`, template: nextTemplate, elements: [] }];
    snapshot(nextPages);
    setActivePage(nextPages.length - 1);
  }

  return (
    <div className="notebook-workspace-shell h-screen overflow-hidden bg-[#f5f5f6] text-zinc-950" onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
      <header className="notebook-workspace-header relative z-30 grid h-[70px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-zinc-200 bg-white px-4">
        <div className="workspace-identity flex min-w-0 items-center gap-1">
          <Link href="/dashboard" aria-label="Back" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={ArrowLeft01Icon} size={20} /></Link>
          <button type="button" onClick={() => setSidebarOpen((open) => !open)} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={ViewSidebarLeftIcon} size={20} /></button>
          <span className="workspace-brand-mark grid size-9 shrink-0 place-items-center rounded-xl border-2 border-zinc-950 text-xl">✎</span>
          <span className="workspace-brand-name whitespace-nowrap text-sm font-extrabold tracking-tight">SYNAPSE AI</span>
          <span className="mx-2 h-8 w-px shrink-0 bg-zinc-200" />
          <div className="workspace-notebook-title ml-1 min-w-0"><p className="truncate text-base font-bold">{notebookName}</p><p className="flex items-center gap-1 text-[10px] text-zinc-500">{saving}<span className="text-emerald-500">✓</span></p></div>
        </div>

        <div className="workspace-tools relative flex items-center gap-1 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm">
          <Tool icon={Cursor01Icon} label="Select (V)" active={tool === "select"} onClick={() => setTool("select")} />
          <Tool icon={PenTool01Icon} label="Hand (H)" active={tool === "hand"} onClick={() => setTool("hand")} />
          <Tool icon={CursorMagicSelection01Icon} label="AI Cursor (A)" active={tool === "ai"} onClick={() => setTool("ai")} />
          <Tool icon={TextIcon} label="Text (T)" active={tool === "text"} onClick={() => setTool("text")} />
          <DropdownMenu>
            <DropdownMenuTrigger className={`grid size-9 place-items-center rounded-lg ${tool === "sticky" ? "bg-zinc-950 text-white" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`} title="Sticky (N)">
              <HugeiconsIcon icon={StickyNote01Icon} size={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="flex w-auto gap-2 rounded-xl bg-white p-2 dark:bg-zinc-900">
              {colors.map((color) => <DropdownMenuItem key={color} onClick={() => { setStickyColor(color); setTool("sticky"); }} className="size-7 rounded-full p-0"><span className="size-5 rounded-full" style={{ background: color }} /></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Shapes (S)"><HugeiconsIcon icon={SquareIcon} size={18} /></DropdownMenuTrigger>
            <DropdownMenuContent className="w-40 rounded-xl bg-white p-1 dark:bg-zinc-900">
              {["rectangle", "ellipse", "line", "arrow"].map((item) => <DropdownMenuItem key={item} onClick={() => { setShape(item); setTool("shape"); }}>{item}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={() => imageInput.current?.click()} title="Upload image" className="tool-upload-image grid size-9 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={ImageUploadIcon} size={18} /></button>
          <button type="button" onClick={() => fileInput.current?.click()} title="Upload file" className="tool-upload-file grid size-9 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={FileUploadIcon} size={18} /></button>
          <DropdownMenu><DropdownMenuTrigger className="tool-insert grid size-9 place-items-center rounded-lg hover:bg-zinc-100" title="Insert content"><HugeiconsIcon icon={PlusIcon} size={19} /></DropdownMenuTrigger><DropdownMenuContent align="center" className="w-48 rounded-xl bg-white p-1">{["table", "link", "code", "equation", "list", "ordered", "checklist"].map((item) => <DropdownMenuItem key={item} onClick={() => insert(item)}>{item}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
          <input ref={imageInput} type="file" accept="image/*" hidden onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "image")} />
          <input ref={fileInput} type="file" accept="image/*,application/pdf" hidden onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "file")} />
        </div>

        <div className="workspace-actions flex items-center justify-self-end gap-1">
          <WorkspaceHeaderActions
            open={agentOpen}
            onOpen={() => setAgentOpen((open) => !open)}
          />
          <div className="workspace-zoom-controls flex h-9 items-center rounded-xl border border-zinc-200 bg-white px-1"><button type="button" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(25, value - 10))} className="grid size-7 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={ZoomOutIcon} size={16} /></button><span className="min-w-12 text-center text-xs font-semibold text-zinc-600">{zoom}%</span><button type="button" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(150, value + 10))} className="grid size-7 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={ZoomInIcon} size={16} /></button></div>
          <button type="button" onClick={() => setExportOpen(true)} title="Export notebook" aria-label="Export notebook" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><Download className="size-[18px]" /></button>
          <DropdownMenu><DropdownMenuTrigger className="workspace-more-button grid size-9 place-items-center rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50" aria-label="More notebook actions"><HugeiconsIcon icon={MoreVerticalIcon} size={19} /></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-48 rounded-xl bg-white p-1"><DropdownMenuItem onClick={() => setSidebarOpen((open) => !open)}><HugeiconsIcon icon={ViewSidebarLeftIcon} size={16} />Toggle page sidebar</DropdownMenuItem><DropdownMenuItem onClick={() => setExportOpen(true)}><Download size={16} />Export notebook</DropdownMenuItem><DropdownMenuItem onClick={addPage}><HugeiconsIcon icon={PlusIcon} size={16} />Add page</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        </div>
      </header>

      <PanelGroup key={agentOpen ? "agent-open" : "agent-closed"} orientation="horizontal" style={{ height: "calc(100vh - 70px)" }} className="w-full overflow-hidden">
        <Panel defaultSize={agentOpen ? "72" : "100"} minSize={agentOpen ? "45" : "45"} style={{ minWidth: 0 }} className="min-w-0 overflow-hidden">
      <div className="flex h-full">
        {sidebarOpen && (
          <aside className="workspace-pages-sidebar flex w-[220px] shrink-0 flex-col border-r border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4"><span className="text-xs font-bold tracking-wide text-zinc-500">PAGES</span><span className="grid min-w-6 place-items-center rounded-full bg-zinc-100 px-2 py-1 text-[11px] font-semibold text-zinc-600">{pages.length}</span></div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{pages.map((page, index) => (
              <div key={String(page.id)} className="mb-4">
                <button type="button" onClick={() => setActivePage(index)} className={`relative ml-5 h-[190px] w-[145px] overflow-hidden rounded-xl border-2 bg-white shadow-sm ${activePage === index ? "border-violet-500 ring-2 ring-violet-100" : "border-zinc-200 hover:border-zinc-400"}`}><PagePreview template={page.template} thumbnail /><svg viewBox="0 0 510 720" preserveAspectRatio="none" className="absolute inset-0 size-full">{page.elements.filter((element) => element.type === "stroke").flatMap((element) => {
                  const points = (element.data.points as StrokePoint[]) ?? [];
                  return points.slice(1).map((point, i) => <line key={`${element.id}-${i}`} x1={points[i].x} y1={points[i].y} x2={point.x} y2={point.y} stroke={String(element.data.color)} strokeWidth={Number(element.data.width)} strokeLinecap="round" />);
                })}</svg><div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute left-0 top-0 h-[720px] w-[510px] origin-top-left" style={{ transform: "scale(0.2843137, 0.2638889)" }}>{page.elements.filter((element) => element.type !== "stroke").map((element) => <div key={element.id} className="absolute overflow-hidden" style={{ left: element.x, top: element.y, width: element.width, height: element.height }}><ElementView element={element as EditorElement} template={page.template} lockEditing /></div>)}</div></div></button>
                <div className="mt-2 flex items-center px-1 text-xs text-zinc-500"><span className="font-semibold text-zinc-700">{index + 1}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="ml-auto grid size-6 place-items-center rounded-md"><HugeiconsIcon icon={MoreVerticalIcon} size={15} /></DropdownMenuTrigger>
                    <DropdownMenuContent className="w-44 rounded-xl bg-white p-1"><DropdownMenuItem onClick={addPage}>Add page</DropdownMenuItem><DropdownMenuItem onClick={() => snapshot(pages.filter((_, i) => i !== index))}>Delete page</DropdownMenuItem><DropdownMenuItem onClick={() => snapshot([...pages.slice(0, index + 1), { ...page, id: `page-${crypto.randomUUID()}`, elements: page.elements.map((item) => ({ ...item, id: crypto.randomUUID() })) }, ...pages.slice(index + 1)])}>Duplicate page</DropdownMenuItem></DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}</div>
            <button type="button" onClick={addPage} className="mx-4 mb-4 inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 text-sm font-semibold text-zinc-600 transition hover:border-violet-400 hover:bg-violet-50 hover:text-violet-700"><HugeiconsIcon icon={PlusIcon} size={17} />Add page</button>
          </aside>
        )}

        <main className={`workspace-paper-stage relative flex-1 overflow-auto ${agentOpen ? "workspace-agent-open" : ""}`}>
          {selectedElement && isFontableType(selectedElement.type) && (
            <div className="sticky top-3 z-30 mx-auto flex w-max items-center gap-2 rounded-full border border-zinc-200 bg-white/95 px-3 py-1.5 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900/95">
              <span className="font-medium text-zinc-500">Text font</span>
              <select
                aria-label="Text font"
                value={normalizeNoteFont(selectedElement.data.font)}
                onChange={(event) => setSelectedFont(event.target.value)}
                className="rounded-md border border-zinc-200 bg-transparent px-2 py-1 outline-none dark:border-zinc-700"
                style={{ fontFamily: noteFontFamily(selectedElement.data.font) }}
              >
                {NOTE_FONTS.map((font) => <option key={font.id} value={font.id} style={{ fontFamily: font.css }}>{font.label}</option>)}
              </select>
            </div>
          )}
          <div className="mx-auto flex min-h-full w-max flex-col gap-8 py-10 transition-transform" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`, transformOrigin: "top center" }}>
            {pages.map((page, pageIndex) => (
              <section key={String(page.id)} data-notebook-page-index={pageIndex} onPointerDown={(event) => canvasPointerDown(event, pageIndex)} className={`notebook-paper relative h-[720px] w-[510px] overflow-hidden bg-white shadow-[0_12px_45px_rgba(25,25,31,.12)] ${activePage === pageIndex ? "ring-1 ring-violet-200" : ""}`}>
                <PagePreview template={page.template} />
                {aiRect && activePage === pageIndex && tool === "ai" && <div className="pointer-events-none absolute z-20 border border-dashed border-violet-500 bg-violet-500/10" style={{ left: aiRect.x, top: aiRect.y, width: aiRect.width, height: aiRect.height }} />}
                {lassoRect && activePage === pageIndex && <div className="pointer-events-none absolute border border-dashed border-blue-500 bg-blue-500/10" style={{ left: lassoRect.x, top: lassoRect.y, width: lassoRect.width, height: lassoRect.height }} />}
                {page.elements.map((element) => {
                  const isAiSelected = tool === "ai" && aiSelected.includes(element.id);
                  const textBounds = element.type === "text" ? alignElementToTemplate(element, getTemplateLayout(page.template)) : null;
                  const isDragging = dragPreview?.id === element.id;
                  return (
                      <div key={element.id} onPointerDown={(event) => elementPointerDown(event, element, pageIndex)} onDoubleClick={(event) => { if (editableElementText(element) !== null && tool === "select") { event.stopPropagation(); setSelected(element.id); setEditingTextId(element.id); } }} className={`absolute ${isDragging ? "pointer-events-none opacity-0" : ""} ${tool === "select" && editingTextId !== element.id ? "cursor-move touch-none" : ""} ${selected === element.id && element.type === "text" ? "z-20 border border-zinc-950 shadow-[2px_2px_0_#a7f33e]" : selected === element.id ? "z-20 ring-1 ring-zinc-950 shadow-[2px_2px_0_#a7f33e]" : ""} ${isAiSelected ? "ring-1 ring-violet-500 ring-offset-1" : ""}`} style={{ left: textBounds?.x ?? element.x, top: element.y, width: textBounds?.width ?? element.width, height: element.height }}>
                      <ElementView element={element} template={page.template} lockEditing={tool === "ai"} editable={editingTextId === element.id} onContentChange={(value) => {
                        const data = editableElementData(element, value);
                        if (!data) return false;
                        if (element.type === "text") {
                          const layout = getTemplateLayout(page.template);
                          const normalized = normalizeFlowData("text", data);
                          const height = estimateContentHeight("text", normalized, layout, element.data.widthFixed === true ? element.width : layout.width) ?? element.height;
                          updateActive((currentPage) => ({ ...currentPage, elements: currentPage.elements.map((item) => item.id === element.id ? { ...item, height: Math.max(layout.unit, height), data: normalized } : item) }));
                        } else {
                          updateActive((currentPage) => ({ ...currentPage, elements: currentPage.elements.map((item) => item.id === element.id ? { ...item, data } : item) }));
                        }
                        return true;
                      }} onContentBlur={() => setEditingTextId(null)} />
                      {editableElementText(element) !== null && selected === element.id && tool === "select" && editingTextId !== element.id && <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => setEditingTextId(element.id)} className="absolute -top-9 left-0 rounded-lg border-2 border-zinc-950 bg-[#a7f33e] px-2.5 py-1 text-xs font-bold text-zinc-950 shadow-[2px_2px_0_#18181b]">Edit content</button>}
                      {isAiSelected && <span className="pointer-events-none absolute -left-2 -top-2 z-10 grid size-5 place-items-center rounded-full bg-violet-600 text-[10px] font-semibold text-white shadow">{aiSelected.indexOf(element.id) + 1}</span>}
                      {selected === element.id && tool === "select" && <span onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); setEditingTextId(null); setSelected(element.id); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { id: element.id, element, sourcePageIndex: pageIndex, startX: event.clientX, startY: event.clientY, x: textBounds?.x ?? element.x, y: element.y, width: textBounds?.width ?? element.width, height: element.height, pageIndex, offsetX: 0, offsetY: 0, resize: true }; }} className="absolute -bottom-2 -right-2 z-30 size-5 cursor-se-resize rounded-full border border-zinc-950 bg-[#a7f33e] shadow-[1px_1px_0_#18181b]" />}
                    </div>
                  );
                })}
                {activePage === pageIndex && tool === "ai" && aiBox && aiElements.length > 0 && !quickNote && (() => {
                  const spot = popoverPosition(aiBox);
                  return (
                    <div onPointerDown={(event) => event.stopPropagation()} className="absolute z-30 flex w-[320px] max-w-[calc(100%-16px)] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-zinc-200 bg-white/95 p-1 text-xs text-zinc-900 shadow-lg" style={{ left: spot.left, top: spot.top, transform: spot.transform }}>
                      <span className="max-w-24 shrink-0 truncate px-1.5 font-medium text-zinc-500">{aiElements.length} selected</span>
                      <button type="button" onClick={explainSelection} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-violet-600 px-2.5 py-1.5 font-semibold text-white hover:bg-violet-700"><HugeiconsIcon icon={BulbIcon} size={14} />Explain</button>
                      <button type="button" onClick={askAiAboutSelection} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-zinc-200 px-2.5 py-1.5 font-semibold hover:bg-zinc-50"><HugeiconsIcon icon={ChatQuestion01Icon} size={14} />Ask AI</button>
                      <button type="button" onClick={() => { explainReq.current += 1; setAiSelected([]); setQuickNote(null); }} title="Clear selection" className="grid size-7 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100"><HugeiconsIcon icon={Cancel01Icon} size={14} /></button>
                    </div>
                  );
                })()}
                {quickNote && activePage === quickNote.pageIndex && (
                  <div onPointerDown={(event) => event.stopPropagation()} className="absolute z-30 w-[196px] overflow-hidden rounded-xl border border-amber-300 bg-[#fff8d6] text-zinc-900 shadow-[0_10px_28px_rgba(0,0,0,.18)]" style={{ left: quickNote.x, top: quickNote.y, fontFamily: noteFontFamily("handwriting") }}>
                    <div className="flex items-center justify-between border-b border-amber-200/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                      <span className="flex items-center gap-1"><HugeiconsIcon icon={BulbIcon} size={13} />Quick note</span>
                      <button type="button" onClick={() => { explainReq.current += 1; setQuickNote(null); }} title="Close" className="grid size-5 place-items-center rounded hover:bg-amber-200/60"><HugeiconsIcon icon={Cancel01Icon} size={12} /></button>
                    </div>
                    <div className="max-h-40 overflow-y-auto px-2.5 py-2 text-[13px] leading-snug">
                      {quickNote.status === "loading" && <span className="text-zinc-500">Thinking…</span>}
                      {quickNote.text && <span className="whitespace-pre-wrap">{quickNote.text}</span>}
                    </div>
                    {quickNote.status === "done" && quickNote.text && (
                      <div className="flex items-center gap-1 border-t border-amber-200/70 px-2 py-1.5 text-[11px]">
                        <button type="button" onClick={saveQuickNote} className="rounded-md bg-amber-900/90 px-2 py-1 font-semibold text-white hover:bg-amber-950">Save to page</button>
                        <button type="button" onClick={askAiAboutSelection} className="rounded-md px-2 py-1 font-semibold text-amber-900 hover:bg-amber-200/60">Ask AI</button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            ))}
          </div>
          {dragPreview && <div aria-hidden="true" className="pointer-events-none fixed z-[100] border border-zinc-950 shadow-[2px_2px_0_#a7f33e]" style={{ left: dragPreview.left, top: dragPreview.top, width: dragPreview.width, height: dragPreview.height, transform: `scale(${dragPreview.scaleX}, ${dragPreview.scaleY})`, transformOrigin: "top left" }}><ElementView element={dragPreview.element} template={dragPreview.template} lockEditing /></div>}
          <div className="workspace-page-counter pointer-events-none absolute bottom-5 left-6 rounded-full border border-zinc-200 bg-white/95 px-3 py-1.5 text-xs text-zinc-600 shadow-sm">Page {activePage + 1} of {pages.length}</div>
        </main>
      </div>
        </Panel>
        {agentOpen && (
          <>
            <PanelResizeHandle className="w-1.5 shrink-0 cursor-col-resize bg-zinc-200 hover:bg-blue-400 dark:bg-zinc-800" />
            <Panel defaultSize="28" minSize="22" maxSize="60" style={{ minWidth: 0 }} className="min-w-0 overflow-hidden">
              <AgentPanel
                pages={pages as unknown as AgentNotebookPage[]}
                activePage={activePage}
                setPages={setPages as unknown as (next: AgentNotebookPage[] | ((current: AgentNotebookPage[]) => AgentNotebookPage[])) => void}
                snapshot={(next) => snapshot(next as unknown as typeof pages)}
                onActivePageChange={setActivePage}
                pendingSelection={pendingSelection}
              />
            </Panel>
          </>
        )}
      </PanelGroup>

      <PencilTray
        shifted={agentOpen}
        activeTool={tool}
        trayTool={trayTool}
        trayOpen={trayOpen}
        settings={drawSettings}
        onTool={(drawingTool) => {
          setTrayTool(drawingTool);
          setTool(drawingTool);
          setTrayOpen(tool === drawingTool ? !trayOpen : true);
        }}
        onTrayOpen={(open) => {
          setTrayOpen(open);
          if (!open) setTool("select");
        }}
        onSettings={(toolName, settings) => setDrawSettings((current) => {
          if (toolName === "eraser") return { ...current, eraser: { ...current.eraser, ...settings, mode: settings.mode ?? current.eraser.mode } };
          if (toolName === "highlighter") return { ...current, highlighter: { ...current.highlighter, ...settings, color: settings.color ?? current.highlighter.color, width: settings.width ?? current.highlighter.width, opacity: settings.opacity ?? current.highlighter.opacity } };
          return { ...current, [toolName]: { ...current[toolName], ...settings, color: settings.color ?? current[toolName].color, width: settings.width ?? current[toolName].width } };
        })}
        onSticky={() => setTool("sticky")}
        onShape={(nextShape) => { setShape(nextShape); setTool("shape"); }}
        onUndo={undo}
        onRedo={redo}
      />

      <ExportNotebookDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        notebookName={notebookName}
        pageCount={pages.length}
        activePage={activePage}
      />
    </div>
  );
}

type DrawingSettings = {
  pen: { color: string; width: number };
  pencil: { color: string; width: number };
  highlighter: { color: string; width: number; opacity: number };
  eraser: { width: number; mode: "stroke" | "pixel" };
};

function PencilTray({
  shifted, activeTool, trayTool, trayOpen, settings,   onTool, onTrayOpen, onSettings, onSticky, onShape, onUndo, onRedo,
}: {
  shifted: boolean;
  activeTool: Tool;
  trayTool: DrawingTool;
  trayOpen: boolean;
  settings: DrawingSettings;
  onTool: (tool: DrawingTool) => void;
  onTrayOpen: (open: boolean) => void;
  onSettings: (tool: "pen" | "pencil" | "highlighter" | "eraser", settings: Partial<{ color: string; width: number; opacity: number; mode: "stroke" | "pixel" }>) => void;
  onSticky: () => void;
  onShape: (shape: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const drawingTools: DrawingTool[] = ["pen", "pencil", "highlighter", "eraser"];
  const [dock, setDock] = useState<"bottom" | "left" | "right">("bottom");
  const [dragging, setDragging] = useState(false);
  const [dragPosition, setDragPosition] = useState<{ x: number; y: number } | null>(null);
  const [stageCenterX, setStageCenterX] = useState<number | null>(null);

  useEffect(() => {
    const stage = document.querySelector<HTMLElement>(".workspace-paper-stage");
    if (!stage) return;
    const updateCenter = () => setStageCenterX(stage.getBoundingClientRect().left + stage.getBoundingClientRect().width / 2);
    updateCenter();
    const observer = new ResizeObserver(updateCenter);
    observer.observe(stage);
    window.addEventListener("resize", updateCenter);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateCenter);
    };
  }, [shifted]);

  useEffect(() => {
    const saved = window.localStorage.getItem("notebook-tray-dock");
    if (saved === "left" || saved === "right" || saved === "bottom") setDock(saved);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => setDragPosition({ x: event.clientX, y: event.clientY });
    const up = (event: PointerEvent) => {
      const nextDock = event.clientY > window.innerHeight - 96
        ? "bottom"
        : event.clientX < 96
          ? "left"
          : event.clientX > window.innerWidth - 96
            ? "right"
            : "bottom";
      setDock(nextDock);
      window.localStorage.setItem("notebook-tray-dock", nextDock);
      setDragging(false);
      setDragPosition(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging]);

  const activeColor = trayTool === "eraser" ? "#e5e7eb" : trayTool === "pen" ? settings.pen.color : trayTool === "pencil" ? settings.pencil.color : trayTool === "highlighter" ? settings.highlighter.color : "#94a3b8";
  const floatingStyle = dragging && dragPosition
    ? { left: dragPosition.x, top: dragPosition.y, transform: "translate(-50%, -50%)" }
    : dock === "left"
      ? { left: 12, top: "50%", transform: "translateY(-50%)" }
      : dock === "right"
        ? { right: shifted ? "calc(28% + 12px)" : 12, top: "50%", transform: "translateY(-50%)" }
        : { left: stageCenterX ?? "50%", bottom: 12, transform: "translateX(-50%)" };

  const isVertical = dock !== "bottom" && !dragging;
  return (
    <>
      {dragging && (
        <>
          <div className={`pointer-events-none fixed inset-y-16 left-0 z-[39] w-20 border-r-2 border-dashed ${dragPosition && dragPosition.x < 96 ? "border-blue-500 bg-blue-500/10" : "border-zinc-400/50"}`} />
          <div className={`pointer-events-none fixed inset-y-16 right-0 z-[39] w-20 border-l-2 border-dashed ${dragPosition && dragPosition.x > (typeof window === "undefined" ? 0 : window.innerWidth - 96) ? "border-blue-500 bg-blue-500/10" : "border-zinc-400/50"}`} />
        </>
      )}
      <div
        className="fixed z-40 max-h-[82vh] max-w-[calc(100vw-16px)]"
        style={floatingStyle}
      >
      {trayOpen && (
        <div className={`absolute w-[280px] rounded-2xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 ${
          dock === "bottom" ? "bottom-[86px] left-1/2 -translate-x-1/2" : dock === "left" ? "left-[82px] top-1/2 -translate-y-1/2" : "right-[82px] top-1/2 -translate-y-1/2"
        }`}>
          <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold capitalize">{trayTool} settings</p><button type="button" onClick={() => onTrayOpen(false)} className="text-lg leading-none">×</button></div>
          {trayTool !== "eraser" && trayTool !== "lasso" && (
            <>
              <div className="flex gap-2">
                {["#2563eb", "#ef4444", "#16a34a", "#7c3aed", "#f59e0b", "#111827"].map((color) => (
                  <button type="button" key={color} aria-label={color} onClick={() => onSettings(trayTool, { color })} className="size-7 rounded-full border-2 border-white shadow ring-1 ring-zinc-300" style={{ background: color }} />
                ))}
                <input aria-label="Custom color" type="color" value={activeColor} onChange={(event) => onSettings(trayTool, { color: event.target.value })} className="size-7 rounded-full" />
              </div>
              {trayTool === "highlighter" && <label className="mt-3 block text-xs">Opacity <input type="range" min="10" max="70" value={settings.highlighter.opacity * 100} onChange={(event) => onSettings("highlighter", { opacity: Number(event.target.value) / 100 })} className="ml-2 align-middle" /></label>}
              <div className="mt-3 flex items-end gap-3">
                {[1, 3, 6].map((width) => <button type="button" key={width} onClick={() => onSettings(trayTool, { width })} className="grid h-8 w-12 place-items-center rounded-lg border border-zinc-200"><span className="block rounded-full bg-zinc-800 dark:bg-zinc-100" style={{ width: 28, height: width }} /></button>)}
              </div>
            </>
          )}
          {trayTool === "eraser" && (
            <div className="space-y-3">
              <div className="flex gap-2"><button type="button" onClick={() => onSettings("eraser", { mode: "stroke" })} className={`rounded-lg border px-3 py-2 text-xs ${settings.eraser.mode === "stroke" ? "border-zinc-950" : ""}`}>Stroke</button><button type="button" onClick={() => onSettings("eraser", { mode: "pixel" })} className={`rounded-lg border px-3 py-2 text-xs ${settings.eraser.mode === "pixel" ? "border-zinc-950" : ""}`}>Pixel</button></div>
              <label className="block text-xs">Size <input type="range" min="8" max="48" value={settings.eraser.width} onChange={(event) => onSettings("eraser", { width: Number(event.target.value) })} /></label>
            </div>
          )}
        </div>
      )}
      <div className={`pencil-tool-case ${isVertical ? "flex flex-col items-center gap-1 py-3" : "flex items-end gap-1.5"}`}>
        <button
          type="button"
          aria-label="Drag tool tray"
          title="Drag left or right to dock vertically"
          onPointerDown={(event) => {
            event.preventDefault();
            setDragging(true);
            setDragPosition({ x: event.clientX, y: event.clientY });
          }}
          className={`${isVertical ? "h-6 w-11" : "h-11 w-5"} grid shrink-0 cursor-grab place-items-center rounded-full text-zinc-400 hover:bg-zinc-100 active:cursor-grabbing`}
        >
          <span className={`${isVertical ? "tracking-[4px]" : "rotate-90 tracking-[2px]"}`}>•••</span>
        </button>
        {drawingTools.map((tool) => (
          <button type="button" key={tool} onClick={() => onTool(tool)} className={`relative grid h-16 w-14 place-items-end rounded-lg transition-transform duration-200 motion-reduce:transition-none ${activeTool === tool ? "-translate-y-3 -rotate-2 scale-105" : "hover:-translate-y-1"}`} aria-label={tool}>
            <PhysicalTool tool={tool} color={tool === "eraser" ? "#e5e7eb" : tool === "pen" ? settings.pen.color : tool === "pencil" ? settings.pencil.color : tool === "highlighter" ? settings.highlighter.color : "#94a3b8"} active={activeTool === tool} />
          </button>
        ))}
        {!isVertical && <div className="pencil-color-palette mx-1 flex w-[94px] flex-wrap items-center justify-center gap-1.5">{["#17171d", "#7c3aed", "#0ea5e9", "#f43f5e", "#f59e0b", "#10b981", "#0f9f8f", "#ffffff"].map((color) => <button type="button" key={color} aria-label={`Set ink ${color}`} onClick={() => { const target = trayTool === "eraser" || trayTool === "lasso" ? "pen" : trayTool; if (target !== trayTool) onTool(target); onSettings(target, { color }); }} className={`pencil-color-chip size-[19px] rounded-full border border-zinc-300 transition hover:scale-110 ${activeColor === color ? "ring-2 ring-zinc-950 ring-offset-1" : ""}`} style={{ "--ink-color": color } as React.CSSProperties}><span /></button>)}</div>}
        <span className={`${isVertical ? "my-1 h-px w-12" : "mx-1 h-12 w-px"} self-center bg-zinc-400/60`} />
        <TrayAction label="Shapes" onClick={() => onShape("rectangle")}><HugeiconsIcon icon={SquareIcon} size={20} /></TrayAction>
        <TrayAction label="Sticky" onClick={onSticky}><HugeiconsIcon icon={StickyNote01Icon} size={20} /></TrayAction>
        <TrayAction label="Undo" onClick={onUndo}><HugeiconsIcon icon={UndoIcon} size={20} /></TrayAction>
        <TrayAction label="Redo" onClick={onRedo}><HugeiconsIcon icon={RedoIcon} size={20} /></TrayAction>
      </div>
      </div>
    </>
  );
}

function TrayAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={label} onClick={onClick} className="pencil-tray-action grid size-11 place-items-center self-center rounded-xl">{children}</button>;
}

function PhysicalTool({ tool, color, active }: { tool: DrawingTool; color: string; active: boolean }) {
  const filter = active ? "drop-shadow(0 8px 5px rgba(0,0,0,.28))" : "drop-shadow(0 3px 2px rgba(0,0,0,.22))";
  return (
    <svg viewBox="0 0 56 84" className="h-[72px] w-[50px]" style={{ filter, transformOrigin: "bottom center" }} aria-hidden="true">
      <defs>
        <linearGradient id={`body-${tool}`} x1="0" x2="1"><stop offset="0" stopColor="#202127" /><stop offset=".16" stopColor={color} /><stop offset=".42" stopColor="#ffffff" stopOpacity=".56" /><stop offset=".58" stopColor={color} /><stop offset=".88" stopColor={color} /><stop offset="1" stopColor="#202127" stopOpacity=".72" /></linearGradient>
        <linearGradient id={`metal-${tool}`} x1="0" x2="1"><stop stopColor="#56606d" /><stop offset=".25" stopColor="#f8fafc" /><stop offset=".55" stopColor="#9ca3af" /><stop offset=".82" stopColor="#f8fafc" /><stop offset="1" stopColor="#475569" /></linearGradient>
        <linearGradient id={`wood-${tool}`} x1="0" x2="1"><stop stopColor="#bb7b35" /><stop offset=".5" stopColor="#f4d49c" /><stop offset="1" stopColor="#9b5f2c" /></linearGradient>
        <linearGradient id={`rubber-${tool}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ffb3c4" /><stop offset=".48" stopColor="#f27895" /><stop offset="1" stopColor="#c8375b" /></linearGradient>
      </defs>
      {tool === "pen" && <g stroke="#17171d" strokeLinejoin="round"><path d="M21 23 28 4l7 19-7 8z" fill={`url(#metal-${tool})`} strokeWidth="1.4" /><path d="M28 11v15" fill="none" stroke="#374151" strokeWidth="1" /><circle cx="28" cy="20" r="1.4" fill="#374151" stroke="none" /><path d="M21 28h14v42q0 4-4 5h-6q-4-1-4-5z" fill={`url(#body-${tool})`} strokeWidth="1.4" /><path d="M21 34h14M21 62h14" fill="none" stroke={`url(#metal-${tool})`} strokeWidth="3" /><path d="M34 31v-8q0-3 3-4l2 1-2 17" fill={`url(#metal-${tool})`} strokeWidth="1" /><path d="M25 39v22" stroke="#fff" strokeOpacity=".42" strokeWidth="1.3" /></g>}
      {tool === "pencil" && <g stroke="#25252b" strokeLinejoin="round"><path d="M20 18 28 4l8 14-3 5H23z" fill={`url(#wood-${tool})`} strokeWidth="1.2" /><path d="M25 10 28 4l3 6-3 2z" fill="#27252a" stroke="none" /><path d="M20 20h16v47l-8 10-8-10z" fill={`url(#body-${tool})`} strokeWidth="1.4" /><path d="M20 23h16M20 61h16" fill="none" stroke="#fff2b3" strokeWidth="2" /><path d="M26 27v29" stroke="#fff" strokeOpacity=".5" strokeWidth="1.4" /></g>}
      {tool === "highlighter" && <g stroke="#25252b" strokeLinejoin="round"><path d="M18 18 23 7h10l5 11v8H18z" fill={`url(#body-${tool})`} strokeWidth="1.3" /><path d="M18 23h20v42q0 4-4 4H22q-4 0-4-4z" fill={`url(#body-${tool})`} strokeWidth="1.4" /><path d="M18 30h20" stroke="#fff" strokeOpacity=".65" strokeWidth="3" /><path d="M23 37v20" stroke="#fff" strokeOpacity=".4" strokeWidth="1.4" /><path d="M21 69h14v5H21z" fill={`url(#metal-${tool})`} strokeWidth="1" /></g>}
      {tool === "eraser" && <g stroke="#25252b" strokeLinejoin="round"><path d="m12 46 17-25q3-4 7 0l9 7q4 3 1 7L29 60q-3 4-7 1l-9-7q-4-3-1-8z" fill={`url(#rubber-${tool})`} strokeWidth="1.4" /><path d="m29 21 15 11-16 23-15-10z" fill="#fff0f3" strokeWidth="1" /><path d="m25 58 4 3q-3 4-7 1l-9-7q-4-3-1-8l2-3z" fill="#d9dadd" strokeWidth="1" /><path d="m28 27 10 7" stroke="#fff" strokeOpacity=".75" strokeWidth="2" /></g>}
      {tool === "lasso" && <g transform="rotate(-18 28 40)"><ellipse cx="28" cy="39" rx="17" ry="25" fill="none" stroke={color} strokeWidth="5" /><path d="M40 58c7 5 10 9 8 14" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" /></g>}
    </svg>
  );
}

function Tool({ icon, label, active, onClick }: { icon: readonly (readonly [string, { readonly [key: string]: string | number }])[]; label: string; active?: boolean; onClick: () => void }) {
  return <button type="button" title={label} onClick={onClick} className={`grid size-9 place-items-center rounded-lg ${active ? "bg-zinc-950 text-white" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}><HugeiconsIcon icon={icon} size={18} /></button>;
}

function ElementView({ element, template, lockEditing, editable, onContentChange, onContentBlur }: { element: EditorElement; template: string; lockEditing?: boolean; editable?: boolean; onContentChange?: (value: string) => boolean; onContentBlur?: () => void }) {
  const textEditorRef = useRef<HTMLTextAreaElement>(null);
  const elementText = editableElementText(element);
  const [draftText, setDraftText] = useState(elementText ?? "");
  const [editError, setEditError] = useState("");
  useEffect(() => {
    if (!editable || lockEditing || !textEditorRef.current) return;
    const editor = textEditorRef.current;
    setDraftText(elementText ?? "");
    setEditError("");
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }, [editable, lockEditing, element.id, elementText]);
  const data = element.data;
  if (editable && !lockEditing && elementText !== null) {
    const isText = element.type === "text" || element.type === "sticky";
    const editorStyle: React.CSSProperties = element.type === "text"
      ? textStyle(data, template)
      : { fontFamily: noteFontFamily(data.font), fontSize: 14, lineHeight: 1.45, fontWeight: 300, color: "#000", background: element.type === "sticky" ? String(data.color ?? colors[0]) : "#fff" };
    return <div className="relative size-full">
      <textarea ref={textEditorRef} value={draftText} onChange={(event) => { setDraftText(event.currentTarget.value); setEditError(""); }} onBlur={(event) => {
        const saved = onContentChange?.(draftText) ?? false;
        if (!saved) {
          setEditError(element.type === "diagram" ? "Diagram must be valid JSON with nodes and edges arrays." : "Could not save this content.");
          event.currentTarget.focus();
          return;
        }
        onContentBlur?.();
      }} onPointerDown={(event) => event.stopPropagation()} spellCheck={false} className={`size-full resize-none overflow-auto rounded border-0 p-2 outline-none focus:ring-0 ${isText ? "" : "border border-zinc-300 bg-white/95 shadow-inner"}`} style={{ ...editorStyle, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} />
      {editError && <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-white px-1.5 py-1 text-[10px] font-medium text-red-700 shadow">{editError}</span>}
    </div>;
  }
  if (element.type === "stroke") return <StrokeView data={data} />;
  if (element.type === "text") {
    return <div className={`size-full whitespace-pre-wrap [overflow-wrap:anywhere] rounded ${data.padding ? "" : "p-2"}`} style={textStyle(data, template)}>{String(data.text ?? "")}</div>;
  }
  if (element.type === "sticky") return <div className="size-full rounded-lg p-3 text-sm shadow-sm" style={{ background: String(data.color ?? colors[0]), fontFamily: noteFontFamily(data.font), fontWeight: 300, color: "#000" }}>{String(data.text ?? "")}</div>;
  if (element.type === "shape") {
    const shape = String(data.shape ?? "rectangle");
    if (shape === "line" || shape === "arrow") return <div className="relative flex h-full items-center justify-center"><div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-zinc-800">{shape === "arrow" && <span className="float-right -mt-1 size-0 border-y-4 border-l-8 border-y-transparent border-l-zinc-800" />}</div>{String(data.label ?? data.text ?? "") && <span className="relative bg-white px-1 text-xs text-black">{String(data.label ?? data.text)}</span>}</div>;
    return <div className={`grid size-full place-items-center border-2 border-zinc-800 px-2 text-center text-sm text-black ${shape === "ellipse" ? "rounded-full" : "rounded-md"}`}>{String(data.label ?? data.text ?? "")}</div>;
  }
  if (element.type === "diagram") return <DiagramView data={data} width={element.width} height={element.height} />;
  if (element.type === "image") return isSafeHttpUrl(String(data.url ?? "")) ? <img src={String(data.url)} alt={String(data.name ?? "Uploaded")} className="size-full rounded-lg object-cover" /> : <div className="grid size-full place-items-center rounded-lg border border-zinc-200 bg-white text-xs text-zinc-500">Image unavailable</div>;
  if (element.type === "file") return isSafeHttpUrl(String(data.url ?? "")) ? <a href={String(data.url)} target="_blank" rel="noreferrer" className="flex size-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-sm"><HugeiconsIcon icon={FileUploadIcon} size={22} /><span className="truncate">{String(data.name)}</span></a> : <div className="flex size-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm"><HugeiconsIcon icon={FileUploadIcon} size={22} /><span className="truncate">{String(data.name)}</span></div>;
  if (element.type === "equation") return <div className="grid size-full place-items-center"><BlockMath math={String(data.equation ?? "")} /></div>;
  if (element.type === "code") return <pre className="size-full overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-100" style={{ fontWeight: 300 }}><code>{String(data.code ?? "")}</code></pre>;
  if (element.type === "link") return <LinkPreview url={String(data.url ?? "")} title={String(data.title ?? "Link")} />;
  if (element.type === "table") return <TableView data={data} />;
  if (element.type === "ordered") return <ol start={Number(data.start) || 1} className="list-decimal pl-6" style={listStyle(data, template)}>{(data.items as string[] ?? []).map((item, i) => <li key={i}>{item}</li>)}</ol>;
  if (element.type === "checklist") return <div style={listStyle(data, template)}>{(data.items as string[] ?? []).map((item, i) => <label key={i} className="flex items-start gap-2"><input type="checkbox" className="mt-1" />{item}</label>)}</div>;
  return <ul className="list-disc pl-6" style={listStyle(data, template)}>{(data.items as string[] ?? []).map((item, i) => <li key={i}>{item}</li>)}</ul>;
}

function textStyle(data: ElementData, template: string): React.CSSProperties {
  const fontSize = Number(data.fontSize);
  const lineHeight = Number(data.lineHeight);
  const isLined = template.toLowerCase().includes("lined");
  const linedTarget = data.heading === true ? 22 : 18;
  const resolvedLineHeight = isLined ? (Number.isFinite(lineHeight) && lineHeight > 0 ? Math.min(lineHeight, linedTarget) : linedTarget) : lineHeight;
  return {
    fontFamily: noteFontFamily(data.font),
    ...(Number.isFinite(fontSize) && fontSize > 0 ? { fontSize } : {}),
    ...(Number.isFinite(resolvedLineHeight) && resolvedLineHeight > 0 ? { lineHeight: `${resolvedLineHeight}px` } : {}),
    ...(typeof data.padding === "string" ? { padding: data.padding } : {}),
    fontWeight: data.heading === true ? 350 : 300,
    color: "#000",
  };
}

function listStyle(data: ElementData, template: string): React.CSSProperties {
  const fontSize = Number(data.fontSize);
  const rowHeight = Number(data.rowHeight);
  const isLined = template.toLowerCase().includes("lined");
  const resolvedLineHeight = isLined ? (Number.isFinite(rowHeight) && rowHeight > 0 ? Math.min(rowHeight, 18) : 18) : rowHeight;
  return {
    fontFamily: noteFontFamily(data.font),
    ...(Number.isFinite(fontSize) && fontSize > 0 ? { fontSize } : {}),
    ...(Number.isFinite(resolvedLineHeight) && resolvedLineHeight > 0 ? { lineHeight: `${resolvedLineHeight}px` } : {}),
    fontWeight: 300,
    color: "#000",
  };
}

function StrokeView({ data }: { data: ElementData }) {
  const points = (data.points as StrokePoint[]) ?? [];
  const kind = String(data.kind ?? "pen");
  const color = String(data.color ?? "#2563eb");
  const width = Number(data.width ?? 3);
  const opacity = kind === "highlighter" ? Number(data.opacity ?? 0.35) : 1;
  return (
    <svg viewBox="0 0 510 720" className="pointer-events-none size-full overflow-visible">
      {points.slice(1).map((point, index) => {
        const previous = points[index];
        const pressure = kind === "pen" ? Math.max(0.35, point.pressure ?? 0.5) : 1;
        const strokeWidth = kind === "pen" ? width * (0.55 + pressure * 0.75) : kind === "pencil" ? width : width;
        return <line key={`${point.x}-${point.y}-${index}`} x1={previous.x} y1={previous.y} x2={point.x} y2={point.y} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} strokeDasharray={kind === "pencil" ? "1 0.7" : undefined} />;
      })}
      {points.length === 1 && <circle cx={points[0].x} cy={points[0].y} r={width / 2} fill={color} opacity={opacity} />}
    </svg>
  );
}

function LinkPreview({ url, title }: { url: string; title: string }) {
  if (!isSafeHttpUrl(url)) return <div className="grid size-full place-items-center rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-600">Invalid link</div>;
  let youtube = "";
  try {
    const parsed = new URL(url);
    if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be"].includes(parsed.hostname.toLowerCase())) youtube = parsed.searchParams.get("v") ?? parsed.pathname.split("/").pop() ?? "";
  } catch {}
  if (/^[a-zA-Z0-9_-]{6,20}$/.test(youtube)) return <iframe title={title} className="size-full rounded-xl" src={`https://www.youtube.com/embed/${youtube}`} allowFullScreen />;
  const image = /\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(url);
  return <a href={url} target="_blank" rel="noreferrer" className="flex size-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
    {image ? <img src={url} alt="" className="h-24 w-full object-cover" /> : <div className="grid h-24 place-items-center bg-zinc-100"><HugeiconsIcon icon={Link01Icon} size={28} /></div>}
    <div className="p-3"><p className="truncate text-sm font-semibold">{title}</p><p className="truncate text-xs text-zinc-400">{url}</p></div>
  </a>;
}

function TableView({ data }: { data: ElementData }) {
  const rows = (data.rows as string[][]) ?? [["", ""], ["", ""]];
  return <table className="w-full border-collapse text-xs" style={{ fontFamily: noteFontFamily(data.font), fontWeight: 300, color: "#000" }}><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="border border-zinc-300 p-2">{cell}</td>)}</tr>)}</tbody></table>;
}

function PagePreview({ template, thumbnail }: { template: string; thumbnail?: boolean }) {
  const height = thumbnail ? "h-[190px]" : "h-full";
  const pageHeight = 720;
  const lower = template.toLowerCase();
  const horizontalRules = (step: number, start = step, color = "#dfe3eb") => Array.from({ length: Math.floor((pageHeight - start) / step) + 1 }, (_, index) => {
    const y = start + index * step;
    return <line key={`h-${y}`} x1="0" y1={y} x2="510" y2={y} stroke={color} strokeWidth="1" />;
  });
  const verticalRules = (step: number, color = "#e4e4e7") => Array.from({ length: Math.floor(510 / step) + 1 }, (_, index) => {
    const x = index * step;
    return <line key={`v-${x}`} x1={x} y1="0" x2={x} y2={pageHeight} stroke={color} strokeWidth="1" />;
  });
  if (lower.includes("grid")) return <div className={`${height} relative w-full overflow-hidden bg-white`}><svg aria-hidden="true" viewBox={`0 0 510 ${pageHeight}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">{verticalRules(18)}{horizontalRules(18)}</svg></div>;
  if (lower.includes("dotted")) return <div className={`${height} relative w-full overflow-hidden bg-white`}><svg aria-hidden="true" viewBox={`0 0 510 ${pageHeight}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">{Array.from({ length: Math.floor(pageHeight / 14) + 1 }, (_, row) => Array.from({ length: Math.floor(510 / 14) + 1 }, (_, col) => <circle key={`${row}-${col}`} cx={col * 14} cy={row * 14} r="1" fill="#d4d4d8" />))}</svg></div>;
  if (lower.includes("lined")) return (
    <div className={`${height} relative w-full overflow-hidden bg-white`}>
      <svg aria-hidden="true" viewBox={`0 0 510 ${pageHeight}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
        {Array.from({ length: Math.floor(pageHeight / 20) }, (_, index) => {
          const y = (index + 1) * 20;
          return <line key={y} x1="0" y1={y} x2="510" y2={y} stroke="#dfe3eb" strokeWidth="1" />;
        })}
      </svg>
      <span className={`pointer-events-none absolute inset-y-0 w-px bg-rose-300 ${thumbnail ? "left-[24px]" : "left-[84px]"}`} />
    </div>
  );
  if (lower.includes("cornell")) return (
    <div className={`${height} relative w-full overflow-hidden bg-white`}>
      <svg aria-hidden="true" viewBox={`0 0 510 ${pageHeight}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">{horizontalRules(24, 26, "#e4e4e7")}<line x1="178.5" y1="0" x2="178.5" y2={pageHeight} stroke="#d4d4d8" strokeWidth="1" /></svg>
    </div>
  );
  if (lower.includes("planner") || lower.includes("planning") || lower.includes("daily") || lower.includes("weekly") || lower.includes("monthly")) return (
    <div className={`${height} relative w-full overflow-hidden bg-white`}>
      <div className="absolute inset-x-6 top-4 h-7 rounded-md border border-zinc-200 bg-zinc-50" />
      <svg aria-hidden="true" viewBox={`0 0 510 ${pageHeight}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">{horizontalRules(24, 56, "#e4e4e7")}</svg>
    </div>
  );
  return <div className={`${height} w-full bg-white`} />;
}
