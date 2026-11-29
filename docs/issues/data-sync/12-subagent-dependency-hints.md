# 12: Sub-Intelligence Dependency Hint

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** In sub-intelligence classification, if a sub-intellectual reference MCP Servers or skills exist on the machine, do not exist at a remote end, and lines indicate that missing items are indicated, e.g., "Deficit at a remote end" MCP@github: "The skills are missing at the far end: code-review". Users can then push dependency in the same window first. (b) The hint does not prevent the delivery; When you rely on a push-out, the hint disappears automatically with re-comparison.

**Blocked by:** [06: MCP Server classification](06-mcp-category.md),[09: Sub-Intelligence Classification and New Synchronization Channel](09-subagent-category-sync-channel.md)

## Acceptance criteria

- [x] It's from the sub-intelligence of the relationship. `mcpServers` and `skills` fields, only run-time supported string names; The object form is not dependent on action.
- [x] Do you have it at both ends? From the same window? MCP and skills classification, do not add a list of machines and targets RPC Request. Matches the alignment rules for each of the two categories, i.e., the name to lowercase.
- [x] Only when the in-house classification list is available that is dependent and not available in the target-end list; In-house skills, skills provided by plugins / MCP Don't hint. The type of dependency is not judged when the machine or target-end list of a category is not ready and loading failed.
- [x] Missing entries are written in line descriptions, and multiple missing items are shown in one line; Line status and default selection are not affected.
- [x] MCP , or the sub-intellectual classification is recalculated on the basis of the latest target-end list.
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Seam 2: Injecting dependent sub-intelligence with different inner/ target end MCP / Skills list, acquitting the text; (a) Non-indication of dependence not included in the list; (a) The removal of the dependency aftertipation has disappeared; The hint does not affect the selection.

## Comments

- 2026-10-17 Additional amendments 12b(b)decisions.md Article 21: The original achievement will be based only on the target end list, built-in skills, skills provided by plugins / MCP It is not possible to get a better picture of the situation, but it is not possible to get a better picture of it. Change to the list of in-house and remote lists without hints; This class is not judged when the list is not ready.
