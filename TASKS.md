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

---

## Phase 3A: Fun features (first batch, implemented; awaiting manual test)

#### [~] 3A.1 Sound and vibration
- Synthesised sounds (no files): seeds, power throw, coin steps, kill, centre, your turn, no move, win,
  reactions and attacks. Switch in Settings (Game sounds, Vibration) and in the game menu (Sound).
- **Manual test:** play a pass-and-play game with sound on: every event above makes a sound. Turn Sound off in
  the menu: silence. On a phone with Vibration on, a kill and a power throw buzz.

#### [~] 3A.2 Rematch and game-over awards
- Pass and play: **Rematch** starts a fresh game with the same players and rules. Awards (top killer, luckiest
  thrower, unluckiest) and total throws show on the game-over card. Online rematch is not built yet.
- **Manual test:** finish a game (Settings → test mode helps). The card shows awards and Rematch; Rematch opens
  a new board with the same names.

#### [~] 3A.3 Live-feed commentary
- The live feed words kills, centre arrivals, power throws and cancelled numbers playfully. The Log in the menu
  stays plain.
- **Manual test:** kill a coin and bring one to the centre; the feed shows the playful lines, the menu Log the
  plain ones.

#### [~] 3A.4 Quick phrases and more attacks
- Eight one-tap phrases and three new attacks (banana peel, pie, confetti), online and pass and play.
- **Manual test:** open React: tap a phrase (a small bubble shows on your name); send each new attack at
  another player: it flies, bursts and leaves nothing behind.

#### [~] 3A.5 Online rematch
- After an online game, **Rematch** is a vote: it starts a fresh game with the same players once everyone still in
  the room has voted. A player who leaves does not block it.
- **Manual test:** play an online room to the end in two browser tabs. Press Rematch in one tab: the button shows
  waiting 1/2. Press it in the other: both tabs get a fresh board with the same names.

#### [~] 3A.6 Share the result
- **Share** on the game-over card makes a picture of the places and awards and opens the phone's share sheet, or
  saves a PNG on a computer.
- **Manual test:** press Share on the game-over card: a picture is shared or downloaded, with the winner, places,
  awards and totals.

#### [~] 3A.7 Replay
- **Watch the replay** on the game-over card steps through every move of the game, with play, pause, a slider and
  1x, 2x, 4x speed.
- **Manual test:** finish a game, open the replay: coins move step by step with a caption; the slider jumps to any
  point; Esc or the cross closes it.

## Phase 3B: Play aids (implemented; awaiting manual test)

#### [~] 3B.1 Move timer
- Settings → Move timer (Off, 20, 30 or 45 seconds). A thin bar under the current player's card runs down; at
  zero the best move is played for them. The 15-second throw timer is unchanged.
- **Manual test:** set 20 seconds, throw, then wait without moving: the bar empties and a move is played.

#### [~] 3B.2 Hint button
- When there is a choice of move, a **Hint** button appears beside the player's home. It pulses the suggested
  coin and says what to try. Switch it off in Settings.
- **Manual test:** reach a turn with two or more moves: press Hint; a coin pulses and a line appears. Turn Hint
  off in Settings: no button.

#### [~] 3B.3 Colour-blind colours and larger text
- Settings → Colour-blind friendly colours (a safe set of four seat colours; coins keep their different shapes)
  and Larger text (the game screen grows a little less, to keep every box clear).
- **Manual test:** turn both on: every screen is readable, nothing overlaps, and the four players' colours look
  clearly different.

## Phase 3C: Themes and practice (implemented; awaiting manual test)

#### [~] 3C.1 Themes
- Settings → Theme: Chalkboard (original), Wooden board, Festival, Night. They change the background, chalk and
  gold colours only; no layout moves.
- **Manual test:** pick each theme, open the home screen and a game: text is readable, nothing overlaps, the
  choice is kept after a refresh.

#### [~] 3C.2 Practice lessons
- How to play → "practice on the real board": six hands-on lessons (throw, bring a coin out, move, safe boxes,
  kill, the exact count to the centre) on the real board with the real rules. Next unlocks once the lesson is done.
- **Manual test:** do all six lessons: each glowing coin can be tapped, Try again resets, the last lesson offers
  Start playing.

#### [~] 3C.3 Telugu and Hindi (first pass)
- Settings → Language: English, తెలుగు, हिन्दी. Translated so far: Home, Settings, the game screen (buttons, name
  boxes, menu, reactions, quick phrases, attacks), the game-over card and awards, the replay and practice buttons.
  Not translated yet: Rules and How to play text, the setup and online screens, the live-feed commentary, and
  screen-reader labels. Untranslated text shows in English.
