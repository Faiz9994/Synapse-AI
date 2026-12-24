"use client";

import { useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ViewSidebarLeftIcon,
  Cursor01Icon,
  AiMagicIcon,
  TextIcon,
  StickyNote01Icon,
  ImageUploadIcon,
  FileUploadIcon,
  ZoomInIcon,
  ZoomOutIcon,
  PlusIcon,
  Share01Icon,
  MoreVerticalIcon,
  PenTool01Icon,
  PencilIcon,
  EraserIcon,
  CircleIcon,
  SquareIcon,
  Copy01Icon,
  Delete02Icon,
  Add01Icon,
} from "@hugeicons/core-free-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Props = { notebookId: number; notebookName: string; template: string };

export function NotebookWorkspace({ notebookId, notebookName, template }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [pages, setPages] = useState([1, 2, 3]);
  const [activePage, setActivePage] = useState(1);
  const [zoom, setZoom] = useState(100);

  return (
    <div className="h-screen overflow-hidden bg-[#ececea] text-zinc-950">
      <header className="relative z-30 flex h-16 items-center border-b border-zinc-200 bg-white px-3">
        <div className="flex min-w-[230px] items-center gap-1">
          <Link href="/dashboard" aria-label="Back to notebook shelf" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={20} />
          </Link>
          <button type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label="Toggle pages sidebar" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100">
            <HugeiconsIcon icon={ViewSidebarLeftIcon} size={20} />
          </button>
          <div className="ml-1 min-w-0">
            <p className="truncate text-sm font-semibold">{notebookName}</p>
            <p className="text-[10px] text-zinc-400">Saved</p>
          </div>
        </div>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-sm">
          <Tool icon={Cursor01Icon} label="Cursor" active />
          <Tool icon={AiMagicIcon} label="AI Cursor" />
          <Tool icon={TextIcon} label="Text" />
          <Tool icon={StickyNote01Icon} label="Sticky note" />
          <Tool icon={ImageUploadIcon} label="Upload image" />
          <Tool icon={FileUploadIcon} label="Upload file" />
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setZoom((value) => Math.max(70, value - 10))} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100" aria-label="Zoom out"><HugeiconsIcon icon={ZoomOutIcon} size={18} /></button>
          <span className="w-11 text-center text-xs text-zinc-500">{zoom}%</span>
          <button type="button" onClick={() => setZoom((value) => Math.min(150, value + 10))} className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100" aria-label="Zoom in"><HugeiconsIcon icon={ZoomInIcon} size={18} /></button>
          <button type="button" onClick={() => setPages((current) => [...current, Math.max(...current) + 1])} className="flex h-9 items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white">
            <HugeiconsIcon icon={PlusIcon} size={16} /> <span className="hidden xl:inline">New page</span>
          </button>
          <button type="button" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100" aria-label="Share"><HugeiconsIcon icon={Share01Icon} size={18} /></button>
          <button type="button" className="grid size-9 place-items-center rounded-lg hover:bg-zinc-100" aria-label="More options"><HugeiconsIcon icon={MoreVerticalIcon} size={18} /></button>
        </div>
      </header>

      <div className="flex h-[calc(100vh-64px)]">
        {sidebarOpen && (
          <aside className="w-[210px] shrink-0 overflow-y-auto border-r border-zinc-200 bg-[#f7f7f5] p-3">
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-zinc-500">Pages</p>
              <button type="button" onClick={() => setPages((current) => [...current, Math.max(...current) + 1])} className="grid size-7 place-items-center rounded-md hover:bg-zinc-200"><HugeiconsIcon icon={Add01Icon} size={16} /></button>
            </div>
            {pages.map((page, index) => (
              <div key={page} className="group mb-4">
                <button type="button" onClick={() => setActivePage(page)} className={`relative block w-full overflow-hidden rounded-md border-2 bg-white ${activePage === page ? "border-zinc-950" : "border-transparent"}`}>
                  <PagePreview template={template} thumbnail />
                </button>
                <div className="mt-1 flex items-center">
                  <span className="text-[11px] text-zinc-500">{index + 1}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="ml-auto grid size-6 place-items-center rounded-md opacity-0 hover:bg-zinc-200 group-hover:opacity-100">
                      <HugeiconsIcon icon={MoreVerticalIcon} size={15} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-44 rounded-xl bg-white p-1">
                      <DropdownMenuItem onClick={() => setPages((current) => [...current, Math.max(...current) + 1])}>Add page</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setPages((current) => current.length > 1 ? current.filter((item) => item !== page) : current)}>Delete page</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setPages((current) => [...current, Math.max(...current) + 1])}>Duplicate page</DropdownMenuItem>
                      <DropdownMenuItem>Change template</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </aside>
        )}

        <main className="relative flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-max flex-col gap-8 py-10" style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}>
            {pages.map((page, index) => (
              <section key={page} onClick={() => setActivePage(page)} className={`relative h-[720px] w-[510px] overflow-hidden bg-white shadow-[0_8px_35px_rgba(0,0,0,.12)] ${activePage === page ? "ring-1 ring-zinc-400" : ""}`}>
                <PagePreview template={template} />
                <span className="absolute bottom-3 right-4 text-[10px] text-zinc-400">{index + 1}</span>
              </section>
            ))}
          </div>
        </main>
      </div>

      <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-zinc-200 bg-white/95 p-2 shadow-[0_12px_40px_rgba(0,0,0,.16)] backdrop-blur">
        <DrawingTool icon={PenTool01Icon} label="Pen" active />
        <DrawingTool icon={PencilIcon} label="Pencil" />
        <DrawingTool icon={EraserIcon} label="Eraser" />
        <span className="mx-1 h-6 w-px bg-zinc-200" />
        <DrawingTool icon={CircleIcon} label="Circle" />
        <DrawingTool icon={SquareIcon} label="Square" />
        <DrawingTool icon={Delete02Icon} label="Clear" />
        <DrawingTool icon={Copy01Icon} label="Duplicate" />
      </div>
    </div>
  );
}

