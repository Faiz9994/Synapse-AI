import { z } from "zod";

export const notebookElementSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["text", "sticky", "shape", "image", "file", "stroke", "table", "link", "code", "equation", "list", "ordered", "checklist"]),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  data: z.record(z.string(), z.unknown()).default({}),
});

export const addElementToolSchema = z.object({
  type: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  data: z.record(z.string(), z.unknown()).default({}),
});

export const updateElementToolSchema = z.object({
  id: z.string(),
  patch: z.record(z.string(), z.unknown()),
});

export const createPageToolSchema = z.object({
  template: z.string().optional(),
});

export type NotebookElement = z.infer<typeof notebookElementSchema>;