- **Manual test:** switch to each language: Home, Settings and a game show the new language, nothing overlaps,
  the choice is kept after a refresh. Ask a native speaker to check the wording.

## Phase 4: Admin login, analytics, reports and suggestions (implemented; awaiting manual test)

#### [~] 4.1 Admin account
- One admin account, set up on your computer with `npm run admin:setup` (asks for a username and password;
  stores only a salted hash as server secrets, never the password; writes `server/.dev.vars` for local dev and,
  if you say yes, runs `wrangler secret put` for the live site). The person icon on Home → Log in. The Profile
  screen shows the account; adding an email and changing the password there comes later.
- **Manual test:** run `npm run admin:setup`, then `npm run api:dev` and `npm run dev`. Log in with a wrong
  password (refused), then the right one (Analytics opens). After 5 wrong tries the login locks for 5 minutes.

#### [~] 4.2 Analytics dashboard
- Admin-only. Overview: people (new and returning), visits, games started and finished, errors, busiest hour,
  visits/games/errors over time, arrivals by hour, game modes, devices, languages, screens, and who is playing
  right now. Errors tab groups errors. Range: 24 hours, 7 or 30 days. Refreshes every 30 seconds.
- Players can switch off "Share anonymous usage" in Settings. No names or chat are ever sent.
- **Manual test:** play a game, then open Analytics: your visit and game appear. Hover a chart for exact numbers.

#### [~] 4.3 Report a problem
- Report a problem (person icon, game menu, or the error screen) asks what went wrong and sends it with the last
  20 steps (screen opened, options offered, move chosen, how the game answered), a snapshot of the game and the
  device. The player can read what will be sent first. Names are replaced by Seat 1, Seat 2...
- In Analytics → Reports: step-by-step view, status (New/Seen/Done), and "Copy for fixing" (plain text to paste).
- **Manual test:** in a game press Throw, open Menu → Report a problem, write a sentence, Send. It appears in
  Reports with the steps; "Copy for fixing" copies a readable write-up.

#### [~] 4.4 Suggestions
- Suggest an idea (same menus) with a category. Analytics → Suggestions lists them with filters and status.
- **Manual test:** send an idea; it shows in Suggestions; mark it Seen then Done.

## Phase 5: Accounts, profile and Google sign-in (implemented; awaiting manual test)

Setup for Google sign-in (one time, done by the owner):
1. In Google Cloud Console, create an OAuth client of type "Web application". Add the site address as an
   Authorized redirect URI, with a trailing slash (for example `https://vgame.example.com/` and, for testing,
   `http://localhost:5173/`). The app asks Google for the `openid email` scope only.
2. Give the room server the client id (it is public, not a secret): in `server/wrangler.toml` uncomment `[vars]`
   and set `GOOGLE_CLIENT_ID`, or set it in the Cloudflare dashboard. For local testing put
   `GOOGLE_CLIENT_ID=...` in `server/.dev.vars`.
3. Until the client id is set, nothing changes: there is no Google button and no welcome question.

#### [~] 5.1 Guest and welcome
- First visit (and a shared invite link) asks once: Continue with Google, or Continue as guest. Guests play
  everything; their history stays on the device. The choice is remembered.
- **Manual test:** open the site in a private window: the question shows; choose guest; reload: it does not
  come back. Play a game as a guest.

#### [~] 5.2 Google sign-in (email only)
- The sign-in checks Google's signed token on the server (signature, app, expiry, one-time nonce) and keeps
  only the verified email. No name or picture is requested or stored.
- **Manual test:** Continue with Google, pick an account: you return signed in. Log out and sign in again: the
  same account (same profile and history).

#### [~] 5.3 Profile
- Profile: a picture the player chooses (made small in the browser), a display name (other players see it; it
  is not the login name), an optional contact email, the login name, and Google linking. The display name
  fills the first name box when starting a game. "Delete my account" removes the account and its history.
- **Manual test:** add a picture and a display name, Save, refresh: they stay and show on the account button.

#### [~] 5.4 Game history on the account
- Finished games of a signed-in player are saved to the account; games already on the device are added at
  sign-in. History shows "Saved to your account".
- **Manual test:** sign in, finish a game, sign in on another device: the game is in the history there.

#### [~] 5.5 Admin account
- The admin signs in with the username and password (Sign in → Admin login) and has the same Profile. Linking
  Google from the admin profile lets the same Google email open the admin account later.
- `server/.dev.vars` on this computer holds only the salted password hash for local testing. For the live site
  run `npm run admin:setup` and answer y.

#### [~] 5.6 One sign-in page for everyone
- Sign in / Create an account is one page: Google, or a username and password. The admin signs in on the same
  form (no separate admin login). Creating an account asks for a display name, a username (3 to 20 letters,
  numbers, dots or underscores), a password (8 or more characters) and an optional email. The Google button is
  always shown; until the Google client id is set it says "not set up yet".
