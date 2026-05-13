# Repository Ground Rules

## Fork purpose

This is a **reference mirror** of `BabylonJS/Babylon.js`, not a Babylon dev workspace. It is kept up-to-date with upstream Babylon source so that agents (Claude, Codex, Copilot) can read it while helping us build *other* projects on top of Babylon. Do not run `npm install`, lint, build, or test commands here — files that support those workflows have been pruned. See `dezverev/claude/prune/README.md` for the prune manifest and the upstream-sync workflow.

## Codex ground rules

These instructions apply to the whole repository.

1. Save all Codex-created work under `dezverev/codex/` unless the user explicitly says otherwise.
2. The only standing exceptions are this `AGENTS.md` file and files required for Codex configuration or operation.
