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

const covers = [
  { id: "sage", label: "Sage", background: "linear-gradient(135deg,#dce8d2,#91a87a)" },
  { id: "sunset", label: "Sunset", background: "linear-gradient(135deg,#fed7aa,#fb7185)" },
  { id: "sky", label: "Sky", background: "linear-gradient(135deg,#bae6fd,#818cf8)" },
  { id: "sand", label: "Sand", background: "linear-gradient(135deg,#fde68a,#f59e0b)" },
  { id: "lavender", label: "Lavender", background: "linear-gradient(135deg,#ddd6fe,#a78bfa)" },
  { id: "clay", label: "Clay", background: "linear-gradient(135deg,#fecaca,#b45309)" },
];

const templates = [
  { category: "Basic", items: ["Blank", "Lined", "Grid", "Dotted"] },
  { category: "Planners", items: ["Daily planner", "Weekly planner", "Monthly planner"] },
  { category: "Creators", items: ["Content planning", "Brainstorming", "Idea journal"] },
  { category: "Learning", items: ["Study notes", "Cornell notes", "Research"] },
  { category: "Developers", items: ["Project planning", "Technical notes"] },
];

export function CreateNotebookDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [cover, setCover] = useState("sage");
  const [customCoverKey, setCustomCoverKey] = useState<string | null>(null);
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);
  const [template, setTemplate] = useState("Blank");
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
        body: JSON.stringify({ type: file.type }),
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
      setCover("sage");
      setCustomCoverKey(null);
      setCustomCoverUrl(null);
      setTemplate("Blank");
      router.push(`/notebooks/${result.notebook.id}`);
      router.refresh();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the notebook.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton className="max-h-[92vh] w-[calc(100%-1rem)] max-w-[980px] overflow-hidden rounded-2xl p-0 sm:max-w-[980px]">
        <form onSubmit={create} className="flex max-h-[92vh] flex-col">
          <DialogHeader className="border-b border-zinc-200 px-5 py-5 sm:px-7">
            <DialogTitle className="text-xl">Create a new notebook</DialogTitle>
            <DialogDescription>Choose a name, cover, and a starting page template.</DialogDescription>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 gap-0 overflow-y-auto md:grid-cols-[220px_minmax(0,1fr)] md:overflow-hidden">
            <aside className="border-b border-zinc-200 p-5 md:border-b-0 md:border-r md:p-6">
              <label htmlFor="notebook-name" className="text-sm font-semibold">Notebook name</label>
              <Input id="notebook-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Untitled notebook" maxLength={80} className="mt-2 h-11 rounded-xl bg-white" />

              <div className="mt-6 flex items-center justify-between">
                <p className="text-sm font-semibold">Notebook cover</p>
                <button type="button" onClick={() => fileRef.current?.click()} className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">Upload</button>
              </div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => event.target.files?.[0] && uploadCover(event.target.files[0])} />

              <div className="mt-3 grid max-h-[250px] grid-cols-3 gap-2 overflow-y-auto pr-1 md:max-h-[430px] md:grid-cols-2">
                {covers.map((item) => (
                  <button key={item.id} type="button" onClick={() => { setCover(item.id); setCustomCoverKey(null); setCustomCoverUrl(null); }} aria-label={`${item.label} cover`} style={{ background: item.background }} className={`relative aspect-[4/3] overflow-hidden rounded-lg border-2 ${cover === item.id ? "border-zinc-950" : "border-transparent"}`}>
                    {cover === item.id && <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-zinc-950 text-white"><Check className="size-3" /></span>}
                  </button>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()} className={`relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg border-2 ${cover === "custom" ? "border-zinc-950" : "border-dashed border-zinc-300"} bg-zinc-50`}>
                  {customCoverUrl ? <img src={customCoverUrl} alt="Custom cover" className="size-full object-cover" /> : uploading ? <span className="text-xs text-zinc-500">Uploading…</span> : <ImagePlus className="size-5 text-zinc-400" />}
                </button>
              </div>
            </aside>

            <section className="min-h-0 p-5 md:flex md:flex-col md:overflow-hidden md:p-6">
              <div>
                <p className="text-sm font-semibold">Page template</p>
                <p className="mt-1 text-xs text-zinc-500">Choose the default layout for new pages.</p>
              </div>
              <div className="mt-4 max-h-[520px] space-y-6 overflow-y-auto pr-2 md:min-h-0 md:flex-1">
                {templates.map((group) => (
                  <div key={group.category}>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">{group.category}</p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {group.items.map((item) => (
                        <button key={item} type="button" onClick={() => setTemplate(item)} className={`rounded-xl border p-2 text-left transition ${template === item ? "border-zinc-950 ring-1 ring-zinc-950" : "border-zinc-200 hover:border-zinc-400"}`}>
                          <TemplatePreview template={item} />
                          <span className="mt-2 flex items-center justify-between text-xs font-medium">
                            {item}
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
          <div className="flex items-center justify-end gap-2 border-t border-zinc-200 bg-white px-5 py-4 sm:px-7">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-10 rounded-xl">Cancel</Button>
            <Button type="submit" disabled={creating || uploading} className="h-10 rounded-xl bg-zinc-950 text-white hover:bg-zinc-800">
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
