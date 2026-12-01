import { reasoningEffortSchema } from "../adapters/codex/reasoning.js";
import { z } from "zod";
import { filePathSchema, idSchema, textSchema } from "../domain/schemas.js";
export const workerSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  task: textSchema,
  reasoningEffort: reasoningEffortSchema.default("low"),
  expectedFiles: z.array(filePathSchema.refine(path => !/[?*\[\]{}]/.test(path), "Declare concrete paths, not globs")).max(100),
  dependencies: z.array(z.string()).max(8),
}).strict();
export const planSchema = z.object({ rationale: textSchema, workers: z.array(workerSchema).min(1).max(8) }).strict();
export const plannerSchema = planSchema.extend({ workers: z.array(workerSchema.extend({ reasoningEffort: reasoningEffortSchema })).min(1).max(8) });
export type DynamicPlan = z.infer<typeof planSchema>;
export const runOptionsSchema = z.object({ projectId: idSchema, repositoryPath: z.string().min(1), task: textSchema, maxAgents: z.coerce.number().int().min(1).max(8).default(3), planOnly: z.boolean().default(false), verboseWorkers: z.boolean().default(false), planFile: z.string().min(1).optional(), exactAgents: z.coerce.number().int().min(1).max(8).optional(), reasoningEffort: reasoningEffortSchema.optional() });
export function validatePlan(input: unknown, maxAgents: number): DynamicPlan {
  const plan = planSchema.parse(input);
  if (plan.workers.length > maxAgents) throw new Error("Planner exceeded max-agents");
  const seen = new Set<string>();
  for (const worker of plan.workers) {
    if (seen.has(worker.id)) throw new Error("Duplicate worker ID");
    if (worker.dependencies.some(id => !seen.has(id))) throw new Error("Dependencies must reference earlier workers; cycles and unknown IDs are invalid");
    seen.add(worker.id);
  }
  return plan;
}
export function filesOverlap(a: string[], b: string[]): boolean {
  // Unknown scope is serialized. Case folding is conservative on shared Windows checkouts.
  if (!a.length || !b.length) return true;
  return a.some(x => b.some(y => { const l = x.toLowerCase(), r = y.toLowerCase(); return l === r || l.startsWith(r + "/") || r.startsWith(l + "/"); }));
}
export type WorkerStatus = "pending" | "running" | "completed" | "failed" | "skipped";
export async function schedulePlan(plan: unknown, maximum: number, execute: (worker: DynamicPlan["workers"][number]) => Promise<void>, changed: (state: Record<string, WorkerStatus>) => void = () => {}, signal?: AbortSignal) {
  // Validate before any execution, including callers other than the CLI.
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 8) throw new Error("Invalid concurrency limit");
  const validated = validatePlan(plan, maximum);
  const state: Record<string, WorkerStatus> = Object.fromEntries(validated.workers.map(w => [w.id, "pending"]));
  const running = new Map<string, Promise<void>>();
  changed({ ...state });
  while (Object.values(state).some(s => s === "pending" || s === "running")) {
    if (signal?.aborted) { await Promise.all(running.values()); signal.throwIfAborted(); }
    for (const worker of validated.workers) {
      if (state[worker.id] !== "pending") continue;
      if (worker.dependencies.some(id => ["failed", "skipped"].includes(state[id]))) { state[worker.id] = "skipped"; changed({ ...state }); continue; }
      if (running.size >= maximum || !worker.dependencies.every(id => state[id] === "completed")) continue;
      if ([...running.keys()].some(id => filesOverlap(worker.expectedFiles, validated.workers.find(w => w.id === id)!.expectedFiles))) continue;
      state[worker.id] = "running"; changed({ ...state });
      const promise = Promise.resolve().then(() => execute(worker)).then(() => { state[worker.id] = "completed"; }, () => { state[worker.id] = "failed"; }).finally(() => { running.delete(worker.id); changed({ ...state }); });
      running.set(worker.id, promise);
    }
    if (running.size) await Promise.race(running.values());
  }
  return state;
}
