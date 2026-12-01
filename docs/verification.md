# Demo verification: October 27, 2026

Scope: the Codex-only Snake demo MVP. Claude Code and OpenCode are stretch goals.
Verified on Windows with Node 24.11.1, Git and Codex CLI 0.164.0-alpha.11.1 using
an existing ChatGPT login. No credentials or conversations are committed.

## Automated verification

- `npm run typecheck`: passed.
- `npm run build`: passed, including migration asset copying.
- `npm test`: **62 tests in 21 files passed**.
- Source Snake rehearsal: eight checks passed through the acceptance suite.
- `node dist/src/demo/index.js --two-simulated`: eight checks passed;
  pair-bTOKSM completed in 5 seconds.
- `git diff --check`: passed.
- Empty-PATH discovery in a normal Windows environment resolved the actual
  desktop-bundled CLI, independent of the app's injected PATH.

Coverage includes existing domain/storage/HTTP/MCP/Git/adapter contracts plus
Snake rules, independent rejection of a broken implementation even when peer
tests pass, actual browser-module controls via a deterministic DOM/timer double,
loopback preview/asset limits, invalid CLI modes/timeouts, desktop CLI discovery,
failed automatic agent launch and cleanup of a demo-owned process tree.
The connection test now has a bounded 20s budget for its multiple Git/process
checks, avoiding the observed 5s timeout under concurrent test load.

The fixture verifier explicitly requests TAP. Its previous assumption about
Node's default reporter caused false failures on Node 24 even with passing
fixture tests. Independent rule checks remain separate from peer-authored tests.

## Native two-Codex acceptance

Both runs used real agent file edits and separate MCP bridges, with
`mode:two-live-codex`, `operatorEdit:false` and all eight checks passing:

| Run | Entry | Elapsed |
| --- | --- | --- |
| pair-PhypjH | Source, automatic two-agent launch | 184 seconds |
| pair-0FlJy1 | Compiled build, automatic two-agent launch | 213 seconds |

A authored snake.js; B consumed A's actual context, intentionally declared an
overlapping initial scope, acknowledged the warning, narrowed to browser/tests,
recorded a dependency blocker, retrieved A's decision/rationale and handoff,
resolved its blocker and authored index.html, app.js and tests. Both sessions
completed/ended. The harness independently ran each peer's tests and checked
movement, growth/scoring, reversal, collisions, vacating-tail behavior, input
validation, immutability, ended/full-board state and executable browser controls.

It then restarted the actual service, retrieved both handoffs and the decision
through a new MCP connection, checked duplicate registration did not change
state, and verified CLI/doctor consistency. The restart reader is deterministic;
these runs do not claim a third live model or automatic core task assignment.

Structured reports, databases, receipts and game files are retained locally
under `.contextmesh/demos/`, ignored by Git. They contain no captured model
conversations. Each teammate should regenerate their own evidence using the
runbook; those local files are not required for cloning or running the demo.

## Browser check

Opened the agent-authored pair-PhypjH game in the browser through the loopback
preview. Confirmed the canvas, readable score/status and buttons; Start and
keyboard steering produced score 1; wall collision showed Game over; Restart
reset the game; Pause stopped play. Saved a full-page screenshot locally at
pair-PhypjH/snake-preview.jpg. Replay needs no model calls:

```powershell
npm run demo:play -- '.contextmesh/demos/pair-PhypjH'
```

## Presentation and boundaries

Use `npm run demo:live`: automatic live launch plus a persistent local preview.
Use `npm run demo -- --two-live --serve` for separate visible agent terminals,
or `npm run demo -- --serve` for a clearly labeled deterministic fallback.
Rehearse on the presentation machine; the observed roughly three-minute live
runs are measurements, not fixed latency guarantees. Existing login, normal
sandbox permissions and model availability are prerequisites.

