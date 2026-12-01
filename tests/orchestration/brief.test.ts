import { it, expect } from "vitest";
import { join } from "node:path";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { temporaryDirectory } from "../helpers.js";
import { readBrief } from "../../src/orchestration/brief.js";
import { runBrief } from "../../src/orchestration/file-run.js";
import { LocalApiClient } from "../../src/transport/http/client.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mcpNodeArguments } from "../../src/adapters/codex/connection.js";
import { createRuntime } from "../../src/runtime.js";

it("validates Markdown/text briefs, settings, content and output paths before side effects", async () => {
  const temp = temporaryDirectory();
  try {
    const file = join(temp.path, "request.md");
    writeFileSync(file, '# App\n```contextmesh\n{"output":"app","workers":3,"reasoning":"light"}\n```\nBuild games.\n');
    const brief = readBrief(file);
    expect(brief.settings.reasoning).toBe("low"); expect(brief.repositoryPath).toBe(join(temp.path, "app"));
    expect(brief.task).not.toContain("contextmesh");
    for (const content of ['```contextmesh\n{"workers":9}\n```\nTask', '```contextmesh\n{"reasoning":"extreme"}\n```\nTask', '```contextmesh\n{"oops":1}\n```\nTask', '```contextmesh\n{}\n```\n', '```contextmesh\nnot json\n```\nTask']) {
      writeFileSync(file, content); expect(() => readBrief(file)).toThrow();
    }
    await expect(runBrief(file)).rejects.toThrow(); expect(existsSync(join(temp.path, "app"))).toBe(false);
    writeFileSync(join(temp.path, "request.txt"), "Build something small."); expect(readBrief(join(temp.path, "request.txt")).task).toBe("Build something small.");
    expect(() => readBrief(join(temp.path, "request.exe"))).toThrow(".md or .txt");
  } finally { temp.remove(); }
});

it("starts and cleans up its own service, creates the output Git repo, and launches three low-effort workers", async () => {
  const temp = temporaryDirectory();
  try {
    const file = join(temp.path, "request.md"), fake = join(temp.path, "codex.mjs");
    writeFileSync(file, '# Games\n```contextmesh\n{"output":"app","workers":3,"reasoning":"low","verify":["-e","console.log(\'verified\')"]}\n```\nMake three games.');
    writeFileSync(fake, `import {writeFileSync} from 'node:fs';
const args=process.argv.slice(2),out=args.indexOf('--output-last-message');
if(!args.includes('model_reasoning_effort="low"'))process.exit(9);
if(out>=0)writeFileSync(args[out+1],JSON.stringify({rationale:'Three independent games at low effort',workers:['snake','connect-four','tic-tac-toe'].map(id=>({id,task:'Build '+id,reasoningEffort:'low',expectedFiles:[id+'.mjs'],dependencies:[]}))}));
else {
const prompt=args.at(-1),scope=JSON.parse(prompt.match(/\\{"projectId":"[^"\\n]+","sessionId":"[^"\\n]+","repositoryPath":"[^\\n]+?"\\}/)[0]);
const config=args.find(value=>value.startsWith('mcp_servers.contextmesh='));
const port=config.match(/CONTEXTMESH_PORT="(\\d+)"/)[1];
for(const [type,payload]of [['task_started',{taskId:scope.sessionId+'-t',title:'Game',expectedFiles:[]}],['task_completed',{taskId:scope.sessionId+'-t',summary:'Finished game',nextSteps:['Play']}]] ){
const response=await fetch('http://127.0.0.1:'+port+'/v1/events',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...scope,eventId:scope.sessionId+type,source:'mcp',type,occurredAt:new Date().toISOString(),payload})});
const text=await response.text();if(!response.ok)throw new Error(text);
}
}`);
    const messages: string[] = [];
    const deps = { client: new LocalApiClient("http://127.0.0.1:1", 100), launch: { command: process.execPath, args: [fake], source: "test double" }, baseDirectory: join(temp.path, "runs"), log: (message: string) => messages.push(message) };
    const result = await runBrief(file, { noPreview: true }, deps);
    expect(result.state).toEqual({ snake: "completed", "connect-four": "completed", "tic-tac-toe": "completed" });
    expect(existsSync(join(result.repositoryPath, ".git"))).toBe(true);
    expect(messages.join("\n")).toContain("verified"); expect(messages.join("\n")).toContain("reasoning: low");
    expect(JSON.parse(readFileSync(join(result.directory, "status.json"), "utf8")).reasoning.snake).toBe("low");
    expect(existsSync(join(temp.path, "runs", "services", result.projectId, "state.db.lock"))).toBe(false);
    expect(JSON.parse(readFileSync(join(result.directory, "verification.json"), "utf8")).status).toBe("passed");
    writeFileSync(file, '# Games\n```contextmesh\n{"output":"app","workers":3,"reasoning":"low","verify":["-e","process.exit(8)"],"preview":"must-not-start.mjs"}\n```\nMake three games.');
    await expect(runBrief(file, {}, deps)).rejects.toThrow("Independent app verification failed");
    expect(existsSync(join(temp.path, "runs", "services", result.projectId, "state.db.lock"))).toBe(false);
    writeFileSync(file, '# Games\n```contextmesh\n{"output":"app","workers":3,"reasoning":"low","verify":["-e","console.log(\'verified\')"]}\n```\nMake three games.');
    const command = await promisify(execFile)(process.execPath, [...mcpNodeArguments("cli/index"), "run", file, "--no-preview"], {
      cwd: temp.path, windowsHide: true, timeout: 30000,
      env: { ...process.env, CONTEXTMESH_HOST: "127.0.0.1", CONTEXTMESH_PORT: "1", CONTEXTMESH_CODEX: fake },
    });
    expect(command.stdout).toContain("Selected 3 workers"); expect(command.stdout).toContain("reasoning: low"); expect(command.stdout).toContain("verified");
    // An invalid requested policy is rejected before starting a model process.
    await expect(runBrief(file, { maxAgents: 1 }, deps)).rejects.toThrow("exceeds");
  } finally { temp.remove(); }
}, 45000);

it("reuses an existing service and leaves it running when planning fails", async () => {
  const temp = temporaryDirectory();
  const runtime = createRuntime({ host: "127.0.0.1", port: 0, databasePath: join(temp.path, "db.sqlite"), logLevel: "silent", timeoutMs: 5000 });
  const client = new LocalApiClient(await runtime.app.listen({ host: "127.0.0.1", port: 0 }));
  try {
    const file = join(temp.path, "request.md"); writeFileSync(file, '```contextmesh\n{"output":"app"}\n```\nBuild a game.');
    await expect(runBrief(file, { planOnly: true }, { client, launch: { command: process.execPath, args: ["-e", "process.exit(7)", "--"], source: "test double" }, baseDirectory: join(temp.path, "runs"), log: () => {} })).rejects.toThrow("Dynamic planner failed");
    expect(await client.read("doctor")).toHaveProperty("service", "ok");
  } finally { await runtime.app.close(); temp.remove(); }
}, 20000);
