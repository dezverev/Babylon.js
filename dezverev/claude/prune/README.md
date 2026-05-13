# Babylon.js Doc-Fork — Prune Tooling

This directory is **the** tooling that defines this fork's purpose.

## What this fork is

A reference mirror of `BabylonJS/Babylon.js`, pruned of files that exist only
to serve Babylon's own dev/build/test/CI pipelines. The goal is to keep
Babylon source readable for AI agents (Claude, Codex, Copilot) helping us
build *other* projects on top of Babylon — not to develop Babylon itself.

Do not run `npm install`, lint, build, or test commands here. This tree
won't build; that's intentional.

## Files

- `manifest.txt` — paths and globs to delete. Edit this to change what's pruned.
- `prune.mjs` — idempotent Node script that applies the manifest.
- `README.md` — this file.

## Sync workflow

After upstream Babylon changes, refresh the fork in four steps:

```sh
git fetch upstream
git merge upstream/master
node dezverev/claude/prune/prune.mjs
git add -A && git commit -m "chore: sync upstream + re-prune"
```

The script is idempotent: anything new that upstream added inside a pruned
directory is re-deleted automatically. Running the script twice in a row is
a no-op.

## Inspecting what would change

Always safe to run:

```sh
node dezverev/claude/prune/prune.mjs --dry-run
```

Prints the set of tracked files that *would* be removed. Use `--verbose` to
see per-pattern hit counts (already on for dry-run).

## Manifest format

- One pattern per line. `#` starts a comment. Blank lines ignored.
- A line with no glob chars matches either an exact file path or, if it
  refers to a directory, every file inside that directory (recursive).
- `**` matches any path segments. `*` matches any non-slash chars.

Examples:

```text
# Delete a single file
package-lock.json

# Delete a directory recursively
.azure-pipelines

# Delete every per-package build tsconfig under packages/
packages/**/tsconfig.build.json
```

## When upstream changes

Two situations to watch for after `git merge upstream/master`:

1. **A new top-level package or directory appears.** Decide whether it's
   reference material (leave it) or noise (add to manifest, commit).
2. **A pattern in the manifest no longer matches anything.** The script
   logs `notice: no matches for <pattern>`. Either upstream removed the
   file (you can remove the manifest line), or upstream renamed it (find
   the new name and update the line).

## Upstream remote

The sync workflow assumes a remote named `upstream` pointing at
`BabylonJS/Babylon.js`. One-time setup:

```sh
git remote add upstream https://github.com/BabylonJS/Babylon.js.git
```

Confirm with `git remote -v`.

## Design doc

See `dezverev/claude/specs/2026-05-12-babylon-doc-fork-design.md` for the
original design rationale and the full scope decision.