function Tool({ icon, label, active }: { icon: readonly (readonly [string, { readonly [key: string]: string | number }])[]; label: string; active?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} className={`grid size-9 place-items-center rounded-lg ${active ? "bg-zinc-950 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
      <HugeiconsIcon icon={icon} size={18} />
    </button>
  );
}

function DrawingTool({ icon, label, active }: { icon: readonly (readonly [string, { readonly [key: string]: string | number }])[]; label: string; active?: boolean }) {
  return <button type="button" title={label} aria-label={label} className={`grid size-9 place-items-center rounded-xl ${active ? "bg-zinc-950 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}><HugeiconsIcon icon={icon} size={18} /></button>;
}

function PagePreview({ template, thumbnail = false }: { template: string; thumbnail?: boolean }) {
  const lower = template.toLowerCase();
  const height = thumbnail ? "h-[118px]" : "h-full";
  if (lower.includes("grid")) return <div className={`${height} w-full`} style={{ backgroundImage: "linear-gradient(to right,#e4e4e7 1px,transparent 1px),linear-gradient(to bottom,#e4e4e7 1px,transparent 1px)", backgroundSize: "18px 18px" }} />;
  if (lower.includes("dotted")) return <div className={`${height} w-full`} style={{ backgroundImage: "radial-gradient(#d4d4d8 1px,transparent 1px)", backgroundSize: "14px 14px" }} />;
  if (lower.includes("lined")) return <div className={`${height} w-full`} style={{ backgroundImage: "linear-gradient(to bottom,transparent 31px,#e4e4e7 32px)", backgroundSize: "100% 32px" }} />;
  if (lower.includes("cornell")) return <div className={`${height} grid grid-cols-[32%_68%]`}><div className="border-r border-zinc-200" /><div /></div>;
  if (lower.includes("monthly")) return <div className={`${height} grid grid-cols-4 grid-rows-4 gap-px bg-zinc-200`}>{Array.from({ length: 16 }).map((_, i) => <div key={i} className="bg-white" />)}</div>;
  return <div className={`${height} w-full bg-white`} />;
}
