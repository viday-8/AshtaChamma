# Chintapikkala Aata: Task Breakdown

Source of truth: `Chintapikkala_Aata_PRD.md`. This file splits the PRD into small
tasks. Each task ends with a **manual test** you can do in the browser, so you
can check progress before the next task begins.

## How to run and test

```bash
npm install        # once
npm run dev        # open the URL it prints (usually http://localhost:5173)
npm test           # automated tests, should always pass
npm run build      # production build, should always pass
```

Each task's **Manual test** section lists what you should see. If anything
differs, or the page shows the "Something went wrong" screen, report it with the
steps you took.

## Status legend

- `[ ]` not started
- `[~]` implemented and automatically tested; waiting for your manual test
- `[x]` done and manually tested by you
- `[!]` blocked, waiting on you (see **Stop gates** below)

---

## Stop gates (I need these from you before the task listed)

| # | What I need | Blocks |
|---|-------------|--------|
| G1 | ~~Original board image~~ **Received** (`reference/board-reference.png`). Safe cells transcribed: D1, B2, F2, C3, E3, A4, D4, G4, C5, E5, B6, F6, D7. Please confirm on the physical board. | Task 1A.4 |
| G2 | **Answered.** Score = number of cream faces: 0→14, 1→11, 2→2, 3→3, 4→4, 5→5, 6→6, 7→7. 14 is a power throw that draws 3. **Open:** kinds of 12 (power, assumed) and draw counts of 5, 6, 7, 12 (assumed 1 each). | Task 1B.3 |
| G3 | Throw values confirmed: normal 2, 3, 4; power 5, 6, 7, 11, 12 (random, uniform placeholder). Power throws draw coins onto the start cell or move coins. 11 draws 2 (confirmed). **Open:** how many coins 5, 6, 7 and 12 draw (assumed 1 each); extra turns. **New gap:** with no throw of 1, a coin on C4 can never reach C3, so a player with a coin stuck there can never win (see simulation stalls). | Task 1B.5 and 1B.8 |
| G4 | Whether the other seats' routes are rotations of Player 1's route (and the seat/home mapping for 2–3 players) | Task 1B.12 |
| G5 | Team Up rules (coin count, turns, teammate capture, victory) | Phase 3 only; Team Up stays "rules pending" until then |

Until a gate is answered, the affected rule stays configurable and labelled
"pending". Nothing is guessed.

---

## Phase 0: Setup and crash safety net

Goal: the project runs, tests run, and any unexpected error shows a recovery
screen instead of a blank page.

### [~] 0.1 Project scaffold
- Vite + React + TypeScript, Vitest, React Testing Library.
- **Manual test:** `npm run dev` opens a page titled "Chintapikkala Aata" with the
  Telugu title beneath it.
- **Done when:** `npm test` and `npm run build` both pass.

### [~] 0.2 Crash safety net
- A global error boundary shows "Something went wrong" with **Try again** and
  **Reload page** buttons.
- **Manual test:** in dev mode, click "Test the error screen (dev only)". You
  should see the recovery screen, not a blank page. Click **Try again**; the
  home page returns.
- **Done when:** the recovery screen appears on a deliberate crash, and the
  automated test for it passes.

---

## Phase 1A: Board and route prototype (no game rules yet)

Goal: the board looks like the traditional game, and Player 1's route is shown
and verified.

### [~] 1A.1 Coordinates and board config
- `src/game/boardConfig.ts`: 7×7 grid, columns A–G, rows 1–7, IDs like `D4`,
  home-extension definitions, final destination `D4`.
- Helpers: ID ↔ grid position, validity check.
- **Automated:** coordinate conversion and validity tests.
- **Manual test:** none (pure logic). Confirm `npm test` lists the new tests.

### [~] 1A.2 Board drawing (grid only)
- SVG board on a concrete-coloured background with chalk-white grid lines.
- Column letters A–G on top, row numbers 1–7 on the left.
- **Manual test:** a 7×7 grid appears with labels. Cell `A1` is top-left, `G7`
  bottom-right, and `D4` is the centre.
- **Done when:** it looks correct at desktop width.

### [~] 1A.3 Home extensions
- Four semicircles: Player 1 top, Player 2 right, Player 3 bottom, Player 4 left.
- **Manual test:** four chalk semicircles sit on the four sides of the grid, each
  with its player label. Top is Player 1, right is Player 2, bottom is Player 3,
  left is Player 4.

