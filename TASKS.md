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
| G2 | **Answered.** Score = number of cream faces: 0→14, 1→11, 2→2, 3→3, 4→4, 5→5, 6→6, 7→7. 14 is a power throw that draws 3. **Open:** draw counts of 5, 6, 7 (assumed 1 each). 12 cannot be thrown. | Task 1B.3 |
| G3 | Throw values confirmed: normal 2, 3, 4; power 5, 6, 7, 11, 14 (random, uniform placeholder). Power throws draw coins onto the start cell or move coins. 11 draws 2 (confirmed). **Open:** how many coins 5, 6 and 7 draw (assumed 1 each); extra turns. **New gap:** with no throw of 1, a coin on C4 can never reach C3, so a player with a coin stuck there can never win (see simulation stalls). | Task 1B.5 and 1B.8 |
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

#### [~] 7.1 Box numbers in reports, and fit to the visible page
- Every step and snapshot in a bug report now says where each coin is: its box (like D5) and step number, "home" or
  "centre", plus a box-by-box list of who stands where.
- The page height follows the visible area between the browser's bars (dvh), so nothing hides behind them.
- **Manual test:** play a few moves, open Report a problem, send it, and check the report in Admin shows the coin
  boxes. On a phone and tablet, open the game in the browser (bars showing): the whole screen is visible, and the
  bottom player and Throw button are not cut off.

#### [~] 7.2 Finer graphs, emails, per-player analytics, who raised a report
- Analytics: choose the graph detail (Auto, 1 min, 5 min, 15 min, Hour, Day); a new "Time spent playing" graph and a
  "Time played" total. Very fine steps over a long range are made coarser automatically (at most about 1500 points).
- Creating an account with a username now needs an email address (Google accounts already have one). We keep it only
  to reach the player; the form says so. A password account cannot remove its only email.
- Play time is counted per signed-in player while a game is on screen (a hidden tab does not count). The server works
  out who it is from the login token; the app never sends who it is.
- Reports and suggestions show who raised them: the login name (username or Google email), or a "Guest user" tag.
- Players list shows email, play time and last seen. Opening a player shows time played, games, visits, last seen,
  a 30-day graph, their reports and suggestions, and their game history.
- Not done: sending an email or push notification after Google sign-in (needs a mail service). The sign-in message
  inside the app now names the email.
- **Manual test (after deploy):** create an account without an email (blocked), then with one. Play a game for a
  minute, send a report and a suggestion, then sign out and send another as a guest. In Admin: Reports show your
  login name and "Guest user"; Players shows your email and about a minute of play; open your row to see the detail.
  In Overview, pick "1 min" and see the graph change.

#### [~] 7.3 The owner's devices are not visitors
- When the owner (admin) signs in on a device, that device is remembered as the owner's. From then on its visits, its
  device and its screens are left out of People, Visits, Guests, Devices and the home "Total visits" (what it added
  earlier is taken back once). Its games, game time and play time still count in the analytics.
- Not by IP address: people on the same wifi would be hidden too.
- **Manual test (after deploy):** note People, Visits and the home Total visits. Sign in as admin on a device, play a
  game for a minute, sign out, open the game again as a guest. People and Visits do not go up (the first sign-in on a
  device that was already counted lowers them by one). Games started and Time played include your game.

#### [~] 7.4 Home tidy, sound timing, revenge kill, badges
- Home: "How to play" now appears once, at the bottom (the desktop top-bar copy is gone).
- The seeds clatter is timed to when the seeds hit the ground (about 1.8 s after the throw), not when the result shows.
  The shadows under the seeds in the air are removed, so the seeds look sharp.