- On the live site: deploy with the root `wrangler.toml` (it now has the TELEMETRY and ACCOUNTS objects), run
  `npm run admin:setup` (answer y) so the login secrets exist, and set `GOOGLE_CLIENT_ID` for Google.
- **Manual test:** Create an account with a username, log out, sign in again; wrong password is refused; sign in
  as the admin on the same form and open Analytics.

#### [~] 5.7 Report in the game, voice input, platform logo
- Report a problem is a flag icon in the game's top bar (between Home and the live line), only while playing. It
  asks "Tell us briefly what happened", has a microphone to speak in English (browsers with speech recognition),
  and sends the last 20 steps without showing them. It is no longer in the home menus. The crash screen keeps
  its own Report button. Suggest an idea stays in the account menu and the game menu.
- The VGames platform logo is on the About screen under "Chintapikkala Aata" and, very small, at the bottom right
  of the home screen only.
- **Manual test:** in a game tap the flag, tap the microphone and say a sentence in English: it appears in the
  box. Send. Check the logo on About and on Home.

#### [~] 5.8 Corner layout on every phone; Throw replaces React in pass and play
- The four-corner layout (clockwise from the bottom-right: bottom home, left home, top home, right home; right-hand
  boxes right-aligned, left-hand boxes left-aligned) now also applies to shorter phones (480px tall and up), with
  tighter spacing. Phones on their side keep the old side layout.
- Pass and play: there is no React button. Throw sits in that spot on the box of the player whose turn it is
  (the row is always reserved, so boxes never change size). Online play is unchanged (React on your own box,
  Throw beside your home).
- **Manual test:** on a 360x640 phone start a 4-player pass-and-play game: boxes in the four corners as above;
  Throw appears on the current player's box and moves to the next player's box after each turn.

#### [~] 5.9 React pop-up in normal and fullscreen mode
- The React panel is now centred by its own full-screen container, and opens inside the fullscreen element when
  the game is fullscreen (before, it opened in the page body, which fullscreen hides).
- **Manual test (online game, on the tablet and the phone):** tap React in the normal screen: the panel shows in
  the middle; tap outside it: it closes. Go fullscreen, tap React: the panel shows. Send an emoji from each.

## Phase 6: Game clock, player counts and the players list (implemented; awaiting manual test)

#### [~] 6.1 Game clock
- Once a game starts, a small clock at the top centre shows minutes and seconds since the start (00:00). It
  stops when the game ends. Online, every player sees the same time (the server says what time it is). A saved
  pass-and-play game does not count the time it sat closed.
- Each bug report carries the game time on the report and on every step ("game 12:05"), so a problem can be placed
  in the game.
- **Manual test:** start a game: the clock counts up. Report a problem: in Analytics → Reports each step shows the
  game time.

#### [~] 6.2 Registered players and guests in Analytics
- Overview shows **Registered players** (with how many use Google or a username, and how many are new in the
  range), **Guests** (devices that never signed in; one person on two devices counts twice) and **Avg game time**.
- Click **Registered players** (or the Players tab) for the list: name, login, how they sign in, games played,
  total time played, when they joined and last played; search and sort (newest, most games, most time, played
  recently). Click a player for their full game history with each game's time.
- Finished games now record how long they took, for signed-in players' history and for the History screen.
- **Manual test:** create two accounts, finish a game in each, then open Analytics → Players: both are listed with
  games and time; click one to see the games.

#### [~] 6.3 Visits counted once; date filters; total visits on Home
- A refresh of a tab is the same visit: a visit is counted once per tab and once on the server, and the charts
  count each visit once. The admin's own browsing is not counted.
- Analytics: Today, Yesterday, Last 24 hours, 7 days, 30 days, or Pick dates (one day, or From and To). A day or
  two shows hour by hour; longer shows day by day, with days starting at the viewer's midnight.
- The home screen shows "Total visits" (every visit ever counted).
- **Manual test:** open the game and refresh five times: Analytics shows one visit. Open it in a private window:
  two visits, two people. Pick yesterday, today, and a span of dates: the numbers follow.

#### [~] 6.4 Throw button steady and sized to the screen; roomier player boxes
- The online Throw button no longer slides sideways when pressed (the general button press style moved it; it is
  now centred without a transform and a press only dims it).
