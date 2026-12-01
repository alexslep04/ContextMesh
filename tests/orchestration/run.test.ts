import { it, expect } from "vitest";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRuntime } from "../../src/runtime.js";
import { LocalApiClient } from "../../src/transport/http/client.js";
import { runDynamic } from "../../src/orchestration/run.js";
import { temporaryDirectory, fixtureRepository } from "../helpers.js";
it("plans through a real CLI process and runs managed workers through the public service, preserving handoffs", async () => {
  const temp = temporaryDirectory(); fixtureRepository(temp.path);
  const runtime = createRuntime({ host: "127.0.0.1", port: 0, databasePath: join(temp.path, "state.db"), logLevel: "silent", timeoutMs: 5000 });
  const url = await runtime.app.listen({ host: "127.0.0.1", port: 0 });
  const fake = join(temp.path, "fake-codex.mjs");
  writeFileSync(fake, `import {writeFileSync} from 'node:fs';
const args=process.argv.slice(2), output=args.indexOf('--output-last-message');
if(output>=0){
  if(args[args.indexOf('-s')+1]!=='read-only') process.exit(3);
  writeFileSync(args[output+1],JSON.stringify({rationale:'Independent implementation and dependent verification',workers:[{id:'engine',task:'Implement engine',expectedFiles:['engine.js'],dependencies:[]},{id:'tests',task:'Verify engine',expectedFiles:['tests.js'],dependencies:['engine']}]}));
}else{
  if(!args.includes('--json')) process.exit(10);
  if(args.includes('--fatal')) { console.log(JSON.stringify({type:'turn.failed',error:{message:'Model access denied'}})); process.exit(1); }
  if(!args.includes('model_reasoning_effort=\"low\"')) process.exit(9);
  const prompt=args.at(-1), scope=JSON.parse(prompt.match(/\\{"projectId":"[^"\\n]+","sessionId":"[^"\\n]+","repositoryPath":"[^\\n]+?"\\}/)[0]);
  for(const [type,payload] of [['task_started',{taskId:scope.sessionId+'-task',title:'Assigned work',expectedFiles:[]}],['task_completed',{taskId:scope.sessionId+'-task',summary:'Completed assignment',nextSteps:['Review result']}]] ){
    if(args.includes('--incomplete') && type==='task_completed') continue;
    const response=await fetch(${JSON.stringify(url)}+'/v1/events',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({projectId:scope.projectId,sessionId:scope.sessionId,eventId:scope.sessionId+type,source:'mcp',type,occurredAt:new Date().toISOString(),payload})});
    const body=await response.text(); if(!response.ok) throw new Error(body);
  }
}
`);
  const deps = { client: new LocalApiClient(url), launch: { command: process.execPath, args: [fake], source: "test double" }, baseDirectory: join(temp.path, "runs"), log: () => {} };
  try {
    const preview = await runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Build engine and verify", maxAgents: 2, planOnly: true }, deps);
    expect(preview.plan.workers).toHaveLength(2); expect(runtime.service.processor.snapshot().sessions).toHaveLength(0);
    expect(preview.plan.workers.every(w => w.reasoningEffort === "low")).toBe(true);
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Work", maxAgents: 2, exactAgents: 1 }, deps)).rejects.toThrow("requested worker count");
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Work", maxAgents: 2, reasoningEffort: "high" }, deps)).rejects.toThrow("reasoning level");
    const planFile = join(preview.directory, "plan.json");
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Different task", maxAgents: 2, planFile }, deps)).rejects.toThrow("different project");
    // An invalid planner output would exceed this cap if planning happened again.
    const saved = JSON.parse(readFileSync(planFile, "utf8")); saved.workers = saved.workers.slice(0, 1);
    writeFileSync(planFile, JSON.stringify(saved));
    const replay = await runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Build engine and verify", maxAgents: 1, planFile, planOnly: true }, deps);
    expect(replay.plan.workers).toHaveLength(1);
    writeFileSync(planFile, JSON.stringify(preview.plan));
    const result = await runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Build engine and verify", maxAgents: 2, planFile }, deps);
    expect(result.state).toEqual({ engine: "completed", tests: "completed" });
    expect(runtime.service.processor.snapshot("p").sessions.every(s => s.status === "ended")).toBe(true);
    expect(runtime.service.processor.snapshot("p").memoryVersions.filter(m => m.kind === "handoff")).toHaveLength(2);
    expect(JSON.parse(readFileSync(join(result.directory, "status.json"), "utf8")).state.tests).toBe("completed");
    const failures: string[] = [];
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Build engine and verify", maxAgents: 2, planFile }, { ...deps, launch: { ...deps.launch, args: [fake, "--fatal"] }, log: message => failures.push(message) })).rejects.toThrow("failed/skipped");
    expect(failures.join("\n")).toContain("engine failed: Codex exited with code 1: Model access denied");
    const failedDirectory = failures.find(message => message.startsWith("Dynamic run: "))!.slice("Dynamic run: ".length);
    const failedStatus = JSON.parse(readFileSync(join(failedDirectory, "status.json"), "utf8"));
    expect(failedStatus.errors.engine).toContain("Model access denied");
    expect(failedStatus.state).toEqual({ engine: "failed", tests: "skipped" });
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Work", maxAgents: 2 }, { ...deps, launch: { ...deps.launch, args: [fake, "--incomplete"] } })).rejects.toThrow("failed/skipped");
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Work", maxAgents: 0 }, deps)).rejects.toThrow();
    await expect(runDynamic({ projectId: "p", repositoryPath: temp.path, task: "Work", maxAgents: 1 }, deps)).rejects.toThrow("exceeded");
  } finally { await runtime.app.close(); temp.remove(); }
}, 30000);

