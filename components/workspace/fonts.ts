export type NoteFontId = "handwriting" | "casual" | "cursive" | "clean" | "book" | "mono";

export type NoteFont = {
  id: NoteFontId;
  label: string;
  css: string;
};

export const DEFAULT_NOTE_FONT_ID: NoteFontId = "handwriting";

export const NOTE_FONTS: NoteFont[] = [
  { id: "handwriting", label: "Handwriting", css: "var(--font-patrick), \"Segoe Print\", \"Comic Sans MS\", cursive" },
  { id: "casual", label: "Casual hand", css: "var(--font-kalam), \"Segoe Print\", cursive" },
  { id: "cursive", label: "Cursive hand", css: "var(--font-caveat), \"Segoe Script\", cursive" },
  { id: "clean", label: "Clean print", css: "var(--font-inter), ui-sans-serif, system-ui, sans-serif" },
  { id: "book", label: "Book serif", css: "var(--font-lora), Georgia, serif" },
  { id: "mono", label: "Mono", css: "var(--font-jetbrains), ui-monospace, monospace" },
];

const fontAliases: Record<string, NoteFontId> = {
  handwritten: "handwriting",
  hand: "handwriting",
  patrick: "handwriting",
  kalam: "casual",
  caveat: "cursive",
  sans: "clean",
  inter: "clean",
  serif: "book",
  lora: "book",
  monospace: "mono",
  jetbrains: "mono",
};

const fontableTypes = new Set(["text", "list", "ordered", "checklist", "sticky", "table"]);

export function isFontableType(type: string) {
  return fontableTypes.has(type);
}

export function normalizeNoteFont(value: unknown): NoteFontId {
  const raw = String(value ?? "").trim().toLowerCase();
  if (NOTE_FONTS.some((font) => font.id === raw)) return raw as NoteFontId;
  if (fontAliases[raw]) return fontAliases[raw];
  return DEFAULT_NOTE_FONT_ID;
}

export function noteFontFamily(value: unknown): string {
  const id = normalizeNoteFont(value);
  return NOTE_FONTS.find((font) => font.id === id)?.css ?? NOTE_FONTS[0].css;
}
