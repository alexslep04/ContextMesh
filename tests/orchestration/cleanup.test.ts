import { it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { cleanOrchestration } from "../../src/orchestration/cleanup.js";
import { LocalApiClient } from "../../src/transport/http/client.js";
import { createRuntime } from "../../src/runtime.js";
import { mcpNodeArguments } from "../../src/adapters/codex/connection.js";
import { temporaryDirectory } from "../helpers.js";

const offline = new LocalApiClient("http://127.0.0.1:1", 100);
const quiet = { log: () => {} };
function write(root: string, path: string, value = "retained") {
  const file = join(root, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, value);
}
function repository() {
  const temp = temporaryDirectory(); write(temp.path, "package.json", '{"name":"contextmesh"}');
  write(temp.path, ".git/HEAD"); write(temp.path, "src/app.ts"); write(temp.path, "examples/arcade.md");
  return temp;
}
function artifacts(root: string) {
  write(root, ".contextmesh/projects/arcade/.git/HEAD");
  write(root, ".contextmesh/projects/arcade/index.html");
  write(root, ".contextmesh/orchestration/run-old/plan.json");
  write(root, ".contextmesh/orchestration/services/brief-old/state.db");
}

it("previews then removes generated projects, plans and demo memory while preserving the checkout; repeated cleanup is harmless", async () => {
  const temp = repository(); artifacts(temp.path);
  write(temp.path, ".contextmesh/contextmesh.db"); write(temp.path, ".contextmesh/demos/snake/index.html");
  try {
    const targets = await cleanOrchestration(temp.path, { ...quiet, dryRun: true }, offline);
    expect(targets).toEqual([join(temp.path, ".contextmesh/projects"), join(temp.path, ".contextmesh/orchestration")]);
    expect(existsSync(join(temp.path, ".contextmesh/projects/arcade/index.html"))).toBe(true);
    expect(existsSync(join(temp.path, ".contextmesh/orchestration/services/brief-old/state.db"))).toBe(true);
    await cleanOrchestration(temp.path, quiet, offline);
    for (const target of targets) expect(existsSync(target)).toBe(false);
    for (const path of [".git/HEAD", "src/app.ts", "examples/arcade.md", ".contextmesh/contextmesh.db", ".contextmesh/demos/snake/index.html"]) {
      expect(readFileSync(join(temp.path, path), "utf8")).toBe("retained");
    }
    expect(await cleanOrchestration(temp.path, quiet, offline)).toEqual([]);
  } finally { temp.remove(); }
});

it.each([".contextmesh", ".contextmesh/orchestration", ".contextmesh/projects/arcade/external"])("refuses linked cleanup paths before removing anything: %s", async path => {
  const temp = repository(), external = temporaryDirectory(), link = join(temp.path, path);
  write(external.path, "keep.txt");
  if (path !== ".contextmesh") write(temp.path, ".contextmesh/projects/keep/index.html");
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(external.path, link, process.platform === "win32" ? "junction" : "dir");
  try {
    await expect(cleanOrchestration(temp.path, quiet, offline)).rejects.toThrow(/linked|symbolic link|junction/);
    expect(readFileSync(join(external.path, "keep.txt"), "utf8")).toBe("retained");
    if (path !== ".contextmesh") expect(existsSync(join(temp.path, ".contextmesh/projects/keep/index.html"))).toBe(true);
  } finally { unlinkSync(link); temp.remove(); external.remove(); }
});

it.each(["database", "worker", "shared-service", "invalid-marker", "worktree", "wrong-root", "unexpected-target"])("refuses unsafe cleanup before deleting either tree: %s", async kind => {
  const temp = repository();
  if (kind === "unexpected-target") write(temp.path, ".contextmesh/projects", "unexpected file");
  else artifacts(temp.path);
  if (kind === "database") write(temp.path, ".contextmesh/orchestration/services/brief-old/state.db.lock", String(process.pid));
  if (kind === "shared-service") write(temp.path, ".contextmesh/contextmesh.db.lock", String(process.pid));
  if (kind === "worker" || kind === "invalid-marker") {
    write(temp.path, ".contextmesh/orchestration/run-old/connections/a/managed-session.json", "{}");
    write(temp.path, ".contextmesh/orchestration/run-old/connections/a/launched.json", JSON.stringify({ pid: kind === "worker" ? process.pid : -1 }));
  }
  if (kind === "worktree") write(temp.path, ".contextmesh/projects/worktree/.git", "gitdir: elsewhere");
  if (kind === "wrong-root") write(temp.path, "package.json", '{"name":"other-project"}');
  try {
    await expect(cleanOrchestration(temp.path, quiet, offline)).rejects.toThrow();
    expect(existsSync(join(temp.path, ".contextmesh/projects"))).toBe(true);
  } finally { temp.remove(); }
});

it("allows stale ownership records after their process exits", async () => {
  const temp = repository(); artifacts(temp.path);
  const child = spawnSync(process.execPath, ["-e", ""], { windowsHide: true });
  expect(child.status).toBe(0);
  write(temp.path, ".contextmesh/orchestration/services/brief-old/state.db.lock", String(child.pid));
  write(temp.path, ".contextmesh/orchestration/run-old/connections/a/managed-session.json", "{}");
  write(temp.path, ".contextmesh/orchestration/run-old/connections/a/launched.json", JSON.stringify({ pid: child.pid }));
  try {
    await cleanOrchestration(temp.path, quiet, offline);
    expect(existsSync(join(temp.path, ".contextmesh/projects"))).toBe(false);
  } finally { temp.remove(); }
});

it("refuses a reachable configured service whose shared memory may be outside the cleanup targets", async () => {
  const temp = repository(); artifacts(temp.path);
  const runtime = createRuntime({ host: "127.0.0.1", port: 0, databasePath: join(temp.path, "external.db"), logLevel: "silent", timeoutMs: 5000 });
  const client = new LocalApiClient(await runtime.app.listen({ host: "127.0.0.1", port: 0 }));
  try {
    await expect(cleanOrchestration(temp.path, quiet, client)).rejects.toThrow("Stop the configured ContextMesh service");
    expect(existsSync(join(temp.path, ".contextmesh/projects/arcade/index.html"))).toBe(true);
  } finally { await runtime.app.close(); temp.remove(); }
});

it("exposes CLI help and rejects extra arguments without deleting checkout artifacts", async () => {
  const entry = mcpNodeArguments("orchestration/clean"), execute = promisify(execFile);
  const help = await execute(process.execPath, [...entry, "--help"], { windowsHide: true, timeout: 10000 });
  expect(help.stdout).toContain(".contextmesh/projects");
  await expect(execute(process.execPath, [...entry, "--all"], { windowsHide: true, timeout: 10000 })).rejects.toMatchObject({ code: 1 });
});
