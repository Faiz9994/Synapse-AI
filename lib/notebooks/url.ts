export function notebookSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .toLowerCase()
    .trim()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "notebook";
}

export function notebookHref(notebook: { id: number; name: string }): string {
  return `/notebooks/${encodeURIComponent(notebookSlug(notebook.name))}`;
}
