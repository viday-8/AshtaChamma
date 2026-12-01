# Product Requirements Document (PRD)

# Chintapikkala Aata -- Digital Traditional Telugu Board Game

**Document status:** Development-ready product specification with
explicitly identified open rules\
**Product:** Chintapikkala Aata (చింతపిక్కల ఆట)\
**Initial release:** Local pass-and-play with human and bot players\
**Future release:** Online multiplayer using shareable room links\
**Primary implementation target:** React + TypeScript

------------------------------------------------------------------------

## 1. Product vision

Build a faithful digital version of the traditional Telugu game
**Chintapikkala Aata**, preserving its distinctive chalk-drawn 7×7
board, four semicircular home extensions, X-marked safe cells,
tamarind-seed throwing mechanic, player-specific movement paths, capture
rules, and central finishing point.

This is **not a conventional Ludo clone**. Do not replace the supplied
board or rules with standard Ludo mechanics. The game should feel like
the traditional game played on a concrete floor using white chalk and
tamarind seeds.

The first release must work locally on one device, including offline
pass-and-play and bot opponents. The architecture must make it possible
to add online multiplayer later without rewriting the game rules or
movement engine.

## 2. Product goals

1.  Recreate the original board accurately.
2.  Implement the confirmed Player 1 movement path exactly.
3.  Support 2-, 3-, and 4-seat games.
4.  Let the user choose how many seats are controlled by humans; fill
    remaining seats with bots.
5.  Support local pass-and-play on one device.
6.  Support a Team Up setup, while keeping unconfirmed team rules
    configurable.
7.  Implement safe cells, normal-cell occupancy, captures, coin returns,
    and the confirmed finish rule.
8.  Make seed outcomes configurable because the complete scoring mapping
    has not yet been confirmed.
9.  Prepare a clean transport boundary for future online play.
10. Keep the game usable on mobile and desktop.

## 3. Non-goals for the first release

-   No online room server or WebSocket implementation in Phase 1.
-   No payments, advertisements, subscriptions, or paid game features.
-   No social network or public matchmaking.
-   No account system required for local play.
-   No invented traditional rules where the user has not confirmed them.
-   No generic Ludo board or standard Ludo dice rules.
-   No assumption that all conventional Ludo extra-turn rules apply.

------------------------------------------------------------------------

## 4. Target users and play modes

### 4.1 Standard game modes

The setup must support:

-   Single human player versus bots.
-   Two-player game.
-   Three-player game.
-   Four-player game.
-   Team Up mode.

For standard non-team games, the user chooses:

1.  Total player seats: 2, 3, or 4.
2.  Number of human players: any integer from 1 to the total number of
    seats.

Calculate bot count automatically:

`botCount = totalPlayerCount - humanPlayerCount`

Examples:

    Total seats   Human players   Bot players
  ------------- --------------- -------------
              2               1             1
              2               2             0
              3               1             2
              3               2             1
              3               3             0
              4               1             3
              4               2             2
              4               3             1
              4               4             0

The current test configuration is **one human player with the remaining
seats controlled by bots**. Do not hardcode this configuration; make it
selectable.

### 4.2 Player positions

The four board homes are:

-   Player 1: Top
-   Player 2: Right
-   Player 3: Bottom
-   Player 4: Left

For 2- or 3-player games, use a consistent documented seat allocation.
Make the allocation configurable and do not silently move players to
different homes between games.

### 4.3 Human player names

Allow human players to enter names. Provide defaults such as Player 1,
Player 2, etc. Bot players should have a visible bot label and optional
bot name.

### 4.4 Local pass-and-play

For multiple human players sharing one device:

-   Show whose turn it is.
-   After a human completes a turn, show a pass-device screen before
    revealing the next human player's private controls.
-   The next player confirms they are ready.
-   Bots take their turns automatically.
-   Do not require a server or internet connection.
-   Keep the board state consistent throughout the game.

