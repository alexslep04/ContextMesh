import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanOrchestration } from "./cleanup.js";

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !["--dry-run", "--help"].includes(arg))) {
    throw new Error("Usage: npm run orchestrate:clean -- [--dry-run | --help]");
  }
  if (args.includes("--help")) {
    console.log("Delete .contextmesh/projects and .contextmesh/orchestration (generated apps, plans and local demo memory).\nStop previous runs/services with Ctrl+C first. Add --dry-run to preview; deletion is permanent.");
  } else {
    // Anchor cleanup to this installation, even when invoked from another cwd.
    let root = dirname(fileURLToPath(import.meta.url));
    while (!existsSync(join(root, "package.json")) && dirname(root) !== root) root = dirname(root);
    await cleanOrchestration(root, { dryRun: args.includes("--dry-run") });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Cleanup failed");
  process.exitCode = 1;
}
