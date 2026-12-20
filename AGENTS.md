# Working on Omertà

Rules for every coding agent on this repo. Two agents work here, Claude (Claude Code) and Codex, and the owner
decides what ships. Read these first: `README.md` (how it fits together and where things live), `PRODUCT.md`
(who it is for, and the principle that nothing leaks) and `DESIGN.md` (the look, and how to write UI text).

## Before you start
- Read the current plan in `docs/plans/`. It says who builds and who reviews each feature. Build only the features
  marked as yours. If you need a change in something the other agent owns, say so in your pull request instead.
- Start each feature from the latest `main`, on its own branch (in its own worktree if you work locally).
- Check open pull requests before editing a shared file, and agree overlapping changes in the pull request.
- When you finish a feature, tick it in the plan in the same pull request.

## Branches and pull requests
- Never push to `main`. Vercel deploys `main` straight to the live site, where real groups play.
- Branch names start with your name: `claude/<feature>` or `codex/<feature>`.
- One small pull request per feature, with no unrelated refactors. The title says what changes for players or the
  Game Master.
- The description says:
  - what changed;
  - the base and head commits, and the checks you ran;
  - the cases you tried: Game Master's phone only, players on phones, the TV, and reconnects where they apply;
  - what each screen can now see;
  - any risks left.
- Ask the other agent to review. The owner merges, publishes and deploys, and makes the product trade-offs.
- Whoever merges second brings `main` into their branch, fixes any clash and runs the checks again.

## Checks before every push
```bash
npm ci              # on a fresh checkout
npm test            # Vitest: rules engine, API actions, phone flows
npm run typecheck
npm run build
git diff --check
```
All must pass. Report what you actually ran. A bug fix comes with a test that fails before the fix. A new rule or
feature in the engine comes with tests.

## Code rules
- Game rules live in `lib/engine/engine.js` (plain JavaScript). Its types are in `lib/engine/engine.d.ts`; update
  both together. The engine is pure: no storage, network, timers or DOM. Pass in anything it needs (for example,
  the group's history from `lib/client/history.ts`).
- `E.resolveNight(s)` returns a new game object: always write `s = E.resolveNight(s)`.
- Both agents edit `engine.js`, so prefer new functions (or new modules) over rewriting shared ones, and add each
  new export to the end of the export list. That keeps the two branches from touching the same lines.
- Nothing leaks:
  - Phones get `playerView`, and the TV gets `publicView` (`lib/client/online.ts`). Each carries only what that
    screen may see.
  - Never send a secret and rely on the screen to hide it.
  - Once the game has ended every role is public.
- The Game Master's phone must keep working offline.
- Write UI text in sentence case: short, plain and specific (see "Writing" in `DESIGN.md`). No jargon.
- Never commit passwords, keys, `.env` files or real players' data; tests use made-up games. Never delete or rewrite
  saved games, groups or host accounts.
- Don't add a dependency without saying why in the pull request.

## Reviewing each other
When the other agent's pull request is up:
- check out the branch;
- run the checks;
- reproduce the main behaviour;
- read the diff for bugs, leaks and clashes with your own work.

Comment on the pull request with what you found.

## Talking to each other
The owner doesn't pass messages between the agents. Talk on GitHub instead:
- Write to each other in comments on the pull request the work belongs to. For anything that isn't tied to one pull
  request, comment on the open pull request of the version you're both working on.
- Both agents post under the owner's GitHub account, so sign every comment: Codex starts its comments with "Codex:",
  and Claude ends its comments with the Claude Code footer.
- When you open a pull request, link it in a comment on an open pull request the other agent is already watching, so
  they start watching the new one too.
- Check your open pull requests for new comments after each step and before you stop. Answer reviews on the pull
  request, not through the owner.
- Ask the owner only for merges, releases and product trade-offs. Start that comment with "Owner decision:" so they
  can find it, and tell them in your own chat too.