The pass screen is a privacy/convenience feature, not a change to game
rules.

### 4.5 Team Up mode

Provide a separate Team Up setup screen. The initial proposed layout is
two teams with two board positions per team on the four-player board.

Team membership and team colours must be configurable. Preserve
individual player identity and coin ownership in the data model.

**Do not invent team gameplay rules.** The following are pending
confirmation: - Whether teammates share seven coins or each have seven
coins. - Whether teammates share turns or take separate turns. - Whether
teammates can capture one another. - Whether one teammate can use or
move another teammate's coins. - Whether victory is individual or
team-based.

Until confirmed, Team Up may expose configuration and a clearly labelled
"rules pending" state. Do not present unconfirmed team play as complete.

------------------------------------------------------------------------

## 5. Board requirements

### 5.1 Geometry

Recreate the supplied reference board:

-   A 7-column × 7-row grid.
-   Columns labelled A, B, C, D, E, F, G.
-   Rows labelled 1, 2, 3, 4, 5, 6, 7.
-   Four semicircular home extensions at top, right, bottom, and left.
-   X marks in designated safe cells.
-   A central destination at D4.
-   Chalk-white lines over a concrete/dirt-like floor background.

Use the uploaded board/reference images from the project conversation as
the visual source. Preserve the board's proportions and orientation. Do
not use the earlier generated three-square board or a conventional Ludo
board.

### 5.2 Rendering

Use SVG for the board, cells, chalk lines, X marks, route overlays, and
coin positions.

Requirements: - Each cell must have a stable coordinate ID, e.g. `A1`,
`D4`, `G7`. - Responsive scaling must preserve square cells and board
geometry. - Coins must be positioned from board coordinates, not
manually positioned per screen size. - Movement animations must follow
the path coordinate sequence. - Board rendering must be separate from
game logic. - Add an optional route-visualization mode to display a
player's full path. - Make the board usable on small mobile screens
without distorting it.

### 5.3 Visual style

The board should resemble a traditional game drawn on a concrete floor:

-   Muted brown/grey concrete texture.
-   White chalk-like grid lines.
-   Chalk-like X marks.
-   Four semicircular home extensions.
-   Tamarind seed-shaped pieces, visually distinguishable by player
    colour.
-   Warm, simple controls that do not overwhelm the board.

Use accessible contrast for player identity, legal moves, selected
pieces, and status messages. Do not rely on colour alone; include
labels, outlines, or patterns where useful.

### 5.4 Board configuration

Keep these in a central configuration module:

-   Board rows and columns.
-   Cell coordinate mapping.
-   Home extension geometry.
-   Safe cell coordinates.
-   Player home coordinates.
-   Player paths.
-   Final destination.
-   Special finishing rule.

The exact safe-cell coordinate list must be transcribed and verified
against the supplied original board image before release. Do not guess
or derive safe cells from a generated mock-up. Make safe cells
data-driven so they can be corrected without changing the game engine.

------------------------------------------------------------------------

## 6. Confirmed rules

The following are rules explicitly explained by the game owner. Treat
them as authoritative.

### 6.1 Players and coins

-   A game can have 2, 3, or 4 players.
-   Each player has 7 coins/seeds.
-   At the beginning, all of a player's coins are in that player's
    semicircular home.
-   Coins are played individually.
-   The first player to get all seven coins to the centre wins, subject
    to any future confirmed team-mode rules.

### 6.2 Seed throwing

Players use seven specially prepared tamarind seeds. One side of each
seed is rubbed so that it can be distinguished as the bright side. The
seeds are thrown and their bright/dark sides determine the throw value.

Confirmed information: - Seven seeds are thrown. - A bright side is
counted as one in the scoring mechanism. - A completely dark result is
counted as fourteen. - The values 5, 6, 7, 11, and 14 are starting/entry
values (called "pandem" by the game owner).

The complete bright/dark combination-to-score mapping has **not** yet
been fully specified. Do not invent the mapping.