- The kill sound plays when the killer's coin has reached the cell, not while it is still walking.
- Revenge kill: the game keeps a kill matrix (who killed whose coins). A kill is a revenge kill when the victim has
  killed more of the killer's coins than the killer has killed of theirs. It shows the word "Revenge!" and plays a
  falling "faaah" (made with the browser's audio; no sound file). This is a label for sound and badges only: no rule.
- Badges (recognition only, no effect on play): First to draw, First kill, First into the pivot, First to the centre
  (one player each per game) and Revenge (once per player). A message appears when one is earned. The game-over screen
  shows how many the winner earned and a star for each badge; hover (computer) or tap (phone) a star for the reason.
- **Manual test:** play a game: listen that the clatter comes as the seeds land. Make a kill: the sound comes when your
  coin lands. Get killed, then kill back: "Revenge!" and the long sound. Finish a game and check the stars and notes.

#### [~] 7.5 Voice clips
- The clips in `assets/audio clips` are in the game. They play on their own: a kill (Fahhhh), a double kill (Sairam
  sairam), a triple or longer kill streak (Thaggedhe Le), a revenge kill (Sukhibava, instead of the other kill clip) and
  the first coin to the centre in the game (Party leda pushpa; later coins keep the chime). The clip starts when the
  killer's coin lands on the cell.
- A new speaker icon beside React (online games, like React) opens a list of the other ten clips. Picking one closes the
  list, plays it for everyone at the table (louder from the left or right side of the speaker), and shows the clip's name
  with a speaker on the speaker's own name card for a few seconds. The game carries on.
- Sound off in Settings silences the clips too. Four or more kills in a row also use the triple-kill clip (my choice).
- **Manual test:** online with two devices: tap the speaker icon, pick a clip: both hear it and both see the name on the
  sender's card. Make a kill, a double kill (two kills in one turn), a revenge kill, and bring the first coin to the
  centre: each plays its clip.

#### [~] 7.6 Even voice-clip levels
- Every clip is played at its own measured volume so they all sound equally loud (about -22 LUFS, a calm speaking level),
  with a safety limiter. Before: Fahhhh was at -2.9 LUFS (nearly full scale), Manchodivi at -25.6 LUFS. The sound files
  are untouched; the levels are in `src/audio/clips.ts`.
- **Manual test:** trigger every clip (kill, double kill, triple kill, revenge, first to the centre, and the ten from the
  speaker list): none should be louder or quieter than the others.

#### [~] 7.7 Smooth start and end of voice clips (the fade out was lengthened later: see 7.9)
- Each clip fades in and out, but only over the quiet part at that end of the recording (more than 26 dB below the voice),
  so no word is dimmed. Clips that start on the first syllable or stop right after the last get only a few milliseconds
  (enough to remove the click). A clip cut by a newer one fades out in 60 ms. Values are in `src/audio/clips.ts`.
- **Manual test:** play each clip (kill, double, triple, revenge, first to centre, and the speaker list): no click at the
  start or end, and the first and last words are fully heard.

#### [~] 7.8 Online Throw button beside the player's home (phone and tablet)
- In an online game on a phone or tablet, the Throw button now sits beside the player's own home, the same place and
  size as in pass and play, instead of the bottom-centre dock. Computers keep their place beside the home; a phone
  on its side (very short screen) keeps the corner button.
- **Manual test:** online on a phone and a tablet: on your turn, Throw appears beside your home on the home row, close to
  the thumb, and does not cover the throw numbers or the board edge. Pressing it throws.

#### [~] 7.9 A clear fade out on every voice clip
- Every clip now ends with a 0.3 second fade out (at most a third of a very short clip), even if it dims the last
  syllable a little: an abrupt end sounded bad. A clip cut by a newer one fades over 0.25 s while the new one starts.
  The fade in is unchanged (short, so the first word stays whole).
- **Manual test:** play several clips, and pick one clip right after another: every ending is smooth, with no cut.

#### [~] 7.10 Fix: a queued number was cancelled before another number could make it usable
- Bug report #2: with every coin at home, a 5 then a 4 were thrown. The game cancelled the 4 ("no move") before the
  5 had drawn a coin, so the 4 was lost even though it could move the newly drawn coin. Now a number with no move is
  kept while using the other queued numbers could make it usable, and is cancelled only when nothing can ever use it.
- **Manual test:** get every coin back home (or use test throws), throw a 5 then a 4: the 5 draws a coin and the 4 moves
  it. A lone 4 with every coin at home is still cancelled at once.

#### [~] 7.11 No bonus throw for a power number that cannot be used
- A power number now gives "throw again" only if it can be used somewhere: by a coin now, or after using the other
  numbers already waiting (see 7.10). Otherwise it is cancelled ("has no move") and the turn passes on, with no bonus.
  This works for every number, power or normal, and every position, not just a 5 and a 4.
- Replaces the earlier behaviour (a cancelled power number still gave an extra throw); the tests were changed to match.
- **Manual test:** bring your last coins to 4 boxes from the centre with nothing at home, then throw a 5, 6, 7, 11 or 14:
  it is cancelled and the turn passes with no extra throw. With a coin still at home, a 5 or 6 still draws it and gives
  the bonus throw.

#### [~] 7.12 Every screen has its own web address
- Each page now has its own address: /setup, /team-up, /team-up/choose, /team-up/online, /online, /board, /history,
  /rules, /about, /how-to-play, /practice, /login, /admin, /profile, /settings, /game. Refreshing, opening a link and
  the browser's Back and Forward buttons stay on (or return to) that page. Previously every refresh went home.
- /game resumes the saved pass-and-play game (home if there is none). An online lobby or game keeps its room code in
  the address (/online?room=CODE, /game?room=CODE), so a refresh rejoins it. Old invite links (/?room=CODE) still work.
  Unknown addresses open home.
- The Worker returns the game's page for page addresses (files and /api/* are untouched), and the build now uses an
  absolute base ("/") so nested addresses find their files.
- **Manual test (after deploy):** open the live site, go to Settings, Rules, About and others: refresh each: it stays.
  Press Back and Forward. Refresh in a game. Open https://your-site/rules directly in a new tab.

#### [~] 7.13 Admin manages emojis, phrases and voice clips; players keep favourites
- Admin dashboard has a new **Reactions** tab: add an emoji, add a quick phrase, upload a voice clip (mp3, m4a, wav, ogg; up
  to 20 seconds and 600 KB; its volume is set automatically to match the others). Any item, built-in or added, can be taken
  out of the list ("Shown / Hidden", reversible); items the admin added can also be deleted. The five clips that play on
  their own are not in this list.
- Players see the current list in React and the speaker button. The room server only accepts reactions from the current list
  (a hidden item cannot be sent).
- Signed-in players can star up to 5 emojis, 5 phrases and 5 voice clips. Their favourites are listed first in each panel,
  then the whole list with a star on each. Guests see the list without stars. Favourites are kept on the account.
- Needs a deploy: a new storage object (Catalog) is created by the migration in `wrangler.toml` (tag v3).
- **Manual test (after deploy):** admin: Analytics > Reactions: add an emoji, a phrase, and upload a clip; hide a built-in
  emoji. Two devices online: the new items appear in React / the speaker list; the hidden one is gone. Signed in: star a few
  (a sixth is refused), reopen: favourites come first. Send a custom emoji, phrase and clip: the other player sees/hears them.

#### [~] 7.14 No automatic voice clips: game sound effects instead, and every clip is a normal reaction
- The automatic voice clips are gone, and so is the admin's "Automatic game sounds" assignment. All 15 recorded clips
  (including Fahhhh, Sairam sairam, Thaggedhe Le, Sukhibava and Party leda pushpa) are ordinary voice reactions in the
  speaker list, available to every player (and to favourite).
- The game now makes its own sound effects: a single kill, a double kill, a triple (or longer) kill streak, a revenge
  kill and the first coin to the centre of the game (a level-up fanfare; later coins keep the chime). They use the
  browser's audio, so they need no files.
- **Manual test:** play: every kill makes a game-style hit, a double kill two hits, a triple kill three hits with a
  sparkle, a revenge a heavy boom; the first coin to the centre plays a fanfare. No voice clip plays by itself. Open the
  speaker list: all 15 clips are there. In Reactions (admin) the old "Automatic game sounds" box is gone.

## Phase 8: Friends, profile card, block and report, presence, challenges (in progress)

Decisions (from the owner): the card shows coins, games played, games won. Guests are not tappable. Block is **light**
(ends the friendship, stops friend requests, coin gifts and coin asks both ways; the blocked player is not told; it does NOT
keep two players out of the same room). Friends' status is visible to friends only, with an "Appear offline" switch.

#### [~] 8.1 Server: block, report, profile card, game stats (no screen yet)
- New `server/src/social.ts` (block, unblock, blocked list, report with reasons cheating/abuse/spam/other and 5 per day,
  profile card, per-account games played / won). Friend requests, coin gifts and coin asks are refused between blocked players;
  a blocker is hidden from the blocked player's search and card. New routes: `/api/friends/block`, `/unblock`, `/blocked`,
  `/report`, `/profile?username=`. Reports are stored in the Accounts object (admin list comes later).
- Not wired yet: counting a finished game (needs the account of each seat, 8.2).
- **Manual test:** none in the browser yet; `npm test` covers it (server/src/social.test.ts).

#### [~] 8.2 Tap an opponent's name: profile card with Add friend, Block, Report
- The room remembers each signed-in player's account and sends the username of each seat; a finished online game adds to
  played / won (once). In an online game, a signed-in viewer can tap a signed-in opponent's name to open a small card:
  coins, games played, games won, with Add friend (or Accept), Block (asks first) / Unblock, and Report (cheating, abuse,
  spam, other). Guests' names are plain text; a guest viewer sees no cards. Not available in Team Up rooms.
- Needs the Worker deployed (new routes, new tables). Games played before this change are not counted.
- **Manual test (two accounts, online room):** A and B join one room. Each taps the other's name: the card shows coins, 0
  games, 0 won. A taps Add friend: B opens A's card and sees Accept; accept, both show Friends. Block asks first, then
  both lose the friendship and A cannot send B a request. Report: pick a reason, a thank-you shows. Finish a game: the
  winner's card shows 1 played, 1 won, the other 1 played, 0 won. Join as a guest: names are not tappable.

#### [~] 8.3 Friends list with status (online, playing, in a lobby) and "Appear offline"
- A signed-in player's game sends a status every 20 seconds: online (anywhere in the app), in a lobby, or playing (any game).
  The server keeps it in memory; no beat for 45 seconds means offline. The friends list shows a coloured dot and the status
  for each friend (green online, gold lobby, blue playing, grey offline), friends who are in the game first, and an
  "N online" count. New **Friends** button on the home screen (next to the coins), with the online count and a number for
  requests waiting. Settings, Privacy: **Appear offline to friends** (you still play normally; friends see you as offline).
- Needs the Worker deployed (new route `/api/friends/beat`).
- **Manual test (two accounts, two browsers, friends already):** A signs in and opens Friends: B shows grey, Offline. B opens
  the game: within 20 seconds A's list shows B green, Online. B starts a pass-and-play game: blue, Playing. B opens an online
  lobby: gold, In a lobby. B turns on Appear offline: A sees Offline. B closes the tab: Offline after about a minute.

#### [~] 8.4 Challenge a friend: invite from the room lobby, notification with Join
- In an online lobby a signed-in player has **Invite friends**: the list shows each friend's status; those who are online
  (not in a game) have an Invite button. The friend sees, on any screen except a game in progress, "NAME is challenging you.
  Join their room?" with **Join** (goes straight into the room; leaves a lobby they were in) and **Not now**. An invitation
  lasts 2 minutes. Only friends, never across a block. If the room is full, closed or needs more coins than they have, the
  usual message shows.
- The invitation travels on the status report, which is now every 8 seconds, so it arrives within about 8 seconds (not
  instantly). A live connection can replace this later if that feels slow.
- Needs the Worker deployed (new routes `/api/friends/invite`, `/invite/answer`).

#### [~] 8.5 Translations, language in a game, and a default language on the profile
- Telugu and Hindi text added for every player-facing string (friends, coins and bets, settings, challenge pop-up, profile
  card, status words). Admin screens stay English. A test checks every translation keeps the same {holes} as the English.
- In a game: Menu, Settings, **Language** (English, Telugu, Hindi): the whole game changes at once as a preview; Save keeps
  it, Cancel puts it back.
- Profile: **Default language** (Same as this device, English, Telugu, Hindi), saved on the account. It is applied every
  time that player signs in (on any device), and when they change it. After that, the device's own language setting still
  works as before.
- **Manual test:** sign in, Profile, Default language: Telugu, Save: the game turns Telugu. Sign out, set the device to
  English, sign in again: Telugu. Start an online game, Menu, Settings, Language: Hindi, Save: the game is in Hindi.

#### [~] 8.6 Top-bar identity (coins + avatar) and layout polish
- Every screen with a top bar now shows the coin count and the profile avatar at the top right, on phone, tablet and
  desktop. Signed-in players see their avatar; guests see a "G" and a random name (e.g. "Tiger 482", kept on the device)
  in the menu, with the default coins. Tapping the coins opens the coins dialog.
- Play online: the title sits next to the back button; the coin pill is no longer inside the card.
- **Manual test:** as a guest, open Home, Play online, Settings, Rules on a phone: coins and "G" are top right on each,
  nothing overlaps, and "Play online" sits beside the back arrow. Sign in: your avatar replaces the "G". Check a tablet
  and a desktop window the same way.

#### [~] 8.7 Friends icon in the top bar; account moves into the phone menu
- The big Friends button on the home screen is gone. A Friends icon sits in the top bar of every screen, next to the
  coins (guests too: it takes them to sign in). It fades in and out softly while any friend is online or playing; a red number shows
  requests waiting for you.
- Tap it: friends who are in the game come first ("Online now", with Online / In a lobby / Playing), then "Offline" with
  "Last seen 5 min ago" (kept on the server; a player who chose "Appear offline" shows no last seen).
- Phones: the avatar is no longer in the bar. Profile, Suggest an idea and Log out are back in the burger menu. Coins and
  the Friends icon stay on the bar. Tablets and desktops keep the avatar.
- **Manual test:** sign in on two devices and make them friends. On a phone and a tablet, the Friends icon shows beside the
  coins on Home, Play online and Settings, and pulses while the friend is online. Tap it: the friend is under Online now.
  Close the friend's tab and wait a minute: they move to Offline with "Last seen". On a phone open the burger menu:
  Profile and Log out are there.

#### [~] 8.8 Funny win banner and share picture, and XP with levels
- **Win banner:** a bouncing trophy, "And the seeds go to…", a shimmering winner name, a funny one-liner for the winner
  (it depends on how they won: many kills, no kills, no coin lost) and a kind tease for the last place. Seeds and
  sparkles fall with the confetti. **Share picture:** the same trophy, quip and tease, each player's XP, and
  "Think you can beat me? Play Ashta Chamma".
- **XP and levels:** every signed-in player starts at level 1; every 50 XP is one level. XP is earned in **online** games
  only (pass and play and bot games give none, so it cannot be farmed) and never goes down. Examples: win +20, 2nd +12,
  3rd +8, 4th +4, finishing a game +3, each kill +3 (up to 10), hat-trick of 3+ kills +8, each coin home in the centre +4,
  revenge +6, first draw/kill/pivot/centre +2/+4/+3/+5, escaped every kill (no coin lost while others made 2+ kills) +10,
  power throws +1 each (up to 6). All numbers are in one table, `XP_RULES` in `src/game/xp.ts`.
- Every level reached pays **500 coins** (paid by the server, once per level; the banner shows it with the Level up).
- Online, the game-over banner shows "+N XP" beside every signed-in player. Your own panel shows the total, a level bar
  that fills, "Level up!" and the list of what earned it. Your level and bar are on your Profile; other players' level is
  on their profile card (tap their name).
- **Manual test:** two signed-in players play an online game to the end: both see "+N XP" next to both names; the winner's
  XP is highest; your panel lists what you earned; the Profile shows the new XP. Play enough games to cross 50 XP: "Level
  up!" shows. Tap Share: the picture shows the trophy, the funny line and XP. Pass and play shows the new banner with no XP.

#### [~] 8.9 Admin sees every signed-in player as a friend
- The admin's Friends list is automatic: every signed-in player is in it (Online now first, then Offline with last seen),
  with no request to send or accept. Players never see the admin in their lists. Coins can be sent from the row. The
  admin has unlimited coins, so there is no Borrow for the admin.
- **Manual test:** sign in as admin, tap the Friends icon: all players are listed with online status; Send coins to one
  and check that player's balance. Sign in as that player: the admin is not in their friends list.

#### [~] 8.10 XP ring on the picture, level number, and the opponent tooltip
- The picture is wrapped in a round ring that fills as the player goes through the current level (0 to 50 XP). In the top
  bar (tablet and desktop) there is also a small level number on the picture; on phones the picture is in the menu, so the
  level number sits on the menu button. The Profile shows the big picture with the ring (no number), and the level bar
  and "73 XP · 27 to level 3" under it.
- In a game, tapping an opponent's name opens a small tooltip beside it (level only, no XP; coins, games played and won, Add friend,
  Block, Report). Nothing is dimmed or blurred, the game stays playable, and a tap anywhere else (or Esc) closes it.
