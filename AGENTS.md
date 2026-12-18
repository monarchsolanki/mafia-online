# Working on Omertà

Read PRODUCT.md and DESIGN.md before changing gameplay or UI. See [the v2.1 plan](docs/v2.1.md) for owners, acceptance criteria and integration order.

## Collaboration

- Start each feature from updated main in its own worktree. Use codex/<feature> or claude/<feature> and one pull request per feature. Never push directly to main or overwrite someone else's changes.
- Check open PRs before editing shared files. Coordinate overlapping changes in the PR and leave unrelated refactors out. The second author resolves conflicts and reruns checks.
- Ask Monarch before publishing, messaging others, deleting work, merging or deploying unless already authorized for that action. Monarch decides product tradeoffs and approves merges.
- Ask the other agent to review the diff and reproduce the main behavior. Include the base and head revisions, checks run, remaining risks and next step in the handoff. Use PRs as the shared work record.

## Implementation and verification

- Keep passwords, tokens, keys and private data out of code, logs, fixtures and PRs. Use synthetic games for tests.
- Keep the host playable offline. Only send public information to shared screens and each player's own permitted information to their phone. Never rely on the UI hiding secrets.
- Add regression tests for bugs and behavior tests for new rules. Keep engine declarations in sync with changes to the public API.
- Use Node 20+ and npm ci for a fresh checkout. Before pushing, run npm test, npm run typecheck, npm run build and git diff --check. Fix failures first. Report what was actually verified.
- For gameplay changes, exercise relevant host-only, mixed phone and shared TV paths, including reconnects where applicable.