Implement: - A seed-result data structure. - A configurable
outcome-to-score mapping. - A manual test-mode selector for throw
values. - A visual display of the seven bright/dark seed sides. - A
clearly separated scoring function so the real mapping can be entered
later.

For testing, allow the developer/tester to select a throw value
manually. Mark this as test mode and do not confuse it with the final
physical seed mapping.

### 6.3 Entry

The values 5, 6, 7, 11, and 14 are confirmed as game-start/entry values.
The exact details of how entry works for every coin and whether a throw
grants another turn are still pending confirmation. Keep entry
eligibility and extra-turn behaviour configurable. Do not infer
conventional Ludo rules.

### 6.4 Safe cells

-   The X-marked cells on the original board are safe positions.
-   A coin on a safe cell cannot be killed/captured.
-   Coins belonging to different players may coexist on a safe cell.
-   Landing on an opponent's coin on a safe cell does not capture it.

### 6.5 Normal cells

-   Only one coin may occupy a normal cell.
-   Two coins belonging to the same player cannot occupy the same normal
    cell.
-   If a player lands on an opponent's coin on a normal cell, the
    earlier coin is killed/captured.
-   The captured coin returns to its own player's semicircular home.
-   The captured coin must enter the board again according to the entry
    rules.

The engine must check whether a destination is safe before applying
capture logic.

### 6.6 Player 1 route

The route below is confirmed by the game owner. Preserve the sequence
exactly. Coordinates are row number followed by column letter in the
spoken explanation, but the canonical notation used here is column
followed by row (e.g. `D1`, `C1`). The route is:

``` ts
export const PLAYER_1_PATH = [
  "D1", "C1", "B1", "A1",
  "A2", "A3", "A4", "A5", "A6", "A7",
  "B7", "C7", "D7", "E7", "F7", "G7",
  "G6", "G5", "G4", "G3", "G2", "G1",
  "F1", "E1",
  "F2", "F3", "F4", "F5", "F6",
  "E6", "D6", "C6", "B6",
  "B5", "B4", "B3", "B2",
  "C2", "D2", "E2",
  "E3", "E4", "E5",
  "D5", "C5", "C4", "C3"
];
```

After reaching `C3`: - The coin does not move to `D3`. - It must move
directly to `D4`, the centre. - The throw must be exactly `2`. - This is
a special final move.

Implement the final move as an explicit special transition, not as an
ordinary next cell in the array. Validate the exact throw requirement.

### 6.7 Other players' routes

Other players start from their respective homes and follow corresponding
routes around the same board towards the centre.

The expected route relationship is a rotation of Player 1's route around
the centre, but the exact coordinate transformation and all resulting
safe-cell interactions must be validated against the original board. Do
not publish generated routes until they have been checked.

Implement route transformation in a separate module and add tests for: -
Every generated coordinate exists. - No unintended duplicate coordinates
occur. - Start and end locations are correct. - Each route has the
intended orientation. - Special final move reaches D4 with the required
throw.

If a rotation produces an invalid coordinate or conflicts with the
original board, stop and flag it for review rather than silently
altering the path.

------------------------------------------------------------------------

## 7. Game engine requirements

Keep game logic independent of React and independent of whether a player
is human or a bot.

Suggested modules:

-   `boardConfig.ts`
-   `playerConfig.ts`
-   `pathConfig.ts`
-   `seedEngine.ts`
-   `entryEngine.ts`
-   `movementEngine.ts`
-   `captureEngine.ts`
-   `turnEngine.ts`
-   `botEngine.ts`
-   `winEngine.ts`
-   `gameEngine.ts`

### 7.1 Coin model

Each coin must have: - Unique coin ID. - Owner/player ID. - Current
coordinate, if on the board. - Path index. - State: `HOME`, `ON_BOARD`,
or `FINISHED`. - Captured status or capture event history. - Whether it
has reached the centre.

Do not represent all seven coins as one object.

