# Codex Docs

This folder contains Codex-authored source notes for this fork. The original set focused on `packages/tools`; it now also includes compact bridge notes cross-referenced against `dezverev/claude/docs` and the broader Codex engine docs in `../engine-docs`.

## Reading Order

1. [Packages Tools Overview](./packages-tools-overview.md)
2. [Packages Tools Package Notes](./packages-tools-package-notes.md)
3. [Packages Tools Development And Testing](./packages-tools-development-and-testing.md)
4. [Packages Tools Claude Additions](./packages-tools-claude-additions.md)
5. [Public Packages And Distribution](./public-packages-and-distribution.md)
6. [Claude Docs Cross-Reference](./claude-docs-cross-reference.md)
7. [Foundations Overview](./foundations-overview.md)
8. [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md)

## Scope

These notes are based on local source inspection plus a cross-reference pass against `dezverev/claude/docs`. They are meant to help future implementation, review, and debugging work find the right package, entrypoint, command, runtime subsystem, and gotcha quickly.

The notes do not replace public Babylon.js documentation. They emphasize internal package boundaries, repo-local build behavior, Vite bootstrap paths, test wiring, and current source quirks.

For deeper engine internals, use `../engine-docs/README.md`. For more detailed class-by-class notes, use `../../claude/docs/README.md`.

## Primary Source Anchors

- Tool packages: `packages/tools`
- Root scripts: `package.json`
- TypeScript path aliases: `tsconfig.json`, `tsconfig.build.json`, `tsconfig.devpackages.json`, `tsconfig.smartFilters.json`
- Nx settings: `nx.json`
- Browser test configuration: `playwright.config.ts`, `playwright.devhost.config.ts`, `playwright.browserstack.config.ts`
- Unit test configuration: `vitest.config.mts`
- Public package wrappers: `packages/public/@babylonjs/*`, `packages/public/umd/*`
- Claude source docs: `dezverev/claude/docs`
- Codex engine docs: `dezverev/codex/engine-docs`