- **Manual test:** sign in, look at the top bar: ring and level number. Open Profile: ring and level bar. Play online,
  tap the opponent's name: a tooltip next to the name, no blur; tap the board: it closes and the tap still works.

#### [~] 8.11 Admin card grids, themes in fullscreen, friends and coins rules, home coins, visit counter
- **Admin lists** (reports, suggestions, players): each item is a card 280 to 420px wide, and cards wrap across the screen.
  An opened report takes the full row.
- **Fullscreen themes:** only the fullscreen element is drawn in fullscreen, so the Doomsday site theme's backdrop and moving
  effects (embers, lightning, mask) were missing. The game screen now carries them itself when fullscreen.
- **Friends:** a friend shows in the list whether online or offline (online first, then last seen). The admin sees every
  player; tapping Add friend (in the list or in search) makes the admin appear as "Admin" in that player's list, with no
  accept step. Players cannot see the admin until then.
- **Coins:** tapping your coins shows Send coins and Borrow coins (not for the admin or guests). Sending needs more than 500
  coins (checked on the server too), so a new account with 500 cannot send yet.
- **Home:** the coins wander along the chalk lines (never diagonally, never off the grid). Move the mouse over the grid
  (or tap it on a phone or tablet) and they walk there slowly along the lines. The first to arrive wins ("Red wins!"),
  then they scatter away fast and go back to wandering. Nothing happens while a pop-up or menu is open, or on a button.
- **Total visits** rolls up like an odometer.
- **Manual test:** open Reports and Suggestions on a phone, tablet and desktop: cards wrap. Turn on a site theme as admin,
  go fullscreen in a game: the theme backdrop stays. As admin Add friend a player, then sign in as them: Admin is in their
  list. As a player with 500 coins, Send coins is disabled. Home: move the mouse over the grid; tap the grid on a phone.

#### [~] 8.12 XP while playing (online games only), floating +XP at the name
- **XP is for online games only.** Bot and pass-and-play games give no XP, no floating numbers and no XP on the result card.
- **Floating XP:** in an online game, "+3 XP" (just the number) floats up beside the name of a signed-in player when they earn XP
  (kill, centre coin, power throw, badge).
