# Chintapikkala Aata: design brief (for Google Stitch)

A digital version of the traditional Telugu board game *Chintapikkala Aata* (చింతపిక్కల ఆట),
played with tamarind seeds on a chalk-drawn board. Local play with friends and bots; online
play through a shareable room link (in progress).

Use this brief to design every screen. The game rules are in `Chintapikkala_Aata_PRD.md`.
Only the parts marked "Visual language" and "Screens" are design decisions; everything else
is game logic that the design must respect.

---

## 1. What the game is (short)

- 2, 3 or 4 seats. Each seat is a player (human) or a bot. One device can host several humans.
- Each player has 7 coins (seeds). They start at home, in the semicircle on their side of the board.
- The throw: 7 tamarind seeds are tossed. Count the cream (bright) faces:
  0 → 14, 1 → 11, 2 → 2, 3 → 3, 4 → 4, 5 → 5, 6 → 6, 7 → 7.
- Normal throws: 2, 3, 4. Power throws: 5, 6, 7, 11, 12, 14.
- A power throw gives another throw. The player keeps throwing until a normal throw comes up.
  Then the numbers are used in order, one per move. A capture also gives another throw.
- While coins are at home, a power throw must draw coins out (5, 6, 7 draw 1; 11 draws 2;
  14 draws 3). Only after all coins are out can power numbers move coins on the board.
- Opening combination: with all 7 coins at home, a 5 and an 11 (either order) draw all 7 at once.
- Board: the outer ring is the roaming area. The inner 5×5 is the pivot area. A player may enter
  the pivot only after making at least one capture. Each player's pivot entry is F2 (top),
  B2 (left), B6 (bottom) or F6 (right), and coins go round the inner ring to the centre D4.
- Safe cells (X marks) cannot be captured on, and several players' coins may share them.
- Winning: all 7 coins reach the centre.
- Throw timer: a human player has 15 seconds to throw. After that the game throws for them.

Not decided yet (do not design these as final): Team Up rules (show "Rules pending"),
how many coins 12 draws, online deployment.

---

## 2. Visual language (what exists today)

### Background
- The whole app sits on a **black slate-stone photograph** (`src/assets/board-bg.jpg`, a
  stone texture). It is the page background on every screen.
- A dark gradient overlay sits on top of it (about 25% to 45% black) so text stays readable.

### Colour
- Text: warm off-white `#f5f0e6`. Muted text: `#cfc5b3`.
- Accent (gold): `#e9b949`, used for the Throw button, the sequence highlight, the bonus tag,
  focus rings and the pulsing borders of movable coins.
- Danger/error text: `#ffb8ac`.
- Glass surfaces: dark brown-black at about 50% opacity (`rgba(20,16,12,0.5)`), with a
  1px border at 16% white and a background blur of 18px (with 150% saturation).
- Strong glass (overlays): `rgba(20,16,12,0.7)`.
- Seat colours (fixed, one per seat, the same for every coin of that player):
  - Seat 1 (Top): red `#b03a2e`
  - Seat 2 (Right): blue `#1f618d`
  - Seat 3 (Bottom): green `#1e8449`
  - Seat 4 (Left): amber `#b9770e`

### Type
- Interface font: Inter, falling back to the system UI font (SF/Segoe), then Noto Sans Telugu.
- Headings: 650–700 weight, slight negative tracking. Body: 15–16px at 1.5 line height.
- Telugu title line: smaller, muted, under the English title.
- Monospace for board cell labels (A1, B2 …).

### Glass everywhere
- Every non-game screen is one glass card on the stone background (max width about 880px).
- Form controls, tables, notices and menus use the same glass tokens.

### Shape and motion
- Radius: 18px for panels and cards; 12px for buttons; 999px for pills and tags.
- Shadow: deep and soft (`0 14px 40px` at 45% black).
- Buttons: translucent white (10%) with a 24% white border and a blur; hover brightens to 20%.
  The primary action (Throw) is solid gold with dark text.
- Motion: 120–220ms ease for hover and panel slides. Seeds and coins use their own animation.
- Respect reduced motion: animations shorten to almost nothing.