### [~] 1A.4 Safe-cell X marks (needs gate G1)
- Draw chalk X marks on the safe cells listed in `boardConfig.ts`.
- Until G1 is answered, the list is a placeholder, shown with a "UNVERIFIED"
  badge on screen.
- **Manual test:** X marks appear on the listed cells. Compare them with the
  original board image side by side; each mark should match. Report any mismatch.

### [~] 1A.5 Player 1 route overlay
- `src/game/pathConfig.ts` contains the exact 47-cell PRD sequence.
- Route view (a checkbox "Show Player 1 route"): numbered cells 1–47 drawn in
  order, with an arrow between them.
- **Manual test:** tick the checkbox. Cell 1 is `D1`, cell 47 is `C3`, and the
  numbers go up in order with no gaps or repeats. The route never enters `D3` or
  `D4`.

### [~] 1A.6 Route validation tests
- Automated checks: exactly 47 entries; no duplicates; every ID exists on the
  board; first is `D1`; last is `C3`; the special finish from `C3` leads to `D4`
  and requires throw `2`.
- **Manual test:** `npm test` shows these checks passing.

### [~] 1A.7 Mobile scaling
- The board scales to the screen width and keeps square cells.
- **Manual test:** in Chrome DevTools, pick an iPhone-sized viewport. The board
  fits the screen width, the cells stay square, and nothing overflows sideways.

**Phase 1A complete when:** 1A.1–1A.7 are all `[x]`, and the board and route look
right in the browser.

---

## Phase 1B: Local game

Goal: a playable pass-and-play game with bots. Build the engine first, with
tests, then the screens. Each engine task is testable in the browser through the
dev panel.

### Phase 1B-engine (logic, mostly tested automatically)

#### [~] 1B.1 Seat and player setup
- `playerConfig.ts`: total seats 2/3/4, human count 1..total, bots = total − humans.
- **Automated:** every row of the PRD table in section 4.1 gives the right bot count.
- **Manual test:** none yet; covered by 1B.2.

#### [~] 1B.2 Setup screen
- Choose total seats (2, 3, 4), human count, names (default "Player 1" etc.).
  Bot count updates live.
- Standard game or Team Up radio. Team Up shows a **"Rules pending"** label and
  no team gameplay.
- **Manual test:** pick 4 seats and 1 human. The screen shows 3 bots. Change to
  4 humans, and bots drop to 0. Type a name, and it appears in the player list.
  Team Up shows "Rules pending".

#### [~] 1B.3 Seed engine and test-mode selector (gate G2 for real scores)
- Seven seeds, each bright or dark. Configurable outcome→score mapping, with
  placeholders for unknown combinations. Unknown combinations return "unknown",
  never an invented score.
- Test mode: a dropdown to pick a throw value (1–14) manually.
- **Automated:** seven seeds represented; configured mapping works; test mode returns
  the selected value; unknown combinations are not scored.
- **Manual test:** on the game screen (after 1B.9), the test-mode dropdown sets the
  next throw value.

#### [~] 1B.4 Coins and game state
- Coin model: ID, owner, state (`HOME`, `ON_BOARD`, `FINISHED`), path index,
  coordinate, captured flag.
- Each player starts with 7 coins in their home.
- **Automated:** each player has 7 separate coin objects, all `HOME`.

#### [~] 1B.5 Entry engine (gate G3)
- Entry values 5, 6, 7, 11, 14 are the only ones that can bring a coin out.
  Whether each value enters a coin, and whether it grants another turn, is
  configurable and defaults to "no extra turn" in test mode.
- **Automated:** entry is refused for non-entry values, allowed for entry values
  under the configured rule, and the extra-turn flag defaults to off.

#### [~] 1B.6 Movement engine
- Moves along the path by throw value. Enforces: own turn, own coin, no landing on
  a friendly normal cell, finished coins cannot move.
- Special finish: from `C3`, only a throw of exactly `2` reaches `D4`. It is an
  explicit transition, not the next array entry.
- **Automated:** normal moves, blocked friendly landing, finish from C3 with 2,
  refused finish with any other value, finished coin can't move.

#### [~] 1B.7 Capture and safe cells
- A safe cell never captures and allows multiple players' coins.
- A normal cell holds one coin. Landing on an opponent's coin there captures it:
  the captured coin returns to its owner's home and must re-enter by entry rules.
- **Automated:** each rule in PRD section 7.3 and the occupancy tests in section 12.

