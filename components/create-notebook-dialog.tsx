"use client";

import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ImagePlus, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notebookHref } from "@/lib/notebooks/url";

const covers = [
  { id: "aurora", label: "Aurora", background: "linear-gradient(135deg,#b7f34a 0%,#a8f14a 35%,#17181f 36%,#17181f 67%,#b7f34a 68%)" },
  { id: "rose", label: "Rose", background: "linear-gradient(135deg,#ffe0e7,#f07a98)" },
  { id: "mint", label: "Mint", background: "linear-gradient(135deg,#c8ffe7,#40c991)" },
  { id: "cobalt", label: "Cobalt", background: "linear-gradient(135deg,#2555e9,#112c88)" },
  { id: "citrus", label: "Citrus", background: "linear-gradient(135deg,#f1fd5d,#ffad37)" },
  { id: "ocean", label: "Ocean", background: "linear-gradient(135deg,#55d9df,#2457a9)" },
  { id: "sunset", label: "Sunset", background: "linear-gradient(135deg,#ffcf5e,#fb5375 65%,#6b40b8)" },
];

const templates = [
  { category: "Basic", items: ["Blank", "Lined", "Grid", "Dotted"] },
  { category: "Planners", items: ["Daily planner", "Weekly planner", "Monthly planner", "Project plan", "Habit tracker"] },
  { category: "Creators", items: ["Content planner", "Brainstorm", "Idea journal", "Storyboard"] },
  { category: "Learning", items: ["Study notes", "Cornell notes", "Research", "Reading notes"] },
  { category: "Developers", items: ["Project plan", "Technical notes", "Architecture", "Task board"] },
];

const descriptions: Record<string, string> = {
  Blank: "A clean page with no guidelines.", Lined: "Ruled lines for writing.", Grid: "Squares for sketches and math.", Dotted: "A dot grid for flexible notes.",
  "Daily planner": "Plan priorities and daily highlights.", "Weekly planner": "See your week at a glance.", "Monthly planner": "Calendar grid with monthly goals.",
  "Project plan": "Milestones and a task breakdown.", "Habit tracker": "Track routines and build consistency.", "Content planner": "Ideas, platforms and publishing status.",
  Brainstorm: "Map out one central idea.", "Idea journal": "Capture sparks as visual cards.", Storyboard: "Plan a story one frame at a time.",
  "Study notes": "Headings, key points and a recap.", "Cornell notes": "Cues, notes and a bottom summary.", Research: "Questions, sources, findings and citations.",
  "Reading notes": "Capture quotes, themes and takeaways.", "Technical notes": "Context, code and decisions.", Architecture: "Map components and their connections.", "Task board": "Organize work by status.",
};

