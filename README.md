# Chintapikkala Aata

A digital version of the traditional Telugu board game. See `Chintapikkala_Aata_PRD.md` for the rules
and `TASKS.md` for the test plan.

## Run it

```bash
npm install
npm run dev          # the game at http://localhost:5173
npm test             # all automated tests
npm run build        # production build into dist/
```

## Online play

Online rooms need the room server running locally (it uses Cloudflare Workers and Durable Objects,
simulated by Wrangler):

```bash
npm run api:dev      # room server at http://127.0.0.1:8787
npm run dev          # in a second terminal
```

Open the game, choose **Online play**, create a room, then open the invite link in another browser
window or device. Bots are run by the server. The game starts once every human seat has joined.

To deploy the game and API together, build the frontend and run `npx wrangler deploy` from the
repository root. The root `wrangler.toml` serves `dist/` and routes `/api/*` to the Worker, so the
live count works on the same origin without setting `VITE_API_URL`. Use `server/wrangler.toml` only
for local API development (`npm run api:dev`).

## Project layout

- `src/game/`: the pure game engine (rules, paths, seeds, bots). It has no React code.
- `src/ui/`: the board and screens.
- `src/net/`: the transport interface, with a local implementation and a WebSocket client.
- `server/`: the room server (Durable Object, pure room logic, Worker entry point).
- `reference/`: put the original board images here (gate G1).

## Open rules (see TASKS.md, "Stop gates")

Safe cells (G1), the full seed scoring (G2), entry and extra-turn details (G3), the other seats'
routes and seat layout (G4), and Team Up rules (G5) are not confirmed. Each one is either
configurable, marked as pending, or left empty. Nothing has been invented.