- The Throw button's size follows the screen: about 144x50 on a small phone, 157x50 on a large phone, up to 240x55
  on a tablet; the pass-and-play Throw (on the player's box) grows from 87x38 to 138x42 the same way.
- Player boxes keep more room from the screen edges (22 to 41px at the sides on phones and tablets) and a little
  more space between their name, counts and Throw.
- **Manual test (online, on the phone):** press and hold Throw: it stays where it is, then the seeds fly. Check the
  boxes have clear space at the left, right and bottom and nothing overlaps.

#### [~] 6.5 Tablet layout and pop-ups in fullscreen
- Tablet (portrait): the board is centred at its full size (an old 920px cap had pushed it off centre), and the
  top player's box keeps clear of the Home and Report buttons, with its name and counts next to the board.
- The Report dialog now opens inside the fullscreen area, like the React panel and the leave-game question, so
  pop-ups show in fullscreen.
- **Manual test (tablet, fullscreen on):** open Report, the Home question and (online) React: each shows.

#### [~] 6.6 Pass and play: Throw beside each home, turned to face the player; red "yet to draw" dot
- In pass and play, Throw sits just beside the home semicircle of the player whose turn it is, turned to face
  them: upright for the bottom player, upside down for the top player, turned left for the left player and right
  for the right player (the device lies between the players). The player boxes are shorter again and start
  close to the board.
- Rule (unchanged, now visible): until every one of a player's 7 coins has come out of home at least once, a power
  number draws coins by itself and cannot move a running coin. A **red dot** by the player's home shows that some
  coins have never come out; it disappears once every coin has been drawn (one by one or together). A coin that
  is killed and goes home again does not bring the dot back. After that the player chooses: draw, or move.
- **Manual test:** start a 4-player pass-and-play game: each player's Throw appears by their own home, facing
  them. Red dots show at all four homes; a player's dot goes when their 7th coin has come out.

#### [~] 6.7 Phone clean-up: menus, icons, throw numbers, password eye
- Home (phone): Rules is an icon. The burger menu holds Sign in (or Profile / Analytics for the admin / Log out),
  Suggest an idea, Board and routes and About; the separate person icon is only on wide screens. Tapping outside
  closes the menu.
- Game: the top icons (Home, Sound, Fullscreen, three dots, the idea bulb) are plain icons with no circle, each a
  40px square tap area. The Report flag became a Sound on/off icon. The three-dots menu holds Report a problem,
  Suggest an idea and the Log (Home, New game and Sound are gone from it), opens on a tap and closes on a tap
  outside.
- Throw numbers shrink to fit beside the home, show "+N" for earlier ones in a very long run, and stay on screen and
  off the board. The red "yet to draw" dot now sits next to the player's name in their box.
- Sign in and Create account password boxes have a show/hide eye.
- **Manual test (phone):** open the burger menu on Home and the three-dots menu in a game: tap outside to close.
  Toggle the sound icon. Type a password and tap the eye.

#### [~] 6.8 Menus with icons, messages, game settings, red dot beside the home
- Every menu entry has an icon and a name. Log out is always the last entry. Only one menu is open at a time (opening
  the person menu closes the burger menu, and the other way round).
- A short message tells what happened: "Signed in as ...", "Signed in with Google", "You are signed out", "Google
  linked", "Your account was deleted".
- The three-dots menu in a game: Report a problem, Suggest an idea, Settings (theme, game sounds, vibration, changed
  right there) and Game log (shown only when tapped).
- The red "yet to draw" dot is back beside each home (the mirror of the gold dot), outside the grid; none is in a
  player box.
- **Manual test:** sign in and out and watch the messages; open the person menu then the burger menu (only one
  stays open); in a game open Settings, change the theme, close; open Game log.

#### [~] 6.9 Centre walk, no-move check, and the 5-second timer
- A coin going into the centre now walks every box on the way, including the box just before the centre, instead of
  stopping at C3 and jumping. The route and the counting are unchanged (the confirmed route: E3, E4, E5, D5, C5, C4,
  C3, D3, then the centre).
- Numbers bigger than any coin can use (one coin or several, power or normal) are cancelled by themselves with
  "no move"; tests cover several coins near the centre.
- The waiting timers (auto-throw, and the optional move timer) now start after 5 seconds: the bar appears after 5
  seconds of waiting and then runs down.
- **Manual test:** bring a coin into the centre and watch it pass D3. Leave the Throw button alone: nothing happens
  for 5 seconds, then the bar appears and runs down.

#### [~] 7.0 Rename to Ashta Chamma
- The game is now called **Ashta Chamma** (Telugu: అష్టాచెమ్మా) in the tab title, Home, About, board label and share
  image. The Cloudflare Worker is named `ashtachamma` in both `wrangler.toml` files (no "-api": one Worker serves the
  game and `/api/*`). Saved-data keys (`chintapikkala.*`) are kept so players do not lose saved games or sign-in.
- **Manual test:** open the app: the tab, Home and About show Ashta Chamma; share a result and check the image title.