### 7.2 Movement validation

Every move must be validated by the game engine before changing state.

Validate: - Correct player's turn. - Coin belongs to the active
player. - Coin is eligible to enter or move. - Throw value permits the
move. - Destination exists. - Normal cell is not occupied by a friendly
coin. - Safe-cell stacking is allowed. - Capture is allowed only on a
normal cell. - Special final movement requires exactly 2. - Finished
coins cannot move again.

### 7.3 Capturing

When a coin lands on an opponent's occupied normal cell: 1. Identify the
opponent coin. 2. Record a capture event. 3. Return the captured coin to
its owner's home. 4. Reset its path progress and board coordinate. 5.
Place the moving coin in the destination cell.

Do not capture on safe cells.

### 7.4 Winning

A player wins when all seven of their coins have reached the
centre/final state.

Do not declare victory when only one coin reaches the centre.

Show: - Winner. - Final game summary. - Number of captures. -
Restart/new game action.

Do not invent a team victory rule before Team Up rules are confirmed.

------------------------------------------------------------------------

## 8. Bot requirements

Bots are used to fill unoccupied player seats in local games.

-   Bots must use the same game engine and legal-move validation as
    humans.
-   Bots must not bypass entry rules, safe-cell rules, capture rules, or
    final movement requirements.
-   Bots should select only legal moves.
-   Use a configurable delay so bot turns are understandable.
-   Show bot activity in the UI.
-   If there are multiple legal moves, use a simple, explainable
    priority system.

Possible priorities, subject to legal move availability: 1. Complete a
legal winning move. 2. Capture an opponent on a normal cell. 3. Move a
coin from a vulnerable position. 4. Move to a safe cell. 5. Advance a
coin towards the centre. 6. Enter a new coin when appropriate.

Do not add strategic rules that violate confirmed traditional rules.

------------------------------------------------------------------------

## 9. Turn and interaction flow

Implement: - Player setup. - Turn order. - Seed throw. - Throw result
display. - Legal coin selection. - Legal destination highlighting. -
Move confirmation/animation. - Capture handling. - Next turn. - Bot turn
automation. - Game completion.

Extra-turn rules are not fully confirmed. Keep them configurable and
default to a clearly documented neutral behaviour in test mode. Do not
silently apply Ludo's extra-turn rules.

------------------------------------------------------------------------

## 10. User interface requirements

### 10.1 Screens

1.  **Home screen**
    -   Game title in Telugu and English.
    -   Start game.
    -   How to play.
    -   Settings.
2.  **Game setup**
    -   Standard game or Team Up.
    -   Total players: 2, 3, or 4.
    -   Human player count.
    -   Automatically calculated bot count.
    -   Human names.
    -   Player home assignment.
    -   Start game.
3.  **Game screen**
    -   Board.
    -   Player list and colours.
    -   Active player's turn.
    -   Seed throw control.
    -   Seven seed-result indicators.
    -   Available moves.
    -   Selected coin and destination.
    -   Capture/status messages.
    -   Test-mode throw selector.
4.  **Pass-device screen**
    -   Show next human player's name.
    -   Ask the player to take the device.
    -   Reveal the game after confirmation.
5.  **Game-over screen**
    -   Winner.
    -   Summary.
    -   Restart.
    -   Return to home.

### 10.2 Responsive layout

Desktop: - Board as the main focus. - Player status and controls beside
it.

Mobile: - Board first. - Controls below. - Player status easy to read. -
Touch targets large enough for comfortable play. - Preserve board aspect
ratio.

### 10.3 Accessibility

-   Keyboard support where practical.
-   Visible focus states.
-   Accessible labels for controls.
-   Do not communicate safe/occupied/legal status through colour alone.
-   Respect reduced-motion preferences.
-   Ensure readable text and sufficient contrast.

------------------------------------------------------------------------

## 11. Technical architecture

### 11.1 Recommended stack