- **Result card:** online, signed-in players see their XP total, the level bar and level-up coins.
- **Name card:** it no longer closes when the phone browser bar resizes the screen.
- **Manual test:** two signed-in players in an online game: kill a coin, "+3 XP" floats by the name. Finish: XP and the level bar
  show on the card. Play a bot game: no XP anywhere. Tap an opponent's name online: the small card stays open.

#### [~] 8.13 Voice messages in online chat (hold to record, 10 seconds, like Snapchat)
- **Send:** in an online game the microphone button sits beside the chat icon (bottom left), outside the message box, so it works
  straight from the game screen. Press and hold it to record (a timer, level bars and a ring that fills up to 10 s show), let go to
  send, slide up to cancel. A tap shorter than half a second is
  thrown away. At 10 s it stops and sends by itself. Keyboard: Enter or Space starts, again sends, Escape cancels.
- **Receive:** everyone else in the room hears it at once, by itself. The bubble has no play or pause button (only a mic badge,
  bars that fill and the length), so it cannot be stopped or replayed. One note plays at a time. Nothing is stored on the server, like text chat.
- **Plays by itself, then clears:** a voice note from another player plays on its own (after a short two-note chime, so it never
  sounds like a voice reaction), one at a time. One second after it has finished it is gone: the bubble, the audio and its
  address are released and nothing is kept. Your own note only shows for 2.5 s. Sound off: it does not play by itself (tap play).
- **Typing and speaking:** the others see "Sam is typing…" (while you type), "Sam is speaking…" (while you hold the mic)
  with animated dots (no "reacting" line). They fade a few seconds after you stop.
- **Light on the device:** the microphone and the meter are closed the moment you let go, notes are 24 kbit/s mono (about 30 KB
  for 10 s), and the server accepts only short, small audio from joined players, one note every 1.5 s.
- **Manual test:** two phones (and a computer) in one online room. Hold the mic 3 s: the other player sees the bubble and hears
  it. Slide left while holding: nothing is sent. Hold for 10 s: it sends by itself. Deny the microphone: a clear message shows.
  Needs https (or localhost) for the microphone.
- **Fade out, no replay:** a played note fades out (the voice fades over its last half second, the bubble fades for one second) and is
  gone. It never plays past 10 s and cannot be replayed.
- **Sound off:** the mic and the voice-reaction button look disabled. Tapping either shows "Sound is off. Turn on sound…" instead of
  recording or opening the list. Turn Sound on and both work again.

#### [~] 8.14 One voice at a time (reactions and voice messages) and "left the game" with an invite button
- **One voice at a time:** voice reactions and voice messages share one line. A new one never cuts the one playing: it waits until
  that has finished (a voice message still gets its chime first). If more than 5 are waiting the oldest are dropped. The admin's
  preview button still plays at once.
- **A player left:** when a player leaves on purpose, the others see on that player's card "<name> left the game" straight away, with
  an **Invite others** button (opens the share sheet, or copies the room link). A dropped connection still shows "reconnecting"
  for 30 s first, then the same notice.
- **Manual test:** three or more people in a room: two send voice reactions or voice messages together: they play one after the
  other. One player taps Home and confirms: the others see "left the game" and the Invite others button at once.

#### [~] 8.15 Menu button shows your picture when signed in; XP checked on phones
- **Menu button:** signed in, the three-line menu button (phone) and the round account button (desktop) show your own picture in its
  XP ring with your level. As a guest, or not signed in, they show the three lines, with no "G" logo.
- **XP on phones:** the floating "+N XP" at the player name stays inside the screen on a 390×844 phone; the end card shows XP,
  level bar and level-up coins.
- **Manual test:** on a phone: sign in, the top-right button is your picture with the level; open it, the menu works. Sign out or
  continue as guest: it is the three lines. Finish an online game and watch +XP at your name and on the result card.

#### [~] 8.16 A guest can join an account room (plays for fun)
- A guest may now join a room created by a signed-in player. The guest puts in no coins, wins no coins and earns no XP; the pot is
  shared only among the signed-in players who paid, and XP goes to the signed-in seats only. A guest room is still guests only.
- **Manual test:** a signed-in player creates a room (bet 50); on another device, as a guest, join with the code: the join note says
  you play for fun. Play to the end: only the signed-in player sees +XP and coins; the guest sees no XP. If the guest wins, the
  signed-in player gets the pot back (no coins are lost).

#### [~] 8.17 Version number
- The version is in `package.json` (`version`); bump it with every fix or feature (0.19.3 now). It shows as a very light "V0.2.1" at the
  bottom right of the Home and About screens, and at the foot of every menu (home, top bar, account menu).
- **Manual test:** open Home: "V0.2.1" faint at the bottom right. Open About: the same. Open the menu (phone burger or desktop
  account button): the last line is "V0.2.1". After the next change, bump the number and check it updates.

#### [~] 8.18 "New version available" bar
- The server answers `GET /api/version` with the deployed version. The page checks it on start, when it comes back to the front, and
  every 5 minutes. If the server is newer than the page, a small bar says "A new version (Vx) is available" with a **Reload** button.
- **Manual test:** open the game on a phone; bump `version` in `package.json` and redeploy; bring the old tab back to the front (or
  wait up to 5 minutes): the bar appears; Reload loads the new page and the bar is gone, and Home shows the new V number.

#### [~] 8.19 The mic button is always shown (v0.2.1)
- The voice mic was hidden on browsers that cannot record (or on a page that is not https). It now always sits beside the chat
  button; where recording is not possible, tapping it says why.
- **Manual test:** open an online game on a phone: the mic is beside the chat circle. Hold it to record (needs the microphone
  permission); on a browser that cannot record, tapping it shows a message instead.

#### [~] 8.20 Mic icon visible on the gold theme (v0.2.2)
- On the gold palette the mic icon was dark brown on the dark circle, so only the circle showed. It now uses the accent colour like
  the chat icon, and is a little larger.
- **Manual test:** with the gold look on, open an online game: the mic circle shows a clear mic. Hold it: the circle turns red.

#### [~] 8.21 Coins ease in and ease out (v0.3.0)
- A coin's walk starts slowly, speeds up in the middle and slows down as it arrives (also for a coin walking home after a kill).
  A one-cell move is unchanged.
- **Manual test:** move a coin a long way (4 or more cells): it eases away from its cell, runs quicker through the middle and settles
  gently on its final cell. Turn Animations off in Settings: the coin jumps straight there as before.

#### [~] 8.22 Realistic throwing seeds (v0.3.1)
- The seven seeds that are tossed on a throw (not the coins on the board) look more like real polished tamarind seeds: a visible
  thick edge, richer mahogany shading, fine speckles and the raised oval ring on the dark face, a small scar where the seed joined its
  pod, and a rubbed cream face with a worn brown edge and grain. A long soft highlight and a bright dot give the gloss.
- **Manual test:** throw: the seeds fly, flip and land; the cream and dark faces both look like real seeds, also when they narrow edge-on
  while turning and in the tray at the top right. The coins on the board are unchanged.

#### [~] 8.23 Pass and play: coin numbers face their player (v0.3.2)
- With two or more people sharing the device, the number on each coin is turned to face the player who owns it: upside down for the
  player across the table, on its side for the players at the sides. The Throw button and the throw numbers were already turned
  per player. Games against bots (one person) are unchanged: all numbers stay upright.
- **Manual test:** Pass and play with 4 people: each player's coins show their numbers facing that player; the Throw button and the
  throw numbers appear beside the thrower's home, turned to face them, as for Player 1 at the bottom.

#### [~] 8.24 XP and profile card for every signed-in player; no name step when creating a room (v0.4.0)
- **Cause found:** the room only counted a player as signed in if they had a username. A player who signed in with Google has none,
  so the room treated them as a guest: no XP, no XP bubble, no result-card XP, and no profile card on their name. The room now knows
  every signed-in player by account id when there is no username. The profile card also opens for them (it shows stats, not the
  Add friend button, which needs a username).
