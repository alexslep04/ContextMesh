import { readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { z } from "zod";
import { reasoningEffortSchema } from "../adapters/codex/reasoning.js";
import { textSchema } from "../domain/schemas.js";
const settingsSchema = z.object({
  output: z.string().min(1).optional(),
  workers: z.number().int().min(1).max(8).optional(),
  maxAgents: z.number().int().min(1).max(8).default(3),
  reasoning: z.preprocess(value => value === "light" ? "low" : value, reasoningEffortSchema.optional()),
  verify: z.array(z.string().min(1)).min(1).max(20).optional(),
  preview: z.string().regex(/^[a-zA-Z0-9_-]+\.[cm]?js$/, "Preview must be a root-level JavaScript file").optional(),
}).strict();
export function readBrief(path: string) {
  const file = resolve(path);
  if (![".md", ".txt"].includes(extname(file).toLowerCase())) throw new Error("Requirements file must be .md or .txt");
  if (statSync(file).size > 100000) throw new Error("Requirements file is too large");
  const content = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const blocks = [...content.matchAll(/^```contextmesh\s*\r?\n([\s\S]*?)^```\s*$/gm)];
  if (blocks.length > 1) throw new Error("Only one contextmesh settings block is allowed");
  const settings = settingsSchema.parse(blocks.length ? JSON.parse(blocks[0][1]) : {});
  if (settings.workers && settings.workers > settings.maxAgents) throw new Error("workers exceeds maxAgents");
  const task = textSchema.parse(blocks.length ? content.replace(blocks[0][0], "").trim() : content.trim());
  const name = basename(file, extname(file)).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || "project";
  const repositoryPath = settings.output ? resolve(dirname(file), settings.output) : resolve(".contextmesh", "projects", name);
  return { file, task, name, settings, repositoryPath };
}
