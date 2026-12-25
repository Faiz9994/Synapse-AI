"use client";

import { useState } from "react";
import { Download, FileArchive, FileImage, FileText, Loader2 } from "lucide-react";
import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ExportFormat = "all-pdf" | "all-zip" | "current-png" | "current-pdf";

function sanitizeFileName(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9-_ ]+/g, "").replace(/\s+/g, "-").slice(0, 60) || "notebook";
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportNotebookDialog({
  open,
  onOpenChange,
  notebookName,
  pageCount,
  activePage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notebookName: string;
  pageCount: number;
  activePage: number;
}) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function capturePageNode(node: HTMLElement): Promise<string> {
    await document.fonts.ready;
    const clone = node.cloneNode(true) as HTMLElement;
    Object.assign(clone.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: "510px",
      height: "720px",
      margin: "0",
      zoom: "1",
      transform: "none",
      transformOrigin: "top left",
      boxShadow: "none",
    });
    document.body.appendChild(clone);

    try {
      return await toPng(clone, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        width: 510,
        height: 720,
        style: {
          width: "510px",
          height: "720px",
          zoom: "1",
          transform: "none",
          boxShadow: "none",
        },
      });
    } finally {
      clone.remove();
    }
  }

  async function runExport(format: ExportFormat) {
    setError(null);
    setExporting(true);
    setProgress(5);
    setStatusText("Preparing export…");

    const baseName = sanitizeFileName(notebookName);

    try {
      const pageNodes = Array.from(
        document.querySelectorAll<HTMLElement>("section[data-notebook-page-index]"),
      ).sort((a, b) => Number(a.dataset.notebookPageIndex) - Number(b.dataset.notebookPageIndex));

      if (!pageNodes.length) {
        throw new Error("Could not locate notebook pages to export.");
      }

      if (format === "current-png") {
        const target = pageNodes[activePage] ?? pageNodes[0];
        setStatusText(`Rendering page ${activePage + 1}…`);
        setProgress(45);
        const dataUrl = await capturePageNode(target);
        setProgress(90);
        setStatusText("Downloading PNG…");
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        triggerDownload(blob, `${baseName}-page-${activePage + 1}.png`);
        setProgress(100);
        onOpenChange(false);
        return;
      }

      if (format === "current-pdf") {
        const target = pageNodes[activePage] ?? pageNodes[0];
        setStatusText(`Rendering page ${activePage + 1}…`);
        setProgress(40);
        const dataUrl = await capturePageNode(target);
        setStatusText("Building PDF…");
        setProgress(80);
        const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: [510, 720] });
        pdf.addImage(dataUrl, "PNG", 0, 0, 510, 720, undefined, "FAST");
        pdf.save(`${baseName}-page-${activePage + 1}.pdf`);
        setProgress(100);
        onOpenChange(false);
        return;
      }

      if (format === "all-pdf") {
        const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: [510, 720] });
        for (let i = 0; i < pageNodes.length; i++) {
          setStatusText(`Rendering page ${i + 1} of ${pageNodes.length}…`);
          setProgress(Math.round(((i + 0.2) / pageNodes.length) * 85));
          const dataUrl = await capturePageNode(pageNodes[i]);
          if (i > 0) pdf.addPage([510, 720], "portrait");
          pdf.addImage(dataUrl, "PNG", 0, 0, 510, 720, undefined, "FAST");
          setProgress(Math.round(((i + 1) / pageNodes.length) * 85));
        }
        setStatusText("Finalizing PDF…");
        setProgress(95);
        pdf.save(`${baseName}.pdf`);
        setProgress(100);
        onOpenChange(false);
        return;
      }

      if (format === "all-zip") {
        const zip = new JSZip();
        for (let i = 0; i < pageNodes.length; i++) {
          setStatusText(`Rendering page ${i + 1} of ${pageNodes.length}…`);
          setProgress(Math.round(((i + 0.2) / pageNodes.length) * 80));
          const dataUrl = await capturePageNode(pageNodes[i]);
          const base64 = dataUrl.split(",")[1] ?? "";
          const pageNum = String(i + 1).padStart(2, "0");
          zip.file(`${baseName}-page-${pageNum}.png`, base64, { base64: true });
          setProgress(Math.round(((i + 1) / pageNodes.length) * 80));
        }
        setStatusText("Creating ZIP archive…");
        setProgress(90);
        const zipBlob = await zip.generateAsync({ type: "blob" });
        triggerDownload(zipBlob, `${baseName}-pages.zip`);
        setProgress(100);
        onOpenChange(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  const options: {
    id: ExportFormat;
    title: string;
    description: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "all-pdf",
      title: "Entire notebook as PDF",
      description: `All ${pageCount} page${pageCount === 1 ? "" : "s"} in one document`,
      icon: <FileText className="size-4 text-red-600" />,
    },
    {
      id: "all-zip",
      title: "All pages as images (ZIP)",
      description: `${pageCount} PNG image${pageCount === 1 ? "" : "s"} bundled in a .zip file`,
      icon: <FileArchive className="size-4 text-amber-600" />,
    },
    {
      id: "current-pdf",
      title: `Current page as PDF (Page ${activePage + 1})`,
      description: "Single-page PDF document",
      icon: <FileText className="size-4 text-blue-600" />,
    },
    {
      id: "current-png",
      title: `Current page as Image (Page ${activePage + 1})`,
      description: "High-resolution PNG image",
      icon: <FileImage className="size-4 text-emerald-600" />,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !exporting && onOpenChange(next)}>
      <DialogContent showCloseButton={!exporting} className="rounded-2xl p-0 sm:max-w-md">
        <DialogHeader className="border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Download className="size-4 text-zinc-500" />
            Export “{notebookName}”
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Choose a format to download your notebook pages.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5">
          {exporting ? (
            <div className="space-y-3 py-4 text-center">
              <Loader2 className="mx-auto size-7 animate-spin text-zinc-800 dark:text-zinc-200" />
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{statusText}</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-zinc-950 transition-all duration-200 dark:bg-zinc-100"
                  style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
                />
              </div>
              <p className="text-xs tabular-nums text-zinc-500">{progress}% complete</p>
            </div>
          ) : (
            <div className="space-y-2">
              {options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => void runExport(option.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-left transition hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                    {option.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{option.title}</p>
                    <p className="text-[11px] text-zinc-500">{option.description}</p>
                  </div>
                  <Download className="size-3.5 shrink-0 text-zinc-400" />
                </button>
              ))}
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
