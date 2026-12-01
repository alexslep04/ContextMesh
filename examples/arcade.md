# Pocket Arcade

```contextmesh
{
  "output": "../.contextmesh/projects/arcade",
  "workers": 3,
  "maxAgents": 3,
  "reasoning": "low",
  "verify": ["--test"],
  "preview": "server.mjs"
}
```

Build a polished small web app offering **Snake**, **Connect Four** and
**Tic-Tac-Toe**. A player chooses a game on the home screen, plays it, restarts
it, or returns to the game selector. Connect Four and Tic-Tac-Toe opponents
choose a random legal move; do not implement a strategic opponent.

## Implementation constraints

Use browser-native JavaScript ES modules, HTML and CSS. No external packages,
frameworks, network assets or build step. Use `node --test` for deterministic
unit/integration tests. Provide a dependency-free `server.mjs` binding to
127.0.0.1, using PORT when supplied or an available port. Print its browser URL.
Serve only web app assets, not .git, test files or ContextMesh artifacts.

The app should be readable on laptop and mobile screens: dark background,
clear game cards, distinct game colors, visible controls/status, keyboard focus
indicators and a responsive game area. Never show internal agent terminology
or setup details in the game interface.

## Breakup and shared interface

Use exactly three coding workers, all with **low** reasoning effort. This task
is intentionally modest. Give each worker a meaningful game-sized scope; the
planner chooses the assignments and defines their exact file interfaces before
coding. Do not assign overlapping write ownership.

Use one module per game under games/ (snake.mjs, connect-four.mjs,
tic-tac-toe.mjs), each exporting `mount(container)` which returns a cleanup
function. Cleanup stops timers and removes listeners. Each game module should
export pure rule functions too, for deterministic Node tests; importing it in
Node must not access document/window until mount is called.

One of the three workers must also own the shared shell (index.html, app.mjs,
styles.css), server.mjs and README. The shell statically imports all three mount
functions, shows selectable game cards, mounts the selected game and calls its
cleanup before navigating away. The other workers implement only their game
module and its tests; they can work concurrently with the shell owner. Use
ContextMesh decisions/checkpoints/handoffs to report the agreed API and work.
Assign verification of the integrated app to the shell owner; it must wait for
the other game handoffs before final integration tests and completion. Do not
create a dependency that prevents those workers from starting while the shell
owner is waiting. Read available shared context, but do not wait for a handoff
that the declared mount contract already resolves.

## Game acceptance

- Snake: arrows/WASD, food, score, growth, wall/self collision, start/pause,
  restart, game-over feedback. Start paused. Prevent arrow scrolling while
  active; immediately stop the timer when leaving the game. Only one legal
  direction change per tick; reversal is ignored.
- Connect Four: 7 columns x 6 rows, human first, gravity, full-column protection,
  random legal opponent columns, horizontal/vertical/diagonal wins, draw,
  restart and clear current-turn/winner status. Stop moves after a win/draw.
- Tic-Tac-Toe: 3x3, human X first, random legal O moves, all winning lines, draw,
  occupied-cell protection, restart and turn/winner status. Stop terminal games.
- Tests: deterministic injected randomness for opponent tests, legal moves,
  bounds, collisions, wins/draws, and terminal-game behavior. Do not test random
  outcomes by hoping a particular move occurs.
- Shared UI: switching games starts a fresh game, Home works from every game,
  and labels clearly identify the current game and status. No stale timers or
  delayed opponent moves after navigation.
- Finish with README commands `node --test` and `node server.mjs`, brief file
  descriptions, and honest remaining issues. Do not install, commit, or push.
