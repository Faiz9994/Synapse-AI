"use client";

import "katex/dist/katex.min.css";
import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon, ViewSidebarLeftIcon, Cursor01Icon, TextIcon, StickyNote01Icon,
  ImageUploadIcon, FileUploadIcon, ZoomInIcon, ZoomOutIcon, PlusIcon, Share01Icon,
  MoreVerticalIcon, PenTool01Icon, PencilIcon, EraserIcon, CircleIcon, SquareIcon,
  Delete02Icon, UndoIcon, RedoIcon, Link01Icon,
} from "@hugeicons/core-free-icons";
import { BlockMath } from "react-katex";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type ElementData = Record<string, unknown>;
type EditorElement = { id: string; type: string; x: number; y: number; width: number; height: number; data: ElementData };
type EditorPage = { id: number | string; template: string; elements: EditorElement[] };
type Props = { notebookId: number; notebookName: string; template: string; initialPages?: EditorPage[] };
type Tool = "select" | "hand" | "lasso" | "text" | "sticky" | "shape";

const colors = ["#fff2a8", "#ffd6d6", "#d6edff", "#dff5d8"];

export function NotebookWorkspace({ notebookId, notebookName, template, initialPages }: Props) {
  const [pages, setPages] = useState<EditorPage[]>(initialPages?.length ? initialPages : [{ id: "page-1", template, elements: [] }]);
  const [activePage, setActivePage] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  const [shape, setShape] = useState("rectangle");
  const [stickyColor, setStickyColor] = useState(colors[0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [saving, setSaving] = useState<"Saving…" | "Saved">("Saved");
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spaceDown, setSpaceDown] = useState(false);
  const history = useRef<EditorPage[][]>([]);
  const future = useRef<EditorPage[][]>([]);
  const drag = useRef<{ id: string; startX: number; startY: number; x: number; y: number; resize?: boolean } | null>(null);
  const panDrag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const lassoDrag = useRef<{ x: number; y: number } | null>(null);
  const [lassoRect, setLassoRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function snapshot(next: EditorPage[]) {
    history.current.push(JSON.parse(JSON.stringify(pages)));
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
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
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
        if (element) navigator.clipboard.writeText(JSON.stringify(element));
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "v") {
        navigator.clipboard.readText().then((text) => {
          try {
            const element = JSON.parse(text) as EditorElement;
            if (element?.id) addElement({ type: element.type, x: element.x + 20, y: element.y + 20, width: element.width, height: element.height, data: element.data });
          } catch {}
        });
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (selected) snapshot(pages.map((page, index) => index === activePage ? { ...page, elements: page.elements.filter((item) => item.id !== selected) } : page));
      }
      if (key === "v") setTool("select");
      if (key === "h") setTool("hand");
      if (key === "l") setTool("lasso");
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
    const response = await fetch("/api/notebooks/upload-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: file.type, folder: "assets" }) });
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
    if (pageIndex !== activePage) setActivePage(pageIndex);
    if (tool === "hand" || spaceDown) {
      panDrag.current = { startX: event.clientX, startY: event.clientY, x: pan.x, y: pan.y };
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / (zoom / 100);
    const y = (event.clientY - rect.top) / (zoom / 100);
    if (tool === "lasso") {
      lassoDrag.current = { x, y };
      setLassoRect({ x, y, width: 0, height: 0 });
      return;
    }
    if (tool === "text") addElement({ type: "text", x, y, width: 220, height: 50, data: { text: "Type here" } });
    if (tool === "sticky") addElement({ type: "sticky", x, y, width: 170, height: 140, data: { text: "New note", color: stickyColor } });
    if (tool === "shape") addElement({ type: "shape", x, y, width: 140, height: 90, data: { shape } });
  }

  function elementPointerDown(event: ReactPointerEvent, element: EditorElement) {
    event.stopPropagation();
    setSelected(element.id);
    if (tool !== "select") return;
    drag.current = { id: element.id, startX: event.clientX, startY: event.clientY, x: element.x, y: element.y };
  }
  function pointerMove(event: ReactPointerEvent) {
    if (panDrag.current) {
      setPan({ x: panDrag.current.x + event.clientX - panDrag.current.startX, y: panDrag.current.y + event.clientY - panDrag.current.startY });
    }
    if (lassoDrag.current) {
      const target = event.target as HTMLElement;
      const page = target.closest("section");
      if (page) {
        const rect = page.getBoundingClientRect();
        const x = (event.clientX - rect.left) / (zoom / 100);
        const y = (event.clientY - rect.top) / (zoom / 100);
        setLassoRect({
          x: Math.min(lassoDrag.current.x, x),
          y: Math.min(lassoDrag.current.y, y),
          width: Math.abs(x - lassoDrag.current.x),
          height: Math.abs(y - lassoDrag.current.y),
        });
      }
    }
    if (!drag.current) return;
    const deltaX = (event.clientX - drag.current.startX) / (zoom / 100);
    const deltaY = (event.clientY - drag.current.startY) / (zoom / 100);
    updateActive((page) => ({ ...page, elements: page.elements.map((element) => {
      if (element.id !== drag.current?.id) return element;
      if (drag.current.resize) return { ...element, width: Math.max(40, element.width + deltaX), height: Math.max(24, element.height + deltaY) };
      return { ...element, x: drag.current!.x + deltaX, y: drag.current!.y + deltaY };
    }) }));
  }
  function pointerUp() {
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
    drag.current = null;
    panDrag.current = null;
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
    snapshot([...pages, { id: `page-${crypto.randomUUID()}`, template: "Blank", elements: [] }]);
  }

  return (
    <div className="h-screen overflow-hidden bg-[#ececea] text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100" onPointerMove={pointerMove} onPointerUp={pointerUp}>
      <header className="relative z-30 flex h-16 items-center border-b border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex min-w-[230px] items-center gap-1">
          <Link href="/dashboard" aria-label="Back" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={ArrowLeft01Icon} size={20} /></Link>
          <button type="button" onClick={() => setSidebarOpen((open) => !open)} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={ViewSidebarLeftIcon} size={20} /></button>
          <div className="ml-1 min-w-0"><p className="truncate text-sm font-semibold">{notebookName}</p><p className="text-[10px] text-zinc-400">{saving}</p></div>
        </div>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
          <Tool icon={Cursor01Icon} label="Select (V)" active={tool === "select"} onClick={() => setTool("select")} />
          <Tool icon={PenTool01Icon} label="Hand (H)" active={tool === "hand"} onClick={() => setTool("hand")} />
          <Tool icon={PencilIcon} label="Lasso (L)" active={tool === "lasso"} onClick={() => setTool("lasso")} />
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
          <button type="button" onClick={() => imageInput.current?.click()} title="Upload image" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={ImageUploadIcon} size={18} /></button>
          <button type="button" onClick={() => fileInput.current?.click()} title="Upload file" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={FileUploadIcon} size={18} /></button>
          <input ref={imageInput} type="file" accept="image/*" hidden onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "image")} />
          <input ref={fileInput} type="file" accept="image/*,application/pdf" hidden onChange={(event) => event.target.files?.[0] && upload(event.target.files[0], "file")} />
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={undo} title="Undo" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={UndoIcon} size={18} /></button>
          <button type="button" onClick={redo} title="Redo" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={RedoIcon} size={18} /></button>
          <button type="button" onClick={() => setZoom((value) => Math.max(70, value - 10))} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={ZoomOutIcon} size={18} /></button>
          <span className="w-11 text-center text-xs text-zinc-500">{zoom}%</span>
          <button type="button" onClick={() => setZoom((value) => Math.min(150, value + 10))} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={ZoomInIcon} size={18} /></button>
          <button type="button" onClick={addPage} className="flex h-9 items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white"><HugeiconsIcon icon={PlusIcon} size={16} /><span className="hidden xl:inline">New page</span></button>
          <button type="button" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100"><HugeiconsIcon icon={Share01Icon} size={18} /></button>
        </div>
      </header>

      <div className="flex h-[calc(100vh-64px)]">
        {sidebarOpen && (
          <aside className="w-[210px] shrink-0 overflow-y-auto border-r border-zinc-200 bg-[#f7f7f5] p-3 dark:border-zinc-800 dark:bg-zinc-900">
            {pages.map((page, index) => (
              <div key={String(page.id)} className="mb-4">
                <button type="button" onClick={() => setActivePage(index)} className={`h-[118px] w-full overflow-hidden rounded-md border-2 bg-white ${activePage === index ? "border-zinc-950" : "border-transparent"}`}><PagePreview template={page.template} thumbnail /></button>
                <div className="mt-1 flex items-center text-[11px] text-zinc-500"><span>{index + 1}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="ml-auto grid size-6 place-items-center rounded-md"><HugeiconsIcon icon={MoreVerticalIcon} size={15} /></DropdownMenuTrigger>
                    <DropdownMenuContent className="w-44 rounded-xl bg-white p-1"><DropdownMenuItem onClick={addPage}>Add page</DropdownMenuItem><DropdownMenuItem onClick={() => snapshot(pages.filter((_, i) => i !== index))}>Delete page</DropdownMenuItem><DropdownMenuItem onClick={() => snapshot([...pages.slice(0, index + 1), { ...page, id: `page-${crypto.randomUUID()}`, elements: page.elements.map((item) => ({ ...item, id: crypto.randomUUID() })) }, ...pages.slice(index + 1)])}>Duplicate page</DropdownMenuItem></DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </aside>
        )}

        <main className="relative flex-1 overflow-auto">
          <div className="mx-auto flex min-h-full w-max flex-col gap-8 py-10 transition-transform" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`, transformOrigin: "top center" }}>
            {pages.map((page, pageIndex) => (
              <section key={String(page.id)} onPointerDown={(event) => canvasPointerDown(event, pageIndex)} className={`relative h-[720px] w-[510px] overflow-hidden bg-white shadow-[0_8px_35px_rgba(0,0,0,.12)] ${activePage === pageIndex ? "ring-1 ring-zinc-400" : ""}`}>
                <PagePreview template={page.template} />
                {lassoRect && activePage === pageIndex && <div className="pointer-events-none absolute border border-dashed border-blue-500 bg-blue-500/10" style={{ left: lassoRect.x, top: lassoRect.y, width: lassoRect.width, height: lassoRect.height }} />}
                {page.elements.map((element) => (
                  <div key={element.id} onPointerDown={(event) => elementPointerDown(event, element)} className={`absolute ${selected === element.id ? "ring-2 ring-blue-500" : ""}`} style={{ left: element.x, top: element.y, width: element.width, height: element.height }}>
                    <ElementView element={element} />
                    {selected === element.id && <span onPointerDown={(event) => { event.stopPropagation(); setSelected(element.id); drag.current = { id: element.id, startX: event.clientX, startY: event.clientY, x: element.x, y: element.y, resize: true }; }} className="absolute -bottom-1.5 -right-1.5 size-3 cursor-se-resize rounded-full border border-white bg-blue-500" />}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </main>
      </div>

      <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-zinc-200 bg-white/95 p-2 shadow-[0_12px_40px_rgba(0,0,0,.16)] dark:border-zinc-700 dark:bg-zinc-900/95">
        <Tool icon={Cursor01Icon} label="Select" active={tool === "select"} onClick={() => setTool("select")} />
        <Tool icon={PenTool01Icon} label="Hand" active={tool === "hand"} onClick={() => setTool("hand")} />
        <Tool icon={TextIcon} label="Text" active={tool === "text"} onClick={() => setTool("text")} />
        <Tool icon={StickyNote01Icon} label="Sticky" active={tool === "sticky"} onClick={() => setTool("sticky")} />
        <DropdownMenu>
          <DropdownMenuTrigger className="grid size-9 place-items-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800"><HugeiconsIcon icon={PlusIcon} size={18} /></DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-48 rounded-xl bg-white p-1 dark:bg-zinc-900">
            {["table", "link", "code", "equation", "list", "ordered", "checklist"].map((item) => <DropdownMenuItem key={item} onClick={() => insert(item)}>{item}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="mx-1 h-6 w-px bg-zinc-200" />
        <Tool icon={PencilIcon} label="Pen" onClick={() => undefined} />
        <Tool icon={EraserIcon} label="Eraser" onClick={() => undefined} />
        <Tool icon={CircleIcon} label="Ellipse" onClick={() => { setShape("ellipse"); setTool("shape"); }} />
        <Tool icon={SquareIcon} label="Rectangle" onClick={() => { setShape("rectangle"); setTool("shape"); }} />
        <Tool icon={Delete02Icon} label="Delete selected" onClick={() => selected && snapshot(pages.map((page, i) => i === activePage ? { ...page, elements: page.elements.filter((item) => item.id !== selected) } : page))} />
      </div>
    </div>
  );
}

function Tool({ icon, label, active, onClick }: { icon: readonly (readonly [string, { readonly [key: string]: string | number }])[]; label: string; active?: boolean; onClick: () => void }) {
  return <button type="button" title={label} onClick={onClick} className={`grid size-9 place-items-center rounded-lg ${active ? "bg-zinc-950 text-white" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}><HugeiconsIcon icon={icon} size={18} /></button>;
}

function ElementView({ element }: { element: EditorElement }) {
  const data = element.data;
  if (element.type === "text") return <div contentEditable suppressContentEditableWarning className="size-full whitespace-pre-wrap rounded p-2 outline-none">{String(data.text ?? "")}</div>;
  if (element.type === "sticky") return <div className="size-full rounded-lg p-3 text-sm shadow-sm" style={{ background: String(data.color ?? colors[0]) }}>{String(data.text ?? "")}</div>;
  if (element.type === "shape") {
    const shape = String(data.shape ?? "rectangle");
    if (shape === "line" || shape === "arrow") return <div className="flex h-full items-center"><div className="h-0.5 w-full bg-zinc-800">{shape === "arrow" && <span className="float-right -mt-1 size-0 border-y-4 border-l-8 border-y-transparent border-l-zinc-800" />}</div></div>;
    return <div className={`size-full border-2 border-zinc-800 ${shape === "ellipse" ? "rounded-full" : "rounded-md"}`} />;
  }
  if (element.type === "image") return <img src={String(data.url)} alt={String(data.name ?? "Uploaded")} className="size-full rounded-lg object-cover" />;
  if (element.type === "file") return <a href={String(data.url)} target="_blank" rel="noreferrer" className="flex size-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-sm"><HugeiconsIcon icon={FileUploadIcon} size={22} /><span className="truncate">{String(data.name)}</span></a>;
  if (element.type === "equation") return <div className="grid size-full place-items-center"><BlockMath math={String(data.equation ?? "")} /></div>;
  if (element.type === "code") return <pre className="size-full overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-100"><code>{String(data.code ?? "")}</code></pre>;
  if (element.type === "link") return <LinkPreview url={String(data.url ?? "")} title={String(data.title ?? "Link")} />;
  if (element.type === "table") return <TableView data={data} />;
  if (element.type === "ordered") return <ol className="list-decimal pl-6">{(data.items as string[] ?? []).map((item, i) => <li key={i}>{item}</li>)}</ol>;
  if (element.type === "checklist") return <div>{(data.items as string[] ?? []).map((item, i) => <label key={i} className="flex gap-2"><input type="checkbox" />{item}</label>)}</div>;
  return <ul className="list-disc pl-6">{(data.items as string[] ?? []).map((item, i) => <li key={i}>{item}</li>)}</ul>;
}

function LinkPreview({ url, title }: { url: string; title: string }) {
  let youtube = "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu")) youtube = parsed.searchParams.get("v") ?? parsed.pathname.split("/").pop() ?? "";
  } catch {}
  if (youtube) return <iframe title={title} className="size-full rounded-xl" src={`https://www.youtube.com/embed/${youtube}`} allowFullScreen />;
  const image = /\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(url);
  return <a href={url} target="_blank" rel="noreferrer" className="flex size-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
    {image ? <img src={url} alt="" className="h-24 w-full object-cover" /> : <div className="grid h-24 place-items-center bg-zinc-100"><HugeiconsIcon icon={Link01Icon} size={28} /></div>}
    <div className="p-3"><p className="truncate text-sm font-semibold">{title}</p><p className="truncate text-xs text-zinc-400">{url}</p></div>
  </a>;
}

function TableView({ data }: { data: ElementData }) {
  const rows = (data.rows as string[][]) ?? [["", ""], ["", ""]];
  return <table className="w-full border-collapse text-xs"><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="border border-zinc-300 p-2">{cell}</td>)}</tr>)}</tbody></table>;
}

function PagePreview({ template, thumbnail }: { template: string; thumbnail?: boolean }) {
  const height = thumbnail ? "h-[118px]" : "h-full";
  if (template.toLowerCase().includes("grid")) return <div className={`${height} w-full`} style={{ backgroundImage: "linear-gradient(to right,#e4e4e7 1px,transparent 1px),linear-gradient(to bottom,#e4e4e7 1px,transparent 1px)", backgroundSize: "18px 18px" }} />;
  if (template.toLowerCase().includes("dotted")) return <div className={`${height} w-full`} style={{ backgroundImage: "radial-gradient(#d4d4d8 1px,transparent 1px)", backgroundSize: "14px 14px" }} />;
  if (template.toLowerCase().includes("lined")) return <div className={`${height} w-full`} style={{ backgroundImage: "linear-gradient(to bottom,transparent 31px,#e4e4e7 32px)", backgroundSize: "100% 32px" }} />;
  return <div className={`${height} w-full bg-white`} />;
}
