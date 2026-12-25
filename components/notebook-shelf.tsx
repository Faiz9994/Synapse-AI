"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronDown, Loader2, LogOut, MoreVertical, Pencil, Plus, Search, Sparkles, Trash2, Youtube } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreateNotebookDialog } from "@/components/create-notebook-dialog";
import { DashboardAgentSidebar } from "@/components/dashboard-agent-sidebar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notebookHref } from "@/lib/notebooks/url";
import type { YoutubeSummary } from "@/lib/youtube";
import { placeElements, type ElementSpec } from "@/components/workspace/page-pagination";
import type { NotebookPage } from "@/components/workspace/use-notebook-doc";

type ShelfNotebook = {
  id: number;
  name: string;
  template: string;
  coverUrl: string | null;
};

type DashboardTab = "notebooks" | "youtube";

export function NotebookShelf({
  name,
  email,
  notebooks,
}: {
  name: string;
  email: string;
  notebooks: ShelfNotebook[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<DashboardTab>("notebooks");
  const [agentOpen, setAgentOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [renameNotebook, setRenameNotebook] = useState<ShelfNotebook | null>(null);
  const [deleteNotebook, setDeleteNotebook] = useState<ShelfNotebook | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [actionError, setActionError] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeLoading, setYoutubeLoading] = useState(false);
  const [youtubeError, setYoutubeError] = useState("");
  const [youtubeSummary, setYoutubeSummary] = useState<YoutubeSummary | null>(null);
  const [youtubeSaving, setYoutubeSaving] = useState(false);

  const filteredNotebooks = notebooks.filter((notebook) => notebook.name.toLowerCase().includes(query.toLowerCase()));
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  async function summarizeVideo() {
    setYoutubeError("");
    setYoutubeSummary(null);
    setYoutubeLoading(true);
    try {
      const response = await fetch("/api/youtube", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: youtubeUrl }) });
      const data = await response.json() as YoutubeSummary & { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not summarize this video.");
      setYoutubeSummary(data);
    } catch (error) {
      setYoutubeError(error instanceof Error ? error.message : "Could not summarize this video.");
    } finally {
      setYoutubeLoading(false);
    }
  }

  async function saveYoutubeSummary() {
    if (!youtubeSummary) return;
    setYoutubeSaving(true);
    setYoutubeError("");
    const notebookName = `YouTube — ${youtubeSummary.title}`.slice(0, 80);
    try {
      const created = await fetch("/api/notebooks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: notebookName, template: "Lined", coverUrl: "preset:sage" }) });
      const createdData = await created.json() as { notebook?: { id: number }; message?: string };
      if (!created.ok || !createdData.notebook) throw new Error(createdData.message || "Could not create a notebook.");
      const specs: ElementSpec[] = [
        { type: "text", data: { text: youtubeSummary.title, font: "handwriting", heading: true } },
        { type: "text", data: { text: `Key takeaways\n${youtubeSummary.summary.map((item) => `• ${item}`).join("\n")}`, font: "handwriting" } },
        { type: "text", data: { text: `Chapters\n${youtubeSummary.chapters.length ? youtubeSummary.chapters.map((item) => `${item.timestamp} – ${item.title}`).join("\n") : "No chapter markers were found in the captions."}`, font: "handwriting" } },
        { type: "sticky", x: 296, width: 190, height: 120, data: { text: `Recap\n${youtubeSummary.recap}`, color: "#fff2a8", font: "handwriting" } },
      ];
      const initialPage: NotebookPage = { id: "youtube-summary", template: "Lined", elements: [] };
      let generatedId = 0;
      const { pages } = placeElements([initialPage], 0, specs, () => `youtube-${++generatedId}`);
      const saved = await fetch(`/api/notebooks/${createdData.notebook.id}/state`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ pages }) });
      if (!saved.ok) throw new Error("Notebook created, but the notes could not be saved. Open it and try again.");
      router.push(notebookHref({ id: createdData.notebook.id, name: notebookName }));
    } catch (error) {
      setYoutubeError(error instanceof Error ? error.message : "Could not save the notes.");
    } finally {
      setYoutubeSaving(false);
    }
  }

  return (
    <div className="notebook-dashboard min-h-screen bg-white text-zinc-950">
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[72px] max-w-[1440px] flex-wrap items-center gap-4 px-5 py-3 lg:px-8">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl border-2 border-zinc-950 bg-white text-xl font-bold">✎</span>
            <span className="hidden font-extrabold tracking-tight sm:block">SYNAPSE AI</span>
          </Link>

          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-2.5">
            {tab === "notebooks" && (
              <label className="relative hidden md:block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search notebooks"
                  className="h-10 w-[min(24vw,240px)] rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-zinc-400 focus:ring-3 focus:ring-zinc-950/5"
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => setAgentOpen((v) => !v)}
              aria-pressed={agentOpen}
              className={`flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold shadow-sm transition ${
                agentOpen
                  ? "border-zinc-950 bg-zinc-950 text-[#c7f36a]"
                  : "border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50"
              }`}
            >
              <Sparkles className="size-[17px]" />
              <span className="hidden sm:inline">AI Agent</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="h-10 shrink-0 rounded-xl bg-zinc-950 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 sm:px-4"
            >
              <Plus className="mr-1.5 inline size-4" />
              <span className="hidden sm:inline">Create Notebook</span>
              <span className="sm:hidden">Create</span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-1 rounded-full outline-none">
                <Avatar size="lg" className="size-10">
                  <AvatarFallback className="bg-[#dff3ad] font-semibold text-zinc-900">{initials || "N"}</AvatarFallback>
                </Avatar>
                <ChevronDown className="size-4 text-zinc-500" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-56 rounded-xl bg-white p-1.5">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-semibold">{name}</p>
                  <p className="truncate text-xs text-zinc-500">{email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuSeparator />
                <DropdownMenuItem className="p-0">
                  <form action="/api/auth/sign-out" method="post" className="w-full">
                    <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-red-600">
                      <LogOut />Sign Out
                    </button>
                  </form>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <nav aria-label="Dashboard sections" className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] gap-2 overflow-x-auto px-5 lg:px-8">
          <button type="button" onClick={() => setTab("notebooks")} className={`flex h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition ${tab === "notebooks" ? "border-zinc-950 text-zinc-950" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}><BookOpen className="size-4" />Notebooks<span className="grid size-5 place-items-center rounded-full bg-[#a7f33e] text-[11px] text-zinc-950">{notebooks.length}</span></button>
          <button type="button" onClick={() => setTab("youtube")} className={`flex h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition ${tab === "youtube" ? "border-zinc-950 text-zinc-950" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}><Youtube className="size-4" />YouTube Summarizer</button>
        </div>
      </nav>
      <main className="mx-auto max-w-[1440px] px-5 py-10 lg:px-8 lg:py-12">
        <section className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.045em] sm:text-5xl">Good afternoon, <span className="bg-[#a7f33e] px-1.5">{name.split(/\s+/)[0]}</span></h1>
            <p className="mt-3 text-base text-zinc-500">Pick up where you left off, or start something new.</p>
          </div>

          <span className="rounded-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600">{notebooks.length} {notebooks.length === 1 ? "notebook" : "notebooks"}</span>
        </section>

        {tab === "notebooks" && (
          <>
            <label className="relative mb-6 block md:hidden">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search notebooks"
                className="h-11 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-zinc-400"
              />
            </label>

            <section className="notebook-grid">
              {query && filteredNotebooks.length === 0 ? (
                <div className="grid min-h-[300px] place-items-center px-6 text-center">
                  <div>
                    <p className="text-lg font-semibold">No notebooks found</p>
                    <p className="mt-2 text-sm text-zinc-500">No notebooks match “{query}”.</p>
                  </div>
                </div>
              ) : notebooks.length === 0 && !query ? (
                <div className="grid min-h-[300px] place-items-center px-6 py-16 text-center">
                  <div className="max-w-md">
                    <div className="mx-auto grid size-16 place-items-center rounded-2xl border border-zinc-200 bg-[#f7f8f4] text-zinc-700">
                      <span className="relative grid size-9 place-items-center rounded-lg bg-zinc-950 text-[#c7f36a]">
                        N
                        <span className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full border-2 border-white bg-[#c7f36a] text-zinc-950">
                          <Plus className="size-3" />
                        </span>
                      </span>
                    </div>
                    <h2 className="mt-6 text-2xl font-semibold tracking-tight">Create your first notebook</h2>
                    <p className="mt-3 text-sm leading-6 text-zinc-500">
                      Capture ideas, organize your notes, and turn YouTube videos into study notes.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="notebook-cards">
                  <button type="button" onClick={() => setCreateOpen(true)} className="create-notebook-card"><span className="create-notebook-plus"><Plus className="size-7" /></span><strong>Create notebook</strong><span>Pick a cover and template</span></button>
                  {filteredNotebooks.map((notebook) => (
                    <article key={notebook.id} onClick={() => router.push(notebookHref(notebook))} className="notebook-card relative cursor-pointer overflow-hidden rounded-2xl border border-zinc-200 bg-white transition hover:-translate-y-1 hover:shadow-lg">
                      <NotebookCover notebook={notebook} />
                      <DropdownMenu>
                        <DropdownMenuTrigger onClick={(event) => event.stopPropagation()} className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-white/90 text-zinc-700 shadow-sm outline-none backdrop-blur">
                          <MoreVertical className="size-4" />
                          <span className="sr-only">Notebook options</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" sideOffset={6} className="w-44 rounded-xl bg-white p-1.5">
                          <DropdownMenuItem onClick={(event) => { event.stopPropagation(); setRenameValue(notebook.name); setRenameNotebook(notebook); setActionError(""); }} className="gap-2 rounded-lg px-2.5 py-2">
                            <Pencil />Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={(event) => { event.stopPropagation(); setDeleteNotebook(notebook); setActionError(""); }} className="gap-2 rounded-lg px-2.5 py-2 text-red-600">
                            <Trash2 />Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <div className="px-4 py-4">
                        <h2 className="truncate font-semibold">{notebook.name}</h2>
                        <p className="mt-1 truncate text-xs text-zinc-400">{notebook.template}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "youtube" && (
          <section className="mx-auto max-w-4xl overflow-hidden rounded-2xl border-2 border-zinc-950 bg-white shadow-[6px_6px_0_#171717]">
            <div className="border-b-2 border-zinc-950 bg-[#a7f33e] px-6 py-5">
              <h2 className="text-2xl font-extrabold tracking-tight">YouTube Video Summarizer</h2>
              <p className="mt-1 text-sm text-zinc-800">Turn public video captions into clear study notes using your configured Gemini model.</p>
            </div>
            <div className="space-y-5 p-6">
              <form onSubmit={(event) => { event.preventDefault(); void summarizeVideo(); }} className="flex flex-col gap-3 sm:flex-row">
                <input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} type="url" required placeholder="Paste a YouTube video URL" className="h-12 min-w-0 flex-1 rounded-xl border-2 border-zinc-950 bg-white px-4 text-sm outline-none focus:ring-4 focus:ring-[#a7f33e]/40" />
                <button disabled={youtubeLoading} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-zinc-950 bg-zinc-950 px-6 text-sm font-bold text-white shadow-[3px_3px_0_#a7f33e] disabled:opacity-60">{youtubeLoading ? <Loader2 className="size-4 animate-spin" /> : <Youtube className="size-4" />}{youtubeLoading ? "Summarizing…" : "Summarize"}</button>
              </form>
              <p className="text-xs text-zinc-500">Captions must be available on the video.</p>
              {youtubeError && <div role="alert" className="rounded-xl border-2 border-red-700 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{youtubeError}</div>}
              {youtubeSummary && <article className="space-y-5 rounded-xl border-2 border-zinc-950 p-5 shadow-[3px_3px_0_#a7f33e]">
                <h3 className="text-xl font-extrabold">{youtubeSummary.title}</h3>
                <section><h4 className="mb-2 font-bold">Key takeaways</h4><ul className="list-disc space-y-1 pl-5 text-sm leading-6">{youtubeSummary.summary.map((item, index) => <li key={index}>{item}</li>)}</ul></section>
                <section><h4 className="mb-2 font-bold">Chapters</h4>{youtubeSummary.chapters.length ? <ul className="space-y-1 text-sm">{youtubeSummary.chapters.map((item, index) => <li key={index}><span className="mr-2 rounded bg-[#eaffc5] px-1.5 py-0.5 font-mono text-xs font-bold">{item.timestamp}</span>{item.title}</li>)}</ul> : <p className="text-sm text-zinc-500">No chapter markers were found in the captions.</p>}</section>
                <aside className="rounded-xl border-2 border-zinc-950 bg-[#fff2a8] p-4 text-sm"><strong>Recap sticky</strong><p className="mt-1">{youtubeSummary.recap}</p></aside>
                <button type="button" disabled={youtubeSaving} onClick={() => void saveYoutubeSummary()} className="inline-flex h-11 items-center gap-2 rounded-xl border-2 border-zinc-950 bg-[#a7f33e] px-5 text-sm font-extrabold shadow-[3px_3px_0_#171717] disabled:opacity-60">{youtubeSaving && <Loader2 className="size-4 animate-spin" />}{youtubeSaving ? "Saving…" : "Save to Notebook"}</button>
              </article>}
            </div>
          </section>
        )}
      </main>

      <DashboardAgentSidebar
        open={agentOpen}
        onClose={() => setAgentOpen(false)}
        notebooks={notebooks.map((nb) => ({ id: nb.id, name: nb.name, template: nb.template }))}
        onDataChanged={() => router.refresh()}
      />

      <CreateNotebookDialog open={createOpen} onOpenChange={setCreateOpen} />
      <Dialog open={Boolean(renameNotebook)} onOpenChange={(open) => !open && setRenameNotebook(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename notebook</DialogTitle>
            <DialogDescription>Enter a new name for this notebook.</DialogDescription>
          </DialogHeader>
          <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} className="h-11 rounded-xl" />
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameNotebook(null)}>Cancel</Button>
            <Button onClick={async () => {
              if (!renameNotebook || !renameValue.trim()) { setActionError("Enter a notebook name."); return; }
              const response = await fetch(`/api/notebooks/${renameNotebook.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: renameValue }) });
              if (!response.ok) { setActionError((await response.json()).message ?? "Could not rename notebook."); return; }
              setRenameNotebook(null);
              router.refresh();
            }}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(deleteNotebook)} onOpenChange={(open) => !open && setDeleteNotebook(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete notebook?</DialogTitle>
            <DialogDescription>“{deleteNotebook?.name}” and its stored cover will be permanently deleted.</DialogDescription>
          </DialogHeader>
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteNotebook(null)}>Cancel</Button>
            <Button variant="destructive" onClick={async () => {
              if (!deleteNotebook) return;
              const response = await fetch(`/api/notebooks/${deleteNotebook.id}`, { method: "DELETE" });
              if (!response.ok) { setActionError((await response.json()).message ?? "Could not delete notebook."); return; }
              setDeleteNotebook(null);
              router.refresh();
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NotebookCover({ notebook }: { notebook: ShelfNotebook }) {
  const preset = notebook.coverUrl?.replace("preset:", "");
  const presets: Record<string, string> = {
    sage: "linear-gradient(135deg,#dce8d2,#91a87a)",
    sunset: "linear-gradient(135deg,#fed7aa,#fb7185)",
    sky: "linear-gradient(135deg,#bae6fd,#818cf8)",
    sand: "linear-gradient(135deg,#fde68a,#f59e0b)",
    lavender: "linear-gradient(135deg,#ddd6fe,#a78bfa)",
    clay: "linear-gradient(135deg,#fecaca,#b45309)",
  };

  if (notebook.coverUrl?.startsWith("preset:")) {
    return <div className="h-[210px]" style={{ background: preset ? (presets[preset] ?? presets.sage) : presets.sage }} />;
  }
  if (notebook.coverUrl) {
    return <img src={notebook.coverUrl} alt="" className="h-[210px] w-full object-cover" />;
  }
  return <div className="h-[210px]" style={{ background: presets.sage }} />;
}