- **Creating a room:** there is no name step. A signed-in player plays under their account name, a guest under their random name
  (like "Tiger 482"). Someone joining with a link or code still sees the name box, filled in, and can change it.
- **Manual test:** (1) sign in with Google on two devices, create a room on one and join with the other: float "+N XP" at the names
  during play, XP next to each name on the result card, your level bar at the bottom, and tapping the opponent's name opens the card.
  (2) Online, Create a room: after the number of players (and the bet) you land in the lobby straight away, with no name page.
  (3) Open a room link as a guest: you are asked for a name, with a random one filled in.

#### [~] 8.25 Owner no longer logged out by a profile tap; no pointless last throws (v0.4.1)
- **Profile tap:** when the owner (admin) account tapped a player's name, the server answered 401 and the page treated it as a
  logged-out session ("Please sign in again"). The owner can now open the profile card (stats; friend add works), and a signed-in
  owner on a player-only page gets 403, which never logs anyone out.
- **Last throws:** a power number gives an extra throw only if some order of the queued numbers does not already bring the player's last
  coins into the centre. E.g. one coin 16 boxes away: 11 then 5 finish it, so after the 5 there is no further throw.
- **Manual test:** as the admin, join an online game and tap the opponent's name: the card opens, you stay signed in. Play a game down
  to one coin 16 boxes from the centre (use the test throws): 11 gives another throw, then 5 ends the throwing and the coin walks home.

#### [~] 8.26 A turn whose numbers cannot all be used is cancelled (v0.4.2)
- When the throwing ends (after power numbers), the game checks all your coins: can some order of moves use EVERY queued number? If
  yes, play goes on as usual. If not (a number would be left over whatever you do), the whole turn is cancelled: no coin moves and the
  next player throws. The log says "<name>'s throws 5, 4 cannot all be used, so the whole turn is cancelled."
- Together with 8.25: a power number gives an extra throw only if the queued numbers do not already finish all your coins.
- **Manual test:** (test throws on) a player whose last coin is 8 boxes from the centre: throw 5 (throws again), then 4: nothing
  moves and it is the next player's turn. With 5 then 3 instead, both are played and the coin finishes.

#### [~] 8.27 Opening a room link or reloading: no name page when signed in; lighter checks (v0.4.3)
- **Signed in:** opening a room link (or reloading in a room) joins at once under your account name: no name box. If the room is a
  guest room, or you lack the coins, the form shows why. **Guest:** the form shows a random name already filled in, plus **Sign in to
  play with your account name**; after signing in you come back to that room and join with your account name.
- **Reload in a lobby:** a seat freed while the page was away is taken again under your own name (it used to come back as "Player 2").
- **Lighter:** the "can every number be used" checks search fewer positions before giving up (they never cancel a turn on a guess), and
  a voice message is passed on to the other players before the room saves its activity time, so it arrives sooner.
- **Manual test:** (1) Signed in, open a room link in a new tab: you land in the lobby with your account name, no name box. (2) Reload in
  the lobby: still your name. (3) As a guest open a link: random name filled in; tap Sign in, sign in: you join that room. (4) Send a
  voice message: it still arrives and plays for the others.

#### [~] 8.28 Stay signed in while playing; Sign in button on Home for guests (v0.4.4)
- **Why people were signed out:** a login token runs out (12 hours for the admin, 30 days for a player), and the page dropped it
  silently. Now, once less than half of a token's life is left, the page quietly gets a fresh one (on opening the game, when you come
  back to the tab, and every 20 minutes). Anyone who keeps using the game stays signed in. If you were away so long that it ran out,
  a message says "Your sign-in ran out. Sign in again to carry on." (A refused token, for example after the server's secret was
  changed, still signs you out.)
- **Home:** a guest sees a **Sign in** button right next to **Pass and play**. Signed-in players do not see it.
- **Manual test:** as a guest, Home shows Pass and play and Sign in side by side (also on a phone); Sign in opens the sign-in page. After
  signing in the button is gone.

#### [~] 8.29 Cleaner update notice; only signed-in players create rooms; levels and top players in Analytics (v0.5.0)
- **Update notice:** a small card at the top: icon, "Update available", "Version Vx is ready. Reload to get it.", a **Reload** button and a
  close (x) to put it off. It no longer stretches or crowds on phones.
- **Rooms:** only a signed-in player can create an online room (Play online and Team Up online). A guest can play pass and play, and can
  join a room with its code or link (playing for fun: no stake, no prize, no XP). The Create a room button shows "Sign in to create a room"
  for a guest and takes them to sign in. The server refuses a guest's room request as well.
- **Analytics > Players:** a new "Levels and top players" card: leading player, highest and average level, total XP, the top 10 players by
  XP (rank, level, progress to the next level, XP), most online wins, and how many players are on each level. Each player in the list shows
  their level and XP, and the list can be sorted by "Top level".
- **Manual test:** (1) Open the game while a newer version is deployed: the card looks tidy on a phone and a laptop; the x hides it. (2) As a
  guest: Play online, Create a room shows "Sign in to create a room"; joining with a code still works. (3) Log in as the admin, Analytics,
  Players: the Levels and top players card and each player's level and XP.

#### [~] 8.30 Host rejoin prompt; kill and celebration wait for the coin to arrive (v0.5.1)
- A waiting player who drops out of a bet room keeps the place for 10 minutes (stake refunded only after that, or at once if they leave on purpose). Opening a link to a room you already hold a place in asks "Room already running — Continue?" instead of joining as a new player.
- The kill, the centre celebration and the result card now follow the state the board is showing, so they wait for the moving coin to arrive (and for the seeds to land).
- Manual test: (1) host creates a bet room, a friend joins, host closes the browser, reopens the link: prompt appears, Continue returns him as host, the game has not started. (2) Play a game: the kill word appears only after your coin lands on the victim; the centre celebration only after the coin reaches the centre.

#### [~] 8.31 Own running XP total during an online game (v0.5.2)
- A signed-in player sees a green "N XP" chip beside their own name: the account total they started the game with plus what they have earned so far. Other players' seats still show only the floating "+N XP".
- Manual test: two signed-in players online; make a kill. Your own chip goes up by 3 and "+3 XP" floats; the opponent's seat shows only the floating "+N XP", no total. A guest sees no chip.

#### [~] 8.32 XP and levels against bots, for signed-in players only (v0.6.0)
- A signed-in player who is the only human in a bot game earns XP the same way as online (kills, centre coins, badges, play and place at the end) and levels up (500 coins per level). Guests, bots and pass-and-play games earn none. Online games with several signed-in players are unchanged.
- The finished game is sent to `POST /api/me/practice` (XP capped at 60 a game, at least 45 s between games).
- Manual test: (1) signed in, start a game against bots: your own "N XP" chip grows and "+N XP" floats; at the end the result card lists the XP and the menu ring level updates. (2) Same as guest: no chip, no pops. (3) Online with two signed-in players still works as before.

#### [~] 8.33 Voice notes play to their real end (v0.6.1)
- A voice note now plays until the browser says it has ended (its real length), not until the length the sender wrote down. A bubble that goes away (clock, newer messages) no longer stops a note that is playing; a note still waiting for its turn is kept, not dropped. A stray end event from another clip on the shared player (the silent unlock clip) can no longer end a note. The recorder hands over its last piece of sound before stopping. The sender still does not hear their own note; everyone else does.
- Manual test: two players online. A holds the mic for 4 seconds and lets go. B hears the whole 4 seconds (bars fill to the end). A hears nothing. Repeat while B is moving coins and while a text message arrives; send two notes in a row (the second waits, then plays in full).

