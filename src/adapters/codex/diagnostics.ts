import { z } from "zod";

const failureEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("turn.failed"), error: z.object({ message: z.string() }) }),
]);

function sanitizeCodexError(message: string): string {
  return message.replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/\bBearer\s+[^\s"']+/gi, "Bearer <REDACTED>")
    .replace(/\bsk-[\w-]+/g, "<REDACTED>")
    .replace(/((?:api[_-]?key|access[_-]?token|authorization|password)["']?\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1<REDACTED>")
    .replace(/(https?:\/\/)[^/\s:@]+:[^@\s/]+@/gi, "$1<REDACTED>@")
    .replace(/[\r\n\t]+/g, " ").slice(0, 1200);
}

export function captureCodexFailures() {
  const messages: string[] = [];
  const record = (message: string) => {
    const safe = sanitizeCodexError(message);
    if (safe && !messages.includes(safe)) {
      messages.push(safe);
      if (messages.length > 3) messages.shift();
    }
  };
  const lines = (accept: (line: string) => void) => {
    let buffer = "", oversized = false;
    return (chunk: string) => {
      for (const part of chunk.split(/(\n)/)) {
        if (part === "\n") {
          if (!oversized) accept(buffer.trim());
          buffer = ""; oversized = false;
        } else if (!oversized) {
          if (buffer.length + part.length > 16384) { buffer = ""; oversized = true; }
          else buffer += part;
        }
      }
    };
  };
  const stdout = lines(line => {
    try {
      const event = failureEvent.safeParse(JSON.parse(line));
      if (event.success) record(event.data.type === "error" ? event.data.message : event.data.error.message);
    } catch { /* Non-JSON startup noise is discarded without retaining a transcript. */ }
  });
  const stderr = lines(line => {
    // CLI configuration/startup failures may occur before JSON events begin.
    if (/^error(?::| loading\b)/i.test(line)) record(line);
  });
  return { stdout, stderr, record, finish: () => { stdout("\n"); stderr("\n"); return messages.join("; "); } };
}