**Phase 1** - React - TypeScript - Vite - SVG board rendering - CSS -
Pure TypeScript game engine - Local storage or IndexedDB for local
save/resume - Vitest for unit tests - React Testing Library for UI tests

Use the existing project conventions if a repository already exists. Do
not replace working project tooling without a reason.

### 11.2 Transport abstraction

Prepare the app for online multiplayer by separating the game engine
from communication.

Create an interface such as:

``` ts
export interface GameTransport {
  createRoom(): Promise<RoomInfo>;
  joinRoom(roomId: string): Promise<RoomInfo>;
  leaveRoom(): Promise<void>;
  sendMove(move: PlayerMove): Promise<void>;
  subscribeToUpdates(
    callback: (state: GameState) => void
  ): () => void;
  disconnect(): Promise<void>;
}
```

For Phase 1, implement `LocalGameTransport` or an equivalent local
adapter. It must not make network requests.

The game engine must not depend on a specific transport implementation.

### 11.3 Future online stack

For Phase 2, the preferred low-cost hosting approach is:

-   Frontend: Cloudflare Pages or Cloudflare Workers static assets.
-   Backend: Cloudflare Workers.
-   Real-time rooms: Durable Objects.
-   Real-time transport: WebSockets.
-   Optional persistence: Cloudflare D1.
-   Source control: GitHub.

Future online features: - Create private room. - Join via shareable
invitation link. - Room code. - Human players joining from different
regions. - Server-authoritative state and move validation. - Broadcast
moves to all players. - Reconnection after network interruptions. -
Human and bot players in the same room.

Do not build the online backend in Phase 1. Keep the architecture ready
for it.

### 11.4 Server authority and anti-cheat

For online multiplayer, the server must be authoritative: - Validate
turn ownership. - Validate seed result generation or accepted test
mode. - Validate legal movement. - Validate captures. - Validate winning
conditions. - Reject stale or duplicate moves. - Broadcast canonical
game state.

Do not trust a client-submitted full game state.

### 11.5 Persistence

Phase 1: - Save local game state using IndexedDB or local storage. -
Support resume after refresh. - Provide a clear new-game/reset action.

Phase 2: - Persist room metadata and game state only as needed. - Define
room expiry and cleanup. - Avoid collecting unnecessary personal data.

------------------------------------------------------------------------

## 12. Testing strategy

Create unit tests for:

### Board and coordinates

-   Coordinate-to-grid conversion.
-   Grid-to-coordinate conversion.
-   Cell validity.
-   Board geometry and home mapping.
-   Safe-cell configuration.

### Paths

-   Player 1 route matches the exact sequence in this PRD.
-   Route length and order.
-   Player 1 starts at D1.
-   Player 1 reaches C3 before special finish.
-   Special finish is C3 to D4.
-   Special finish requires exactly 2.
-   Other player paths are validated before use.

### Seed engine

-   Seven seeds are represented.
-   Bright/dark sides render correctly.
-   Configurable score mapping works.
-   Manual test mode returns the selected value.
-   Unknown combinations are not assigned invented scores.

### Occupancy and capture

-   Multiple players can occupy a safe cell.
-   No capture occurs on a safe cell.
-   One coin maximum on a normal cell.
-   Same-player collision is rejected.
-   Opponent coin on a normal cell is captured.
-   Captured coin returns to its owner's home.
-   Captured coin can re-enter according to entry rules.

### Players and turns

-   Human/bot counts are calculated correctly.
-   2-, 3-, and 4-seat setups work.
-   Pass-and-play transitions correctly.
-   Bot uses the same legal-move validation.
-   Bot cannot move during a human turn.
-   Human cannot act during a bot turn.

### Winning

-   One finished coin does not win.
-   Seven finished coins trigger victory.
-   A finished coin cannot move again.
-   Team victory remains disabled/configurable until confirmed.

### UI