### The board (keep this look)
- A **chalk-drawn** 7×7 grid. Lines are off-white with rough, powdery edges and a faint wider
  underlay, as if drawn with chalk on slate.
- Each grid segment is a piece of chalk. Coins that cross it wear it down by 5%; at 50% it
  is drawn again.
- Four **home tabs** (semicircular extensions with straight sides) on each side of the grid.
  Seeds rest in the tab.
- X marks on the 13 safe cells, drawn in chalk, sized to reach the cell corners.
- Cell IDs (A1 … G7) in small monospace in the top-left of each cell, faint.
- Coins are **tamarind seeds**: an oval seat-coloured seed with a white rim. Each coin shows its own number: a seat's seven coins are numbered 1–7, all in that seat's colour.
- Legal coins pulse: their white border glows gold and grows and shrinks.
- The **thrown seeds** are 3D tamarind seeds drawn on the board. Each seed spins in the air,
  shows its cream face or brown face, lands, bounces, and then moves to a free space beside the
  thrower's information (left of the home for top and bottom players, above the home for left
  and right players). A thrown set stays there until the next throw.

### Chalk and glass together
- The board is chalk on stone. Everything else (panels, info, menus) is blurred glass on stone.
  The design should keep that contrast.

---

## 3. Layout rules (important)

- The **board is the hero**. It must be as large as the screen allows, and it never shrinks
  because of panels around it.
- Each player's **information sits outside the board**, beside their home:
  - Top player: to the right of the top home, in the band above the board.
  - Right player: below the right home, in the right-hand column.
  - Bottom player: to the right of the bottom home, in the band below the board.
  - Left player: below the left home, in the left-hand column.
  - On narrow screens the left and right information move into the band below the board.
- Player information has **no box**: name, a seat-colour dot, and a line of counts
  (Home · Track · Centre · Captures) on a soft, blurred, very faint background.
- The **current player** is shown by their seat-colour name, a bright dot, and a ring.
- The **throw controls** appear only on the current human player's information: the Throw
  button (gold), the number sequence ("5, 7, 3"), and a "+ Bonus throw" tag. Bot turns show
  no controls.
- There are **no notification banners**. Turn and throw state are shown on the player's own
  information. Errors and the event log go in the menu.
- The **three-dot menu** (top right) opens a side drawer on hover or click, with the game log,
  the invite link (online), developer tools (dev builds only), Home and New game.
- The **game-over result** is a small centred card over the board, with New game and Home.

---

## 4. Screens to design

1. **Home** (`/`)
   - A glass hero card: eyebrow line, English title with the Telugu title beneath, a tagline,
     and the gold "Start game" button (plus "Continue game" when a save exists). The hero tilts
     slightly toward the pointer, with a warm glow that follows it and a slow sheen.
   - Decorative tamarind seeds drift slowly behind the glass (hidden from screen readers).
   - Below the hero: a three-column grid of glass tiles, each with an icon, a title and a short
     line: Online play, Board and routes, Game history, How to play, Settings, and Team Up
     (marked "Pending"). Tiles lift on hover and show a cursor-following glow.
   - Dev only: a button to test the error screen.

2. **Setup** ("Set the table", opened by Start game)
   - One **table box**, no step cards. Top row: Standard / Team Up (a "Rules pending." note appears
     when Team Up is chosen) on the left, and a seat stepper ("− 3 seats +") on the right.
   - The **table** in the middle: a round disc with one chip per seat. A human seat shows its
     number and a name field typed straight onto the seat. A bot seat shows "Bot".
   - Bottom row: a player stepper ("− 3 players + Player") on the left, the bot level
     (Easy / Normal / Hard) in the middle, and the bot count on the right. Hovering or focusing a
     bot level shows a short tooltip that explains it.
   - A dock at the bottom: a status line and the gold Start game button.
   - Back is a round glass button at the top left.
   - Developer tools (Test mode, the error-screen test, Finish one coin in a game) sit behind a
     burger button at the top left of every screen. It shows only in development builds.

