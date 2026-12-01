import { z } from "zod";
// Keep the initial supported set portable; available levels still depend on the host model.
export const reasoningEffortSchema = z.enum(["low", "medium", "high", "xhigh"]);
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;