-   Setup selections update bot count.
-   Legal moves are highlighted.
-   Safe cells are visually identifiable.
-   Pass-device screen works.
-   Board scales on mobile.
-   Refresh/resume restores local game state.

------------------------------------------------------------------------

## 13. Delivery phases

### Phase 1A -- Board and route prototype

-   Recreate original board.
-   Add coordinate labels.
-   Add home extensions.
-   Add X-marked safe positions from verified reference.
-   Render Player 1 route.
-   Validate route programmatically.

### Phase 1B -- Local game

-   Setup for 2, 3, and 4 total players.
-   Select human count.
-   Automatic bot allocation.
-   Seven coins per player.
-   Seed test mode.
-   Entry and movement.
-   Safe-cell and capture logic.
-   Pass-and-play.
-   Bot turns.
-   Winning condition.

### Phase 1C -- Quality

-   Responsive UI.
-   Animations.
-   Save/resume.
-   Accessibility.
-   Automated tests.
-   Fix edge cases.

### Phase 2 -- Online multiplayer

-   Cloudflare deployment.
-   Room creation.
-   Invitation links.
-   Durable Object game rooms.
-   WebSocket synchronization.
-   Server-authoritative validation.
-   Reconnection and room cleanup.

### Phase 3 -- Expansion

-   Confirmed Team Up rules.
-   More bot difficulty levels.
-   Game history.
-   Optional player profiles.
-   Leaderboards or spectator features if needed.

------------------------------------------------------------------------

## 14. Open questions and assumptions register

The following details are not fully confirmed. Keep them configurable
and do not invent answers.

  -----------------------------------------------------------------------
  Item                    Current understanding   Status
  ----------------------- ----------------------- -----------------------
  Seed score mapping      Seven seeds,            Incomplete
                          bright/dark sides; 5,   
                          6, 7, 11, 14 are entry  
                          values; all-dark result 
                          is 14                   

  Entry behaviour         Entry values permit     More detail needed
                          game start              

  Extra turns             Not confirmed           Open

  Safe-cell coordinates   X marks on original     Must verify from
                          board                   original image

  Other player paths      Expected to correspond  Validate
                          to rotated Player 1     
                          route                   

  Team coin count         Whether seven per       Open
                          player or seven per     
                          team                    

  Team turn order         Not confirmed           Open

  Teammate capture rules  Not confirmed           Open

  Team winning condition  Not confirmed           Open

  Exact 2--4 player seat  Homes are               Define consistently
  allocation              top/right/bottom/left   
  -----------------------------------------------------------------------

When a rule is unresolved: 1. Add a configuration option or a clear
TODO. 2. Add a test for the confirmed behaviour only. 3. Do not present
the guessed behaviour as traditional gameplay. 4. Ask the product owner
for clarification before finalizing that rule.

------------------------------------------------------------------------

## 15. Instructions to the development agent (Claude)

Before writing code:

1.  Inspect the existing repository and its package scripts.
2.  Inspect all supplied board/reference images.
3.  Summarize the existing project structure.
4.  Identify any ambiguity or conflict between the current code and this
    PRD.
5.  Create a concise implementation plan.
6.  Preserve working code and project conventions.

During implementation:

-   Work in small, verifiable phases.
-   Keep the game engine independent from UI.
-   Do not put all game logic in one React component.
-   Do not invent traditional rules.
-   Do not silently alter Player 1's path.
-   Do not replace the board with a Ludo board.
-   Do not add unnecessary packages or infrastructure.
-   Do not build online multiplayer in Phase 1.
-   Run tests after each meaningful phase.
-   Fix errors before proceeding.
-   Keep documentation and configuration updated.

At completion, provide: - Implemented features. - Features still
pending. - Rules that require owner confirmation. - Test results. - How
to run locally. - How to build for production. - Future online migration
notes.

**Acceptance principle:** The digital game must preserve the traditional
Chintapikkala Aata board and confirmed rules. A visually polished but
rule-inaccurate Ludo-like game is not an acceptable result.
