import { createHash } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { LocalApiClient } from "../transport/http/client.js";
import { ApplicationError } from "../domain/errors.js";
import { availablePort, launchService } from "../infrastructure/local-service.js";
import { inspectRepository } from "../infrastructure/git/inspect.js";
import type { CodexLaunch } from "../adapters/codex/launch.js";
import { readBrief } from "./brief.js";
import { runOptionsSchema } from "./plan.js";
import { runDynamic } from "./run.js";
import { previewProject } from "./preview-project.js";
import type { ReasoningEffort } from "../adapters/codex/reasoning.js";
const execute = promisify(execFile);
export interface BriefOptions {
  repositoryPath?: string; projectId?: string; maxAgents?: number; exactAgents?: number;
  reasoningEffort?: ReasoningEffort; planOnly?: boolean; planFile?: string; noPreview?: boolean; verboseWorkers?: boolean;
}
export async function runBrief(path: string, options: BriefOptions = {}, dependencies: { client?: LocalApiClient; launch?: CodexLaunch; baseDirectory?: string; log?: (message: string) => void } = {}) {
  // Validate the whole brief before starting services or touching the output project.
  const brief = readBrief(path), log = dependencies.log ?? console.log;
  const requestedPath = resolve(options.repositoryPath ?? brief.repositoryPath);
  const policy = runOptionsSchema.parse({ projectId: options.projectId ?? "brief", repositoryPath: requestedPath, task: brief.task,
    maxAgents: options.maxAgents ?? brief.settings.maxAgents, exactAgents: options.exactAgents ?? brief.settings.workers,
    reasoningEffort: options.reasoningEffort ?? brief.settings.reasoning, planOnly: Boolean(options.planOnly), planFile: options.planFile, verboseWorkers: Boolean(options.verboseWorkers) });
  if (policy.exactAgents && policy.exactAgents > policy.maxAgents) throw new Error("Requested worker count exceeds max-agents");
  if (!existsSync(requestedPath)) {
    if (options.repositoryPath) throw new Error("Explicit --repo must name an existing Git repository");
    mkdirSync(requestedPath, { recursive: true });
  }
  if (!options.repositoryPath && !existsSync(join(requestedPath, ".git")) && readdirSync(requestedPath).length === 0) {
    await execute("git", ["init", requestedPath], { windowsHide: true, timeout: 10000 });
  }
  const repositoryPath = realpathSync(requestedPath);
  const projectId = options.projectId ?? "brief-" + createHash("sha256").update(process.platform === "win32" ? repositoryPath.toLowerCase() : repositoryPath).digest("hex").slice(0, 16);
  const evidence = await inspectRepository(projectId, repositoryPath);
  const canonical = (path: string) => process.platform === "win32" ? realpathSync(path).toLowerCase() : realpathSync(path);
  if (canonical(evidence.worktreePath) !== canonical(repositoryPath)) throw new Error("Output must be a Git repository root, not a non-Git folder inside another repository");
  const base = resolve(dependencies.baseDirectory ?? ".contextmesh/orchestration");
  let client = dependencies.client ?? new LocalApiClient();
  let owned: Awaited<ReturnType<typeof launchService>> | undefined;
  let interrupted = false;
  const interrupt = () => { interrupted = true; };
  process.on("SIGINT", interrupt); process.on("SIGTERM", interrupt);
  try {
    try {
      const response = await client.read("status") as { service?: string };
      if (response.service !== "contextmesh") throw new Error("Configured port is not a ContextMesh service");
      log("Using existing ContextMesh service: " + client.baseUrl);
    } catch (error) {
      if (!(error instanceof ApplicationError) || error.code !== "service_unavailable") throw error;
      const port = await availablePort(), directory = join(base, "services", projectId);
      mkdirSync(directory, { recursive: true });
      if (interrupted) throw new Error("Run interrupted");
      owned = await launchService(directory, port);
      client = new LocalApiClient("http://127.0.0.1:" + port);
      log("Started ContextMesh service: " + client.baseUrl);
    }
    if (interrupted) throw new Error("Run interrupted");
    log("Project: " + projectId + "\nOutput: " + repositoryPath);
    const result = await runDynamic({ ...policy, projectId, repositoryPath }, { ...dependencies, baseDirectory: base, client });
    if (!options.planOnly && !interrupted) {
      if (brief.settings.verify) {
        log("Independently verifying the generated app...");
        const verificationPath = join(result.directory, "verification.json");
        try {
          const verification = await execute(process.execPath, brief.settings.verify, { cwd: repositoryPath, windowsHide: true, timeout: 60000, maxBuffer: 1024 * 1024 });
          writeFileSync(verificationPath, JSON.stringify({ status: "passed", nodeArguments: brief.settings.verify }, null, 2));
          log(verification.stdout);
        } catch {
          writeFileSync(verificationPath, JSON.stringify({ status: "failed", nodeArguments: brief.settings.verify }, null, 2));
          throw new Error("Independent app verification failed; preview was not started. Record: " + verificationPath);
        }
      }
      if (brief.settings.preview && !options.noPreview) {
        log("Starting app preview. Open its printed URL; Ctrl+C stops this command's preview/service.");
        await previewProject(repositoryPath, brief.settings.preview);
      }
    }
    return { ...result, repositoryPath, projectId };
  } finally {
    await owned?.stop();
    process.off("SIGINT", interrupt); process.off("SIGTERM", interrupt);
  }
}
