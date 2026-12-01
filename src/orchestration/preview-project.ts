import { spawn, execFile } from "node:child_process";
// Preview is explicitly requested by the local brief. Keep it visible in the
// terminal and stop only this command's process tree on interruption.
export async function previewProject(repositoryPath: string, script: string) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: repositoryPath, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
    let interrupted = false;
    const stop = () => {
      interrupted = true;
      if (process.platform === "win32" && child.pid) execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
      else child.kill("SIGTERM");
    };
    const cleanup = () => { process.off("SIGINT", stop); process.off("SIGTERM", stop); };
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
    child.once("error", error => { cleanup(); reject(error); });
    child.once("exit", code => { cleanup(); if (code === 0 || interrupted) resolve(); else reject(new Error("App preview exited with code " + code)); });
  });
}