Shared dirty Git files do not prove individual session authorship. Warnings
reflect expected-file overlap. Offline queuing, optional native hooks, forced
kill cleanup, additional vendors and broad installer compatibility are not
claimed as new guarantees. No dashboard or cloud dependency was introduced.

## Optional dynamic orchestration: November 16, 2026

Added `run --dynamic` (also `-dynamic`) as an explicitly enabled layer above the
coordination service. Typecheck/build pass; the full regression suite passed
67 tests across 23 files, and focused orchestration/managed-session checks passed
after the final launcher changes. Coverage includes bounded plan validation,
invalid scopes/graphs, parallel independent scopes, serialization of overlap,
dependency skipping after failure, incomplete reports despite exit zero,
interruption before dispatch, and planner process timeout/closed stdin.

Real Codex CLI 0.167.0 validation used a disposable fixture under the ignored
`.contextmesh/dynamic-smoke-s06nNb/` directory. Plan-only run `run-sVuua0`
selected one worker for a tiny module-and-test request despite a limit of two,
without launching coding workers. Full native run `run-ILkn4T` selected one
worker, authored add.mjs and add.test.mjs, passed three tests, recorded a handoff
and ended its managed session. The orchestration completion check passed.
Multiworker scheduling/failure cases use deterministic tests; no new native
multiworker claim is made by this smoke run. No full model output was saved.

The original execFile planner check exposed Codex waiting for additional stdin
input. The planner now uses ignored stdin/output streams, a bounded timeout and
owned-process termination on interruption. A regression exercises a child that
waits for stdin EOF. Unattended workers also close stdin while showing output.


### Reviewed dynamic task breakup and saved-plan execution

`--plan-file` now executes an inspected plan without another planner call,
requires adjacent request metadata and rejects project/repository/task mismatch.
Deterministic acceptance exercises saved-plan validation and execution through
real child processes and HTTP/managed sessions. The incomplete-worker CLI double
now consumes its HTTP response body so its process can exit; a hook fixture test
has a bounded 20s budget for concurrent Git/process load.

A new native planner run `dynamic-validation/run-dufZCb` selected two workers
for independent number/text utilities, with a dependency for final integration.
Execution `run-WDI9ns` loaded that exact plan without replanning. Worker 1 then
hit the account's Codex usage limit; it failed and the dependent worker was
skipped. This verifies live plan generation/loading and failure propagation,
not successful native completion of this two-worker run. No additional model
calls were made after the usage limit. Earlier successful single-worker native
acceptance remains documented above.


## File-based arcade orchestration: December 1, 2026

Added Markdown/text requirements parsing, automatic output Git repository and
owned/reused child service handling, an npm orchestrate alias, exact worker count
and effort constraints, per-worker reasoning in plans/status/launcher arguments,
independent app verification records and optional generated-server preview.
The shared service lifecycle helper moved from demo/ to infrastructure/ with a
compatibility re-export; core coordination/storage logic was not duplicated.

Typecheck/build and 70 deterministic tests across 24 files passed. Coverage now
includes malformed/empty briefs/settings, .md/.txt input, light-to-low mapping,
exact count/effort mismatch, explicit high and low launcher arguments, three
managed worker sessions over real HTTP, independent verification failure,
owned service cleanup, and preservation of a reused service after failure.

Native source attempt run-2OgFZl planned three low-effort workers and connected
all three through independent managed/MCP sessions. The host then refused shell
and Node execution because the app runtime provisioning service was unavailable.
All workers recorded blockers and ended without completing tasks. No game files
were generated. A saved-plan retry run-OQWCrq with the active desktop CLI version
hit the same host-runtime condition. Normal sandbox policy was preserved; no
fallback bypass or success report was introduced. The two attempts verify native
planning/effort selection/dispatch and honest failure, not a completed arcade.
Generated app/browser acceptance remains to be run on a functioning standalone
Codex execution host. Previous Snake-only screenshots are not arcade evidence.
