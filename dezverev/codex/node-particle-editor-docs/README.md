# Node Particle Editor Documentation Set

This doc set records how Babylon.js' Node Particle Editor works and how its code can be reused for Codex-generated particle authoring.

Primary code areas:

- Editor UI: `packages/tools/nodeParticleEditor`
- Runtime graph API: `packages/dev/core/src/Particles/Node`
- Classic particle conversion helper: `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.helper.ts`

## Recommended Reading Order

1. [Architecture And Lifecycle](./01-architecture-and-lifecycle.md)
2. [Authoring Graph Model](./02-authoring-graph-model.md)
3. [Block Catalog](./03-block-catalog.md)
4. [Serialization And Validation](./04-serialization-and-validation.md)
5. [Codex Generation Playbook](./05-codex-generation-playbook.md)

## Main Conclusion

The reusable surface is the core node-particle graph API, not the React editor. Codex should generate `NodeParticleSystemSet` graphs with typed `NodeParticleBlock` instances, validate by building them against a Babylon `Scene`, and then serialize the set for editor handoff.

The editor is still important because it shows:

- The user-facing block vocabulary and categories.
- How block properties are surfaced.
- How graph layout, frames, undo/redo, save/load, and preview are layered around the core graph.
- How valid graphs become running particle systems.

