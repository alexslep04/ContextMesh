import { it, expect } from "vitest";
import { validatePlan, schedulePlan } from "../../src/orchestration/plan.js";
const worker = (id: string, expectedFiles = [id + ".ts"], dependencies: string[] = []) => ({ id, task: "Implement " + id, expectedFiles, dependencies });
it("chooses bounded valid plans and rejects invalid scopes, IDs, limits and dependency graphs", () => {
  expect(validatePlan({ rationale: "Small task", workers: [worker("one")] }, 3).workers[0].reasoningEffort).toBe("low");
  expect(validatePlan({ rationale: "Hard task", workers: [{ ...worker("one"), reasoningEffort: "high" }] }, 3).workers[0].reasoningEffort).toBe("high");
  expect(() => validatePlan({ rationale: "Invalid", workers: [{ ...worker("one"), reasoningEffort: "extreme" }] }, 3)).toThrow();
  for (const workers of [[worker("one"), worker("two")], [worker("one"), worker("one")], [worker("one", [], ["two"])], [worker("one", ["../secret"])], [worker("one", ["src/*.ts"])], []]) expect(() => validatePlan({ rationale: "Plan", workers }, 1)).toThrow();
});
it("runs independent work concurrently, serializes overlapping scopes and waits for dependencies", async () => {
  const running = new Set<string>(), observed: string[][] = [], finished: string[] = [];
  const plan = { rationale: "Separate concerns", workers: [worker("one", ["src"]), worker("two", ["tests/a.ts"]), worker("three", ["SRC/a.ts"]), worker("four", ["docs/a.md"], ["one", "two"])] };
  const state = await schedulePlan(plan, 4, async w => {
    if (w.id === "four") expect(finished).toEqual(expect.arrayContaining(["one", "two"]));
    running.add(w.id); observed.push([...running]);
    expect(running.has("one") && running.has("three")).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 10)); running.delete(w.id); finished.push(w.id);
  });
  expect(observed.some(s => s.length === 2)).toBe(true); expect(Object.values(state)).toEqual(["completed", "completed", "completed", "completed"]);
});
it("skips dependents after failure, runs unrelated work, and rejects interruption before dispatch", async () => {
  const ran: string[] = [];
  const plan = { rationale: "Test", workers: [worker("one"), worker("two", [], ["one"]), worker("three")] };
  const state = await schedulePlan(plan, 3, async w => { ran.push(w.id); if (w.id === "one") throw new Error("Failed"); });
  expect(state).toEqual({ one: "failed", two: "skipped", three: "completed" }); expect(ran).not.toContain("two");
  const controller = new AbortController(); controller.abort(new Error("Interrupted"));
  await expect(schedulePlan(plan, 3, async () => { throw new Error("Must not launch"); }, undefined, controller.signal)).rejects.toThrow("Interrupted");
});

it("bounds planner runtime and rejects failed CLI processes", async () => {
  const { runPlannerProcess } = await import("../../src/orchestration/planner-process.js");
  await expect(runPlannerProcess(process.execPath, ["-e", "process.stdin.resume(); process.stdin.on('end',()=>process.exit(0))"], process.cwd(), 5000)).resolves.toBeUndefined();
  await expect(runPlannerProcess(process.execPath, ["-e", "process.exit(3)"], process.cwd(), 5000)).rejects.toThrow("code 3");
  await expect(runPlannerProcess(process.execPath, ["-e", "setInterval(()=>{},1000)"], process.cwd(), 100)).rejects.toThrow("timed out");
});
