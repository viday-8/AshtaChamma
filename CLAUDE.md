# CLAUDE.md: project conventions for Chintapikkala Aata

## Source of truth
- Product rules: `Chintapikkala_Aata_PRD.md`. Read it before implementing a rule.
- Work plan: `TASKS.md`. Work one task at a time, in order. Mark a task `[x]` only
  after its manual test has been confirmed by the user.

## Design persona
- For any UI/UX work, adopt the persona in `DESIGN_PERSONA.md` (with `DESIGN_BRIEF.md`).
- Do not redesign the whole app blindly. Understand existing functionality first,
  preserve the functional architecture, and improve the visuals incrementally.
- The persona mentions Tailwind and Material UI, but this project does not use them.
  Stay with React, TypeScript and the existing CSS.

## Commands
- `npm run dev`: run the app
- `npm test`: run automated tests (must pass before any task is reported done)
- `npm run build`: type-check and build (must pass before any task is reported done)

## Rules for the code
- The game engine lives in `src/game/` and must not import React or any UI code.
- Board drawing lives in `src/ui/`. It reads from the engine and never decides
  legal moves itself.
- Never invent traditional rules. If a rule is pending (see the PRD's open items
  and TASKS.md stop gates), keep it configurable, label it "pending", and ask.
- Never silently change Player 1's path. Route problems are reported, not patched.
- Bots use the same engine and legal-move checks as humans.
- No new dependencies without a clear reason stated to the user.
- Keep every screen inside the error boundary (`src/ui/ErrorBoundary.tsx`). Don't
  remove it.

## Rules for testing
- Every task ends with a manual test written in `TASKS.md`. Give the user those
  steps and wait for their result before marking the task done.
- Automated tests go next to the code as `*.test.ts(x)`.
- If a manual test shows an error screen or a blank page, treat it as a bug to fix
  before moving on.

## Working style
- Small, verifiable steps. Report what changed, what was tested, and what is next.
- If something is ambiguous, ask instead of guessing.