3. **Game** (the main screen)
   - Board filling the screen, with each player's information beside their home (section 3).
   - Throw and sequence on the current human player's information.
   - Coin choice: the coins that can move pulse; the player clicks one to move it.
   - Move feedback: coins walk cell by cell and wear the chalk they cross.
   - Pass-device screen: removed. Turns switch instantly.
   - Three-dot menu drawer (log, invite link, dev tools, Home, New game).
   - Game-over card.
   - Error text appears only in the menu drawer.

4. **Online play**
   - Join a room with a code (uppercase, 4–12 characters), or create a room: total seats 2–4,
     human players, then the game starts when every human has joined.
   - Shows the invite link once a room exists. Bots are run by the server.
   - Waiting state: "Waiting for N more player(s) to join" in the menu, not as a banner.

5. **Board and routes** (a reference screen)
   - The board with a "Show route" toggle and a seat selector to show each seat's numbered route.
   - A route check line, and a note that safe cells come from the reference board image.

6. **Game history**
   - A table: Finished · Winner · Players · Captures · Turns. Clear history (with confirmation).
   - Empty state: "No finished games yet."

7. **How to play**
   - Short rules list (the bullets in section 1), and a note that some rules are pending.

8. **Settings**
   - Animate coin moves (on/off).
   - Test mode on by default (on/off).
   - Default bot level.
   - (Bot delay has been removed: bots play instantly.)

9. **Error screen** (crash recovery)
   - "Something went wrong", a short note that saved games are not deleted, technical details
     (collapsed), Try again and Reload page.

10. **Team Up** (setup variant): the same setup screen with the rules-pending state.

---

## 5. Components to design (reusable)

- **Glass panel**, **glass button** (default, primary gold, disabled), **select**, **text input**,
  **radio and checkbox** (gold accent), **table** (glass, thin dividers), **notice** (left gold
  rule), **overlay card**, **drawer** (side panel with blur).
- **Seat info** (name dot, counts line, actions row, current state).
- **Throw sequence** (numbers in order; used numbers fade out; the next number is highlighted
  in gold with a glow).
- **Bonus tag** (gold pill, "+ Bonus throw").
- **Throw timer** (a thin bar along the bottom of the Throw button that empties over 15 seconds).
- **Seeds** (the 3D tamarind seeds for throws: bright cream face, brown tamarind back, grain
  texture, seam, soft shadow when airborne).
- **Coin** (tamarind seed in seat colour, numbered, with a pulsing legal state).
- **Menu button** (round, glass, three dots).

---

## 6. Interaction states to show

- Throw button: default, hover (brighter), pressed, disabled (not this player's turn),
  counting down (timer bar).
- A movable coin: pulsing gold border. A selected coin: a steady ring.
- Seeds: in the air (spinning, shadow below), landed, bounced, resting beside the thrower.
- Sequence numbers: default, active (gold glow), used (faded).
- Menu: closed (dots only), open (drawer with log).
- Keyboard: Space throws on your turn; Escape closes the menu; focus rings are gold.

---

## 7. Accessibility and constraints

- Do not rely on colour alone: coins carry numbers, seeds have shape and face, the active
  throw number is highlighted and in sequence.
- Touch targets at least 44px.
- Readable text on stone: keep the glass blur and the dark gradient behind text.
- Reduced motion: no pulsing or spinning required; state must still be clear.
- Team Up stays visibly "rules pending".
- The game must work from one device (pass-and-play) and from several devices (online).

---

## 8. Data the screens show (for realistic content)

- Player name (up to 20 characters), seat colour, human or bot (with level).
- Counts per player: Home, Track, Centre, Captures.
- Throw: a sequence of numbers (for example "5, 7, 3"), the next number, and the bonus state.
- Log lines (for example "Player 1 threw 5 (power).", "Bot 2 drew 2 coin(s) to the home place.").
- History rows: date, winner, players, captures per player, turns played.

---

## 9. Open items to confirm (do not design these as fixed)

- Team Up rules (coin count, turn order, teammate capture, victory).
- Draw counts for 5, 6, 7 and 12 (assumed 1 each).
- Whether a throw of 12 is a power throw (assumed yes).
- Online play: deployment (needs a hosting account).
- Leaderboards and spectator mode: not built, optional.
