# Working on Omertà

Rules for every coding agent on this repo. Two agents work here, Claude (Claude Code) and Codex, and the owner
decides what ships. Read these first: `README.md` (how it fits together and where things live), `PRODUCT.md`
(who it is for, and the principle that nothing leaks) and `DESIGN.md` (the look, and how to write UI text).

## Before you start
- Read the current plan in `docs/plans/`. It says who owns each feature. Build only the features marked as yours.
  If you need a change in something the other agent owns, say so in your pull request instead of making it.
- Start from the latest `main`, and bring `main` into your branch again before you open a pull request.
- When you finish a feature, tick it in the plan in the same pull request.

## Branches and pull requests
- Never push to `main`. Vercel deploys `main` straight to the live site, where real groups play.
- Branch names start with your name: `claude/...` or `codex/...`.
- One small pull request per feature. The title says what changes for players or the Game Master.
- The description says what changed and how you tested it.
- Only the owner merges.

## Checks before every push
```bash
npm test            # Vitest: rules engine, API actions, phone flows
npm run typecheck
npm run build
```
All three must pass. A bug fix comes with a test that fails before the fix. A new rule or feature in the engine
comes with tests.

## Code rules
- Game rules live in `lib/engine/engine.js` (plain JavaScript). Its types are in `lib/engine/engine.d.ts`; update
  both together. The engine is pure: no storage, network, timers or DOM. Pass in anything it needs (for example,
  the group's history from `lib/client/history.ts`).
- `E.resolveNight(s)` returns a new game object: always write `s = E.resolveNight(s)`.
- Both agents edit `engine.js`, so add new functions rather than rewriting shared ones, and add each new export to
  the end of the export list. That keeps the two branches from touching the same lines.
- Nothing leaks. Phones get `playerView`, and the TV gets `publicView` (`lib/client/online.ts`). Each may carry
  only what that screen is allowed to see. Once the game has ended every role is public.
- Write UI text in sentence case: short, plain and specific (see "Writing" in `DESIGN.md`). No jargon.
- Never commit passwords, keys or `.env` files. Never delete or rewrite saved games, groups or host accounts.
- Don't add a dependency without saying why in the pull request.

## Reviewing each other
When the other agent's pull request is up, review it: check out the branch, run the three checks, and read the
diff for bugs, leaks and clashes with your own work. Comment on the pull request with what you found.