#### [~] 1B.8 Turn engine
- Turn order, pass-to-next-player, extra-turn handling via the 1B.5 setting.
- **Automated:** order cycles correctly for 2, 3, and 4 seats; bots and humans
  can't act on each other's turns.

#### [~] 1B.9 Game screen (board with coins)
- Coins drawn as tamarind-seed shapes in player colours (with an outline or
  label, not colour alone).
- Seven seed-result indicators; throw button; test-mode dropdown; player list.
- Clicking a coin that can move highlights its legal destinations; clicking a
  destination moves it.
- **Manual test:** start a 2-seat, 1-human game. Throw (use test mode to pick 14
  to enter). Coins appear at home. Pick a coin, see its destinations, move it.
  Board updates.

#### [~] 1B.10 Pass-device screen
- Between human turns in a multi-human game, a "Pass the device to <name>" screen
  appears, with a Ready button.
- **Manual test:** 2 humans, 0 bots. After player 1's turn, the pass screen shows
  player 2's name. Press Ready to reveal the board.

#### [~] 1B.11 Bot turns
- Bots use the same engine and legal-move list as humans. Priority order from PRD
  section 8. A configurable delay (default 1 s) before each bot move.
- The UI shows "Bot 3 is thinking…" and then the move taken.
- **Manual test:** start a 4-seat, 1-human game. After your turn, bots play
  automatically, one at a time, with visible messages and the delay. You never
  act during a bot turn.

#### [~] 1B.12 Other seats' routes (gate G4)
- Derive routes for the other homes by rotating Player 1's route. Validate each
  one: all coordinates exist, no duplicates, correct start and end, the finish is
  at `D4` with throw `2`.
- If a rotation produces an invalid coordinate, stop and report it. Don't patch
  it silently.
- **Automated:** the validation tests above for each seat.
- **Manual test:** the route overlay (1A.5) can switch to show Player 2, 3, and 4.
  Each route starts at that player's home and ends at `C3`/`D4`.

#### [~] 1B.13 Win detection and game-over screen
- Victory only when all 7 of one player's coins reach `D4`. One finished coin
  does not win.
- Game-over screen: winner, number of captures per player, "New game" and "Home"
  buttons.
- **Manual test:** using the dev panel, mark six coins finished. The game does not
  end. Finish the seventh, and the game-over screen appears with the winner and a
  capture count.

### Phase 1B-screens check
**Phase 1B complete when:** 1B.1–1B.13 are `[x]` and a full 2-seat game
(1 human + 1 bot) can be played from setup to game over.

---

## Phase 1C: Quality

Goal: the game is pleasant to use and survives refreshes. Each task is
independent.

#### [~] 1C.1 Save and resume
- Save game state to localStorage after every move. A "Continue game" button
  appears on Home when a save exists.
- **Manual test:** start a game, make two moves, refresh the page, press
  **Continue game**. The board, turn, and coins are exactly as they were.

#### [~] 1C.2 New game and reset
- A visible "New game" action clears the save after confirmation.
- **Manual test:** press New game, confirm. The Home screen no longer offers
  Continue.

#### [~] 1C.3 Animations
- Coins animate along the path coordinate sequence, cell by cell.
- Respect reduced motion: jump instantly if the OS setting is on.
- **Manual test:** a move visibly slides the coin through each cell. In macOS
  Settings → Accessibility → Display → Reduce motion, the coin jumps instead.

#### [~] 1C.4 Accessibility pass
- Labels on all controls, visible focus rings, keyboard-only play, status
  messages in text (not just colour).
- **Manual test:** play one turn using only the Tab and Enter keys.

#### [~] 1C.5 Edge-case sweep
- Checked and fixed: refresh mid-bot-turn, double-clicking Throw, moving a coin
  onto a safe cell with an opponent already there, a capture that sends a coin
  home while it was on the final stretch.
- **Manual test:** each case listed above behaves as the PRD describes, with no
  error screen.

**Phase 1C complete when:** 1C.1–1C.5 are `[x]`.

---

## Phase 2: Online multiplayer (implemented locally; not deployed)

- Cloudflare deployment, room creation, invitation links, Durable Object rooms,
  WebSocket sync, server-authoritative validation, reconnection and cleanup.
- Phase 1 only prepares a `GameTransport` interface with a local adapter that
  makes no network requests (PRD section 11.2).

## Phase 3: Expansion (partly implemented)

- Confirmed Team Up rules (gate G5), more bot levels, game history, optional
  profiles, leaderboards or spectator features.
