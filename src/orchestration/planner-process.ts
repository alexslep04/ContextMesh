import { execFile, spawn } from "node:child_process";
// The planner writes only its structured final result via Codex's output file.
// Discard process streams so a host helper retaining a pipe cannot hang timeout.
export function runPlannerProcess(command: string, args: string[], cwd: string, timeoutMs = 180000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: "ignore" });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return; settled = true;
      clearTimeout(timer); process.off("SIGINT", interrupt); process.off("SIGTERM", interrupt);
      if (error) reject(error); else resolve();
    };
    const stop = (message: string) => {
      if (settled) return;
      if (child.pid && child.exitCode === null) {
        if (process.platform === "win32") execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
        else child.kill("SIGTERM");
      }
      finish(new Error(message));
    };
    const interrupt = () => stop("Planner interrupted");
    const timer = setTimeout(() => stop("Planner timed out"), timeoutMs);
    process.once("SIGINT", interrupt); process.once("SIGTERM", interrupt);
    child.once("error", error => finish(error));
    child.once("exit", code => finish(code === 0 ? undefined : new Error("Planner exited with code " + code)));
  });
}
