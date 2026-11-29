# Git Graph

Git Graph is the read-only commit-graph entry in the Git operations dropdown menu, used to view the current repository's recent commits, branch lanes, merge edges, and refs.

## Design boundaries

- The UI consumes structured data in pages only through `IGitService.getCommitGraph({ workspacePath, maxCount, skip })` and does not call the Git CLI directly.
- The services/repo layer uses `git log --all --topo-order --date-order` to read commits, parents, refs, authors, and times.
- `layoutGitGraph(commits)` is a pure function: it takes topo/date-sorted commits as input and outputs row coordinates, lanes, edge paths, and truncation state.
- The SVG renderer is responsible only for presenting nodes, lines, hover, selected state, and ref chips; an off-window parent is shown with a dashed edge to indicate truncation.
- The UI uses the `DESIGN.md` semantic tokens, avoiding new graphics libraries and staying compatible with desktop and Web themes.
- The dialog keeps a fixed height. With few commits, the left graph-rail column background and right separator extend to the bottom of the list's visible area; nodes and edges do not stretch. With many commits, the list scrolls as a whole and the graph rail stays aligned with the commit rows.

## Current limitations

- By default each page loads 50 commits; after clicking "Load more commits", the next page is read through `skip`; the repo layer allows at most 200 per page.
- The current entry is a dialog view; infinite scrolling, search, checkout, and diff linkage are not provided for now.
- An empty repository returns an empty list and the UI shows the empty state.
