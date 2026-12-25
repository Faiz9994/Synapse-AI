"use client";

import { useCallback, useMemo } from "react";

export type NotebookElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  data: Record<string, unknown>;
};

export type NotebookPage = { id: number | string; template: string; elements: NotebookElement[] };

export function useNotebookDoc(pages: NotebookPage[], activePage: number) {
  const refreshContext = useCallback(() => pages.map((page) => ({
    page: page.id,
    template: page.template,
    elements: page.elements,
  })), [pages]);

  const currentPage = pages[activePage] ?? pages[0];
  const summary = useMemo(() => summarizeElements(currentPage?.elements ?? []), [currentPage]);
  return { pages, activePage, currentPage, summary, refreshContext };
}

export function summarizeElements(elements: NotebookElement[]) {
  if (!elements.length) return "The page is empty.";
  return elements.slice(0, 30).map((element) => {
    const data = element.data ?? {};
    if (element.type === "stroke") return "Freehand drawing";
    if (element.type === "text") return `Text: ${String(data.text ?? "").slice(0, 180)}`;
    if (element.type === "sticky") return `Sticky note: ${String(data.text ?? "").slice(0, 180)}`;
    if (element.type === "code") return `Code: ${String(data.code ?? "").slice(0, 220)}`;
    if (element.type === "table") return "Table";
    if (element.type === "equation") return `Equation: ${String(data.equation ?? "")}`;
    if (element.type === "link") return `Link: ${String(data.url ?? "")}`;
    if (element.type === "image") return `Image: ${String(data.name ?? "uploaded image")}`;
    if (element.type === "file") return `File: ${String(data.name ?? "uploaded file")}`;
    return `${element.type}: ${Object.values(data).slice(0, 2).join(" ").slice(0, 180)}`;
  }).join("\n");
}
