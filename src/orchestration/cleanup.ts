import { lstatSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { ApplicationError } from "../domain/errors.js";
import { LocalApiClient } from "../transport/http/client.js";

function stat(path: string) {
  try { return lstatSync(path); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
}

function assertDirectory(path: string) {
  const canonical = (value: string) => process.platform === "win32" ? value.toLowerCase() : value;
  const info = lstatSync(path);
  if (info.isSymbolicLink() || !info.isDirectory() || canonical(realpathSync(path)) !== canonical(path)) {
    throw new Error("Refusing cleanup of a linked or unexpected directory: " + path);
  }
}

function assertStopped(value: unknown, path: string) {
  const parsed = z.number().int().positive().max(2147483647).safeParse(value);
  if (!parsed.success) throw new Error("Cannot verify process ownership; inspect " + path);
  try { process.kill(parsed.data, 0); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") return; throw error; }
  throw new Error("Stop the demo/ContextMesh process (PID " + parsed.data + ") with Ctrl+C before cleanup: " + path);
}

function inspect(path: string) {
  const info = lstatSync(path);
  if (info.isSymbolicLink()) throw new Error("Refusing cleanup through a symbolic link or junction: " + path);
  if (info.isDirectory()) {
    assertDirectory(path);
    for (const name of readdirSync(path)) inspect(join(path, name));
  } else if (!info.isFile()) {
    throw new Error("Refusing cleanup of an unexpected filesystem entry: " + path);
  } else if (basename(path) === ".git") {
    throw new Error("Refusing to delete a Git worktree or submodule: " + path);
  } else if (path.endsWith(".db.lock")) {
    assertStopped(Number(readFileSync(path, "utf8")), path);
  } else if (basename(path) === "launched.json" && stat(join(dirname(path), "managed-session.json"))) {
    let value: unknown;
    try { value = JSON.parse(readFileSync(path, "utf8")); }
    catch { throw new Error("Cannot inspect managed session marker: " + path); }
    const marker = z.object({ pid: z.number() }).safeParse(value);
    assertStopped(marker.success ? marker.data.pid : undefined, path);
  }
}

export async function cleanOrchestration(repositoryRoot: string, options: { dryRun?: boolean; log?: (message: string) => void } = {}, client = new LocalApiClient(undefined, 500)) {
  const root = realpathSync(resolve(repositoryRoot)), log = options.log ?? console.log;
  const packageInfo = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (packageInfo.name !== "contextmesh") throw new Error("Cleanup requires the ContextMesh checkout");
  // A reused service may hold memory outside the disposable orchestration DBs.
  let serviceRunning = false;
  try {
    await client.read("status");
    serviceRunning = true;
  } catch (error) {
    if (!(error instanceof ApplicationError) || error.code !== "service_unavailable") throw error;
  }
  if (serviceRunning) throw new Error("Stop the configured ContextMesh service with Ctrl+C before cleanup: " + client.baseUrl);
  const mesh = join(root, ".contextmesh");
  if (!stat(mesh)) { log("Nothing to clean."); return []; }
  assertDirectory(mesh);
  const targets = [join(mesh, "projects"), join(mesh, "orchestration")].filter(path => stat(path));
  // Preflight both trees before deleting either, including process ownership.
  const sharedLock = join(mesh, "contextmesh.db.lock");
  if (stat(sharedLock)) inspect(sharedLock);
  for (const path of targets) { assertDirectory(path); inspect(path); }
  if (!targets.length) { log("Nothing to clean."); return []; }
  for (const path of targets) {
    assertDirectory(mesh); assertDirectory(path);
    if (!options.dryRun) rmSync(path, { recursive: true, force: false });
    log((options.dryRun ? "Would delete: " : "Deleted: ") + path);
  }
  log(options.dryRun ? "Dry run: no files deleted." : "Cleanup complete. Run: npm run orchestrate -- examples/arcade.md");
  return targets;
}