export function CreateNotebookDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [cover, setCover] = useState("aurora");
  const [customCoverKey, setCustomCoverKey] = useState<string | null>(null);
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);
  const [template, setTemplate] = useState("Blank");
  const [category, setCategory] = useState("All");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);

  async function uploadCover(file: File) {
    setError("");
    setUploading(true);
    try {
      const urlResponse = await fetch("/api/notebooks/upload-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: file.type, name: file.name, size: file.size }),
      });
      const upload = await urlResponse.json();
      if (!urlResponse.ok) throw new Error(upload.message);

      const uploadResponse = await fetch(upload.url, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) throw new Error("The cover upload failed.");
      setCustomCoverKey(upload.key);
      setCustomCoverUrl(URL.createObjectURL(file));
      setCover("custom");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "The cover upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Enter a notebook name.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/notebooks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          template,
          coverKey: customCoverKey,
          coverUrl: cover === "custom" ? null : `preset:${cover}`,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      onOpenChange(false);
      setName("");
      setCover("aurora");
      setCustomCoverKey(null);
      setCustomCoverUrl(null);
      setTemplate("Blank");
      setCategory("All");
      router.push(notebookHref(result.notebook));
      router.refresh();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the notebook.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton className="create-notebook-dialog max-h-[94vh] w-[calc(100%-1rem)] max-w-[1260px] overflow-hidden rounded-[22px] border-2 border-zinc-950 p-0 shadow-[7px_8px_0_#17171d] sm:max-w-[1260px]">
        <form onSubmit={create} className="flex max-h-[92vh] flex-col">
          <DialogHeader className="border-b-2 border-zinc-950 px-5 py-4 sm:px-7">
            <DialogTitle className="text-2xl font-bold tracking-tight">Create a new notebook</DialogTitle>
            <DialogDescription className="text-sm">Name it, dress it up, and pick the page style you’ll write on.</DialogDescription>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 gap-0 overflow-y-auto md:grid-cols-[330px_minmax(0,1fr)] md:overflow-hidden">
            <aside className="border-b-2 border-zinc-950 p-5 md:border-b-0 md:border-r-2 md:p-6">
              <label htmlFor="notebook-name" className="text-sm font-semibold">Notebook name</label>
              <Input id="notebook-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Untitled notebook" maxLength={80} className="mt-2 h-11 rounded-xl bg-white" />
              <p className="mt-1 text-xs text-zinc-500">{name.length} / 80 · New pages start from {template}</p>

              <div className="notebook-live-preview mt-5" style={{ background: customCoverUrl ? undefined : covers.find((item) => item.id === cover)?.background }}>
                {customCoverUrl && <img src={customCoverUrl} alt="Selected notebook cover" />}
                <span className="notebook-live-preview-mark">✦</span><strong>{name.trim() || "Untitled notebook"}</strong>
              </div>
              <div className="mt-5"><p className="text-sm font-semibold">Cover</p><p className="mt-1 text-xs text-zinc-500">Choose a design or upload your own</p></div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => event.target.files?.[0] && uploadCover(event.target.files[0])} />
              <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3">
                <button type="button" onClick={() => fileRef.current?.click()} className="cover-choice cover-upload"><ImagePlus className="size-5" /><span>{uploading ? "Uploading" : "Upload"}</span></button>
                {covers.map((item) => (
                  <button key={item.id} type="button" onClick={() => { setCover(item.id); setCustomCoverKey(null); setCustomCoverUrl(null); }} aria-label={`${item.label} cover`} style={{ background: item.background }} className={`cover-choice ${cover === item.id ? "cover-choice-active" : ""}`}>
                    {cover === item.id && <span className="cover-check"><Check className="size-3" /></span>}<span>{item.label}</span>
                  </button>
                ))}
              </div>
            </aside>

            <section className="min-h-0 p-5 md:flex md:flex-col md:overflow-hidden md:p-6">
              <div>
                <p className="text-sm font-semibold">Page template</p>
                <p className="mt-1 text-sm text-zinc-500">New pages in this notebook start from this</p>
              </div>
              <div className="template-categories mt-4">{["All", ...templates.map((group) => group.category)].map((item) => <button key={item} type="button" onClick={() => setCategory(item)} className={category === item ? "template-category-active" : ""}>{item}</button>)}</div>
              <div className="mt-4 max-h-[520px] space-y-6 overflow-y-auto pr-2 md:min-h-0 md:flex-1">
                {templates.filter((group) => category === "All" || category === group.category).map((group) => (
                  <div key={group.category}>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">{group.category}</p>
                    <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                      {group.items.map((item) => (
                        <button key={`${group.category}-${item}`} type="button" onClick={() => setTemplate(item)} className={`template-option ${template === item ? "template-option-active" : ""}`}>
                          <TemplatePreview template={item} />
                          <span className="mt-2 flex items-center justify-between text-sm font-semibold">
                            <span>{item}<small className="mt-1 block font-normal leading-snug text-zinc-500">{descriptions[item]}</small></span>
                            {template === item && <Check className="size-4 text-emerald-700" />}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {error && <p role="alert" className="border-t border-red-100 bg-red-50 px-5 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-zinc-950 bg-white px-5 py-4 sm:px-7">
            <p className="mr-auto text-xs text-zinc-500 sm:text-sm">{name.trim() || "Untitled notebook"} <span className="px-1">·</span> {cover === "custom" ? "Custom" : covers.find((item) => item.id === cover)?.label} cover <span className="px-1">·</span> {template}</p>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-10 rounded-xl">Cancel</Button>
            <Button type="submit" disabled={creating || uploading} className="h-10 rounded-xl bg-[#a7f33e] font-bold text-zinc-950 hover:bg-[#96e92b]">
              {creating ? "Creating…" : <><Plus className="size-4" />Create Notebook</>}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TemplatePreview({ template }: { template: string }) {
  const lower = template.toLowerCase();
  if (lower.includes("grid")) {
    return <div className="h-20 rounded-md border border-zinc-200" style={{ backgroundImage: "linear-gradient(to right,#d4d4d8 1px,transparent 1px),linear-gradient(to bottom,#d4d4d8 1px,transparent 1px)", backgroundSize: "12px 12px" }} />;
  }
  if (lower.includes("dotted")) {
    return <div className="h-20 rounded-md border border-zinc-200" style={{ backgroundImage: "radial-gradient(#d4d4d8 1px,transparent 1px)", backgroundSize: "8px 8px" }} />;
  }
  if (lower.includes("cornell")) {
    return <div className="grid h-20 grid-cols-[35%_65%] rounded-md border border-zinc-200"><div className="border-r border-zinc-300" /><div /></div>;
  }
  if (lower.includes("monthly")) {
    return <div className="grid h-20 grid-cols-4 gap-px rounded-md border border-zinc-200 bg-zinc-200">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="bg-white" />)}</div>;
  }
  if (lower.includes("weekly") || lower.includes("daily") || lower.includes("planner")) {
    return <div className="space-y-1.5 rounded-md border border-zinc-200 p-2"><div className="h-2 w-2/5 rounded bg-zinc-200" /><div className="h-2 w-full rounded bg-zinc-100" /><div className="h-2 w-4/5 rounded bg-zinc-100" /></div>;
  }
  return (
    <div className="h-20 rounded-md border border-zinc-200 p-2">
      {lower.includes("lined") ? <div className="space-y-2.5"><div className="h-px bg-zinc-300" /><div className="h-px bg-zinc-300" /><div className="h-px bg-zinc-300" /></div> : <div className="h-2 w-2/3 rounded bg-zinc-200" />}
    </div>
  );
}