#### [~] 8.34 No reload notice during a game; XP display survives reconnects (v0.6.2)
- The "Update available" notice stays hidden while a game is being played (online or against bots) and shows once the game is over or left.
- The XP seats are remembered once known, and a signed-in player's own seat always counts, so a reconnect or a reload cannot make the XP chips vanish.
- Manual test: with a newer version deployed, the notice does not appear in a game, appears on Home. Online game with two signed-in players: reload one of them mid-game; both seats still show "+N XP" and the own chip.

#### [~] 8.35 Admin level-ups, power-throw XP, end card, missed kills, K/D, admin player list, GIF reactions (v0.7.0)
- The owner (admin) earns XP and levels up (and coins for each level) like any player, online and against bots.
- Power throws no longer stop giving XP after 6 (the cap was removed). Kills still stop at 10.
- End card: name, "+N XP" and coins are on one line. XP lines are short ("Played", "Win", "Kills", "Centre", "Revenge", "Power" …). The stats under each name are small icons (home, track, centre, kills, deaths), also on each player's card in the game. Deaths = your coins that were killed.
- Lifetime kills and deaths are saved per account; the profile shows K/D, Kills, Deaths and Won/Played (also on another player's card as K/D). No XP is given for deaths.
- A person who had a kill with the number they used but moved another coin gets "Missed a kill!" at their name and a log line ("X missed killing Y's coin N."). Bots are not flagged.
- The admin's friends list shows every registered player (also Google players with no username), online or offline, with Add friend.
- Voice reactions can have a GIF: admin taps GIF on a clip, pastes an https link, saves. The picker shows clips with GIF first (GIF tiles with the name under them) and "Audio only" below, in a scrolling panel. In the game, a small box with the GIF, speaker and name pops up at the sender's name.
- Manual test: (1) admin plays online or vs bots: XP chip grows, level ring goes up at 50 XP. (2) Play until more than 6 power throws: "+1 XP" keeps appearing. (3) Finish a game: the card layout, short XP lines, icons. (4) Have a kill with a 4 and move another coin: "Missed a kill!". (5) Open your profile: K/D. (6) Admin Friends: all players listed, Add friend works. (7) Admin Reactions > Voice clips > GIF: save a link, open the picker as a player, send it.

#### [~] 8.36 Most used at the bottom; hide, hidden list and delete for every reaction (v0.7.1)
- Players: in the Reactions and Voice panels the whole list comes first. Below it, "Most used" (the 5 you send most, counted on this device) and then "Favourites" (signed-in players), so both are at the bottom.
- Admin: the "built in" / "added by you" tags are gone. Every item (emoji, phrase, voice clip; built-in or added) has Hide (eye) and Delete (bin). Hidden items leave the main list and wait under "Hidden (n)"; there you can Show again or Delete. Editing (audio trim, GIF) is only on visible items. Deleting a built-in item removes it for good (it is marked removed on the server).
- Manual test: (1) as a player, send a clip three times; open Voice reactions: "Most used" with that clip is under the list, "Favourites" under it. (2) Admin > Reactions: hide a clip, open "Hidden (1)", Show again; delete a built-in phrase (it disappears for players too).

#### [~] 8.37 Tenor (and Giphy, Imgur) page links work as GIFs (v0.7.2)
- Cause: a link copied from the Tenor page bar (tenor.com/view/…) is a web page, not a picture, so the picture box stayed empty. The server now opens such page links (Tenor, Giphy, Imgur only), finds the picture address and saves that. GIFs already saved as page links are repaired the next time the list is loaded. Direct picture links (media.tenor.com/….gif) are used as they are.
- Manual test: Admin > Reactions > Voice clips > GIF: paste a tenor.com/view/… link and Save; the box shows the picture link and a preview. Open the voice picker as a player: the GIF tile moves and plays when sent.

#### [~] 8.38 GIF editor: clear message for page links (v0.7.3)
- A pasted web page link (Tenor, Giphy, Imgur) is no longer previewed as a picture (which always failed and showed "did not load"). It says "Press Save GIF and the picture is found for you". A saved link that is still a page (older server) says to reload and save again. A real picture link that fails explains that some sites block other sites from showing their pictures.

#### [~] 8.39 GIFs are downloaded and kept by our server (v0.8.0)
- Paste a link in Admin > Reactions > Voice clips > GIF: it is added at once (no Save needed). The server opens Tenor, Giphy or Imgur page links, including short links like tenor.com/hl54UdxgW7p.gif (these are pages, not pictures), downloads the picture once (at most 8 MB, GIF/WebP/PNG/JPEG) and keeps it. The preview shows the kept copy. Players load the GIF from our own server (cached for a year), so it keeps working if Tenor changes or blocks links. "Remove GIF" deletes the kept copy; deleting a clip deletes its GIF.
- GIFs saved by the earlier version as links are downloaded and kept the next time the list loads.
- Manual test: paste https://tenor.com/hl54UdxgW7p.gif on a clip: "Downloading…", then the preview appears. As a player, open Voice reactions: the clip is in "With GIF", the GIF plays; send it: the small GIF box shows on the sender's name.

#### [~] 8.40 GIFs are kept in their smallest version (v0.8.1)
- For Tenor and Giphy GIFs the server downloads the small copy the site already makes (Tenor: animated WebP, else the small GIF; Giphy: the 200-pixel GIF), 10 to 20 times lighter than the original. Your test link went from 2.4 MB to 167 KB. A GIF with no small version is kept only if it is under 2 MB (before: 8 MB).
- GIFs added with an earlier version stay as they are; to shrink one, add its link again.
- Manual test: paste https://tenor.com/hl54UdxgW7p.gif on a clip; the preview still plays and is sharp enough in the picker and in the small box in the game.

#### [~] 8.41 GIF reaction shows only the GIF; tidy icon rows on player cards (v0.8.2)
- A voice reaction with a GIF now shows just the GIF at the sender's name: no name, no box, no border or background, and a bigger picture (the clip name stays for screen readers). Reactions without a GIF look as before.
- The icon rows under each player's name (home, track / centre, kills, deaths) are two tidy rows lined up with the name: left-side cards line up on the left, right-side cards on the right, all rows ending on the same edge.
- Manual test: send a GIF voice reaction online: only the GIF plays at your name. Look at all four player cards: icons line up with the name side.

#### [~] 8.42 Admin analytics page no longer overflows on phones (v0.8.3)
- The "Top players by XP" list (Players tab) pushed past the screen edge at 600 px and narrower, and clipped the @username at laptop
  widths. The grid columns can now shrink, and each name shows the display name with the @username on a line below, each ending in "…" if long.
- **Manual test:** sign in as admin, open Admin > Players. At 320, 390 and 768 px (browser responsive mode) and on a laptop: nothing
  is cut off at the right edge, the page does not scroll sideways, and long names end in "…". Check the other tabs too.

#### [~] 8.43 System chat line for a missed kill; XP chip; level sizes; GIF time; guest sign-in note; admin live commentary (v0.9.0)
- A missed kill is now a chat line from **System** ("Asha missed a chance to kill Ravi's coin 2."), in the chat space, fading like any
  message. The pop-up at the player's name is gone. (The line is still in the live feed as before.)
- The XP chip at your name now shows **what you earned in this game**, starting at 0. At the end it is added to your profile total.
- Levels grow: level 1 needs 50 XP, level 2 needs 65, level 3 needs 80 (15 more each level). Level bars, the end card and the admin
  leaderboard use the new sizes. Level-up coins are unchanged (500 per level).
- A voice reaction with a GIF stays on the name for the whole sound (at least 2 seconds), and a GIF that would play only once is
  started again until the sound ends.
- A guest sees "Sign in to save your XP, level and coins." (with a Sign in button) on the game end card, in online and bot games.
- Admin only, on the Home screen: a pulse icon button in the top bar (v0.9.1) opens a "Live now" panel with people on the site, guests, signed in, in games, registered and online play,
  and a running commentary (new guest, player came online, game started or finished, new registration). Refreshes every 10 seconds; the icon shows a count of new lines while the panel is closed.
- **Manual test:** (1) online game, miss a kill on purpose: a "System" line appears in the chat area, nothing pops at the name.
  (2) The chip at your name starts at "0 XP" and grows; the end card total is added to your profile. (3) Profile XP bar: level 2 shows
  x/65. (4) Send a GIF reaction with a long sound: the GIF stays and moves until the sound ends; a very short one stays 2 s.
  (5) As a guest finish a game: the save note shows. (6) Sign in as admin, open Home: tap the pulse icon in the top bar, the "Live now" panel opens; open the game in
  another browser as a guest and watch a commentary line arrive within 10 seconds.

#### [~] 8.44 Kill callouts, daily challenges, bot personalities (v0.10.0)
- **Kill callouts:** "First blood!" for the first kill of the game and "Rampage!" for four kills in a row by the same player (nobody else
  killing in between). Double and triple kills keep their existing word on the board cell and are not repeated (v0.11.1). Shown at the killer's name in every mode; online it is also a System chat line.
- **Daily challenges:** three goals a day, the same for everyone, new at midnight India time (kinds: play, win, kill, earn XP). Each
  pays coins once, as soon as it is reached (80 to 250). Games against bots count too. Shown on the profile, with progress bars.
- **Bot personalities:** each bot seat has a fixed personality (cheeky, cool, dramatic) and sometimes says a short line in a bubble
  at its name after a kill, after being killed, or when it wins. It only talks: bots choose moves exactly as before.
- **Manual test:** (1) Play against bots and make the first kill of the game: "First blood!" pops at your name (a double kill shows only the board word). (2) Open the profile: "Daily challenges" lists 3 goals; finish a game (a bot game gives
  progress after the XP is saved) and check the bars and your coins grow, with no second payment on the same goal. (3) Watch bots: now
  and then a white bubble with a line appears at a bot's name after kills; the same bot keeps the same style.

#### [~] 8.45 Daily challenges on the end card; Double XP boost (v0.11.0)
- When a game completes a daily challenge, the end card lists it with the coins it paid ("Daily done: Kill 3 coins +100").
- **Double XP:** the admin can switch it on from Admin > Overview for 24, 48 or 72 hours (or off). While on, every XP a signed-in player
  earns counts twice (online games, games against bots). Home shows a "Double XP is on!" banner with the hours left; the XP chip, "+XP"
  pops and the end card show the doubled numbers, with a "Double XP bonus" line.
- **Manual test:** (1) Admin > Overview: "Double XP": tap "On for 24 h"; open Home in another browser: the banner shows. Play a bot
  game as a signed-in player: the end card shows a "Double XP bonus" line and the profile XP goes up by the doubled total. Switch it
  off: the banner goes (within a minute). (2) Finish a game that completes a daily goal: the green "Daily done" row shows with coins.

#### [~] 8.46 XP chip after reload; login streak; admin announcement (v0.12.0)
- The XP chip at your name keeps its total if the page is reloaded in the same tab (kept under the game's start time).
- **Login streak:** the first time a signed-in player opens the game each day, the day counts: a toast "Day 3 in a row! +60 coins".
  Pay is 20 coins x the day (at most 7 days' worth, 140); miss a day and it starts again at 1. The profile shows "N day streak".
- **Announcement:** Admin > Overview > Announcement: one message (140 letters) for 1, 6, 24 or 72 hours. Players see a banner on Home
  they can close; an online game shows it once as a System line when it starts. Clear removes it.
- **Manual test:** (1) Online or bot game: earn some XP, reload the page: the chip keeps its number. (2) Sign in on a fresh day: the
  toast shows with coins; profile > Daily challenges shows the streak; next day it grows. (3) Admin sends a message: open Home in
  another browser: banner shows and × closes it; start an online game: the System line appears; Clear removes the banner.

#### [~] 8.47 Spectators (v0.13.0)
- Anyone can watch an online game that has started, without playing: they see every move live, and can chat (text and emoji). They
  cannot move, react, send voice notes, vote on a rematch or take a seat. Up to 10 watchers per room; players see "N watching".
- **Two ways in:** (1) join screen (code or link): "Watch this game instead"; (2) a friend who is playing shows a "Watch" button in the
  Friends list (not shown for a friend who appears offline).
- A game that has not started yet cannot be watched ("That game has not started yet"). Watching does not count as a player in play, a game
  start, or a "playing" status. The room does not stay open because someone is watching.
- **Manual test:** (1) Two players start an online game. On a third device open the room link as a guest, tap "Watch this game
  instead": the board shows with "You are watching" and Leave; throws and moves appear live; the players see "1 watching". (2) The
  watcher chats "Good luck": a "👁 name" bubble shows for everyone. (3) The watcher has no Throw button, reactions or mic. (4) Sign in
  as a friend of a playing player: Friends > "Watch" opens their game. (5) Leave: the players' count goes back to 0.

#### [~] 8.48 Timed games, level XP, Vidhi (v0.14.0)
- **Timer (optional):** when setting up a game (pass and play, or an online standard or team room) choose No timer (default), 20, 30, 45, 60
  minutes or Custom (any whole number from 20 to 480). A custom value under 20 shows a warning and Start stays disabled.
- **In a timed game:** a countdown replaces the game clock (red in the last minute). XP is not shown during play; every player (bots too)
  shows ⭐ game points beside the name, with "+N" pops. Points: 1 per step, 5 per coin drawn, 2 per power throw, 20 per kill, 50 per coin at the
  centre. They only go up. When time is up the most points wins (tie: more centre coins, more kills, fewer lost, then seat order). XP is still
  paid at the end. The end card lists ⭐ points. Online, the room ends the game by itself (server alarm); the pause stops the countdown.
- **XP per level:** the in-game XP chip and the level bar show XP inside the current level, e.g. "12/50 XP", and restart at 0 on a new level.
- **Vidhi:** "System" is now "Vidhi", with the V Games logo as its avatar. All notices (first draw/kill/pivot/centre, revenge, rampage, missed kill,
  announcement) are Vidhi chat lines only, also in pass and play. A star notice also sends a ⭐ flying from the chat to that player's seat.
  The "First blood!" seat pop-up is removed.
- **Manual test:** (1) Pass and play, choose 20 min: a countdown shows, ⭐ points appear on every seat and grow after a move; no XP chip.
  (2) Type 5 in Custom: warning, Start disabled. (3) Default (No timer): normal clock, no points. (4) First kill in a local game: a Vidhi line
  "⭐ name: First kill" and a ⭐ flying to the name, no pop-up in the middle. (5) Signed in, finish a game: XP bar shows "into/size".
  (6) Online room with a timer: all players see the countdown; at zero the game ends with the points ranking.
- **v0.14.1 (timed games):** the points chip has no star. It sits on the opposite side of the name (name on the right: points on the left; left and
  right seats, where the name is on the left: points on the right). Beside the points each player shows the time they have used (mm:ss): it counts up
  from 0 only while it is that player's turn, and stands still when paused. If points are equal at the end, the player who used less time wins.
  Manual test: timed pass and play: only the current player's time runs; after a move it stops and the next player's starts; pause stops it;
  names on the left show points on the right.
- **v0.14.2 (fixed headers):** Profile no longer overflows: the top (Back, title, picture, name, @username, level) and the bottom (Save, Log out)
  stay put and only the middle scrolls, on phone, tablet and desktop. Friends and Invite pop-ups keep the title, search and Close fixed; only the lists scroll.
  Reaction pickers keep Close and "Most used" / Favourites pinned at the top; only the full list scrolls, and the GIF tiles are smaller. Coins
  pop-up and other tall cards keep Close/Back at the top while the rest scrolls.
  Manual test: (1) Profile on a phone and a laptop: scroll, the top and Save stay. (2) Friends with many friends: scroll, the search box stays.
  (3) Online game, open the voice reactions: Most used stays at the top, the list scrolls, GIFs are smaller.

#### [~] 8.49 Fresh profile, connecting state, less text, voice tabs, motion (v0.15.0)
- **Profile data:** the level, XP and stats are fetched right after every sign-in and every time Profile opens (no more zeros until a reload).
- **Connecting:** after Continue (bet step, team set-up) and Create/Join room, the button shows a spinner and "Connecting…" and is disabled.
- **Less text:** removed repeated hints and notes (set-up notes, bet and player-count lines, friends hints, timer help, profile small print, coin rules).
- **Voice reactions:** two tabs at the bottom, GIF and Audio. Each tab has its own "Most used" and Favourites, pinned at the top.
- **Motion:** screens and cards rise in, pop-ups fade in, lists and the profile items come in one after another, buttons respond to a press, the selected chip pops. Only
  transform and opacity are animated, and nothing animates when the device asks for reduced motion.
- **Manual test:** (1) Sign in with a player who has played: Profile shows the real level and stats at once. (2) Online create > bet > Continue: spinner and "Connecting…".
  (3) In an online game open voice reactions: tabs GIF and Audio at the bottom; Most used differs per tab. (4) Open Profile, Friends, Coins on phone and
  laptop: smooth, no jumping. (5) Turn on "reduce motion" in the device: no entrance animations.
- **v0.16.0 (more motion):** progress bars (level, daily) fill from the left; Home choices come in one by one and lift on hover; messages slide in; online friends'
  dots glow softly; waiting text breathes; in a game the current player's initial pulses a ring, points give a small nudge when they change and the running time
  breathes. All off when the device asks for reduced motion. Manual test: open Home, Profile, Friends; start a timed game and watch the seats on a phone and a laptop.
- **v0.16.1:** (1) Play stutter: the always-running glow/pulse effects on the game screen (current seat ring, running clock) are off; they repainted the
  board every frame. (2) The in-game XP chip shows only the XP earned in this game, starting at 0 (no "x/y"); the level bar shows the bar and "N XP to level M".
  (3) GIF tab: tiles side by side in as many columns as fit, also for Most used. (4) On phones and tablets pop-ups and reaction pickers sit in the lower part of the
  screen, a little above the bottom edge. Manual test: play a full game on a phone: moves are smooth; open Profile/Coins/Friends and the reaction picker: they open low.
- **v0.17.0 (picture and level at the seat):** in an online game, a signed-in player's seat shows their profile picture (or first letter) in a ring that fills as the level
  progresses, with the level number on it. Each level has its own colour (ten colours, repeating): ring, number badge and the level bar on Profile and Home use it. Guests,
  bots and pass and play keep the plain letter. Manual test: two signed-in players with different levels in an online game: each sees both pictures with the correct level
  number and colour; a guest shows only a letter.
- **v0.17.2 (two voice GIFs at once):** a voice reaction's sound waits in line behind the one playing, but its GIF used to start at once. Now the GIF stays still in black
  and white until its own sound starts, then plays with it and leaves after it. Manual test (online, 2+ players): two players send GIF clips at the same moment: the second
  GIF is a grey still picture, and turns to colour and moves exactly when its sound begins.
- **v0.17.4 (end card):** the end card scrolls inside the screen (buttons stay at the bottom); the XP breakdown chips ("Played +3", ...) are gone, leaving "+N XP", the level bar and
  the Level up message; "Watch the replay" and the replay recording are removed. Buttons: Rematch (when available), Share, Home (New game only where there is no rematch).
  Manual test: finish a game on a small phone: scroll the card, buttons stay; signed in, level up shows.

#### [~] 8.50 Game modes, mentor box, Home changes (v0.18.0)
- **Home:** the big button is now "Play with friends" (online icon); "Pass and play" (play icon) moved to the bottom row. A guest sees no coin balance. The Menu button no longer repeats the profile picture.
- **Set-up (changed in v0.19.0: pass and play and Team Up have no modes any more):** an online room (players, mode and bet) is set on a single screen. Mode tabs: **Standard** | **Timer** | **Target**; only the chosen tab's settings show.
  Timer: 20 to 480 minutes (default 30). Target: first to 100/200/300/500 or a custom number (50 to 5000) wins at once, with no time limit (v0.19.0).
  Team Up has the standard game only (no tabs). The set-up page scrolls on phones; on a computer the mode panel sits beside the table.
- **New points (Timer and Target):** step +1, coin out of home +10, kill +25 plus one for every step the killed coin had travelled, pivot +15, centre +100, power throw +3. Points only go up.
  In a Timer game the clock is a countdown and each seat shows its used time; in the last minute the crown moves to whoever leads on points. Equal points: the player who used less time wins.
- **Points chip:** sits on the other side of the name from where the name is (name on the right: points on the left; name on the left: points on the right), so the name never moves.
- **Mentor box:** every game opens with Vidhi: "Hi, I'm Vidhi, your game mentor", the mode and its rules; each human taps Ready (bots are ready already; on one device each player taps their own Ready; online,
  after a minute the room makes everyone ready), then 3-2-1, then the game and its clock start. A guest sees "Sign in to save your progress" there and a Sign in button by their name.
- **End card and share picture:** show the mode (Standard / Timer · N min / Target · N points) and each player's points; the share picture is redrawn (V logo, mode chip, points per player).
- **Manual test:** (1) Pass and play: tabs, set Timer 20 min, Start: Vidhi box, tap Ready, 3-2-1, countdown starts at 20:00. (2) Target 100: the first to 100 points wins at once. (3) Team Up: no tabs.
  (4) Online with a friend: both must tap Ready. (5) Guest: no coins on Home; Sign in chip by the name. (6) Phone and laptop: the profile picture shows once in each top bar.


#### [~] 8.51 Private and public rooms, room list, no modes offline (v0.19.0)
- **Pass and play and Team Up:** no Standard / Timer / Target tabs. Modes are only in "Play with friends" (standard rooms). In Target there is no time limit.
- **Private or public:** when creating a room, "Who can join": **Private** (default) or **Public**. A private room gets an automatic 6-character passcode.
- **Join a room** now opens the list of rooms (private with a lock, public with a globe; the host, mode, players n of m, bet, and Waiting / Full / In game). The list refreshes every 4 seconds.
  A private room asks for its passcode (wrong passcode: "Wrong passcode."). A public room whose game has begun can still be joined: the person watches (the seats are taken). Same after the passcode for a private room.
  "Have a code? Enter it" still works.
- **Lobby:** private shows the passcode (instead of the room code) with "Copy passcode"; public shows neither. "Copy link" and "Share" give `/?room=CODE` (public) or `/?room=CODE&pass=PASSCODE` (private);
  opening such a link joins straight away (a started room: watches). A friend's invitation to a private room carries the passcode.
- **Also fixed:** opening a room link as a signed-in player could stop at the name form because the coin balance had not arrived yet (it counted as 0).
- **v0.19.3:** Home has no Team Up button (Team Up is set up inside Play with friends only; no Team Up on one device). The bottom row is Pass and play, How to play, Settings and, below 900px, Menu (the old burger, opening upwards).
- **Manual test:** (1) Pass and play: no tabs. (2) Create a private room: lobby shows a passcode, no code; Copy link has room and pass. (3) On another account: Join a room: the room is in the list with a lock; wrong passcode is refused, right one joins.
  (4) Create a public room: lobby shows no code or passcode; another account joins it from the list. (5) Start it; a third account sees "In game", taps it, "Watch game". (6) Open the copied private link in another browser: joins at once.
