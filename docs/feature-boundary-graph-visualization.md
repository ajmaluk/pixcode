# Feature Boundary Graph Visualization

## Goal

Provide a readable view of the `feature-boundary-planner` semantic graph in `@pixcode/dev-docs`, replacing viewing large graphs in the conversation area. The page directly reads `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml`, allowing developers to trace UI entry points, state owners, services, persistence, and delivery boundaries from capability nodes.

## Product Boundaries

- The graph uses YAML as its sole data source; the page parses YAML at build time and does not maintain a second hand-written copy of node relationship data.
- By default it displays the complete semantic graph, supports locating nodes by keyword, narrowing edges by relationship level, and retains canvas zoom, pan, and fit view.
- After a node is selected, only first-order neighbors are highlighted, and the detail panel displays node type, ID, aliases, documents, code seeds, invariants, and direct relationships.
- Endpoints referenced in YAML but not declared in `nodes` are displayed as "undeclared endpoints" and product semantics are not automatically added.
- The page is read-only, does not modify YAML, and does not interpret static reachability as a new product dependency.

## Implementation Constraints

- Use the existing `@xyflow/react` and dev-docs theme tokens, compatible with light/dark themes and narrow-screen layouts.
- When graph loading fails, a clear error state is displayed; layout is calculated in the background, and the first screen displays a loading state.
- Node and detail interactions must support keyboard operation; selected state is exposed through `aria-live`.
- Relationships and node types use stable color/text combinations and must not rely on color alone to convey meaning.

## Verification Evidence

- Unit tests verify node/edge counts after YAML parsing, retention of undeclared endpoints, and direct neighbor calculation.
- `@pixcode/dev-docs` typecheck, lint, unit test, and production build must pass.
