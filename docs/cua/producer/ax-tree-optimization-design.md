PixCode CUA AX Tree Optimization Proposal
This document gives the complete optimization proposal for the PixCode Computer Use (CUA) AX tree, covering data collection, cross-platform normalization, model-visible format, stable node identity, full/delta/no-change states, complex Web tree pruning, post-action verification, persistence recovery, migration, and quantified acceptance. The proposal is based on real Calculator, TextEdit, System Settings, and Chrome trajectory analysis from PixCode CUA.

Core conclusion: the target architecture retains PixCode's execution-safety and cross-platform contracts such as state_id, window owner, coordinate systems, and stale validation, while adopting a hierarchical semantic representation and true incremental patches to reduce model context cost.

1. Measured Baseline

The following are current-state measurements of PixCode CUA on real-device trajectories:

| Scenario                | PixCode CUA measured                                              |
| ----------------------- | ----------------------------------------------------------------- |
| Calculator full         | About 9,435 characters / 58 elements                              |
| Calculator small change | 9,351–11,684 characters (still dumps the full tree)               |
| TextEdit full           | 3,636 characters / 29 elements                                    |
| TextEdit no-change      | Still returns a full tree of about 3.6–4 KB                       |
| Complex browser page    | 5,015–8,757 characters (quality cannot be judged by length alone) |

In one PixCode Calculator session, 11 results carrying state_id totaled 112,279 characters, averaging about 10,207 characters each. PixCode's changes are currently only an attached summary and do not replace the full elements. 2. Differences Between the Two Model Formats
2.1 Target Format: Hierarchical Text DSL
Target full DSL (complete specification in section 8)
@state s-4 mode=full app=Calculator window=main
0 window "Calculator"
1 region "Keypad"
6 text "Display" value="46"
14 button "All Clear" [press]
23 button "7" [press]
Target delta DSL
@state s-5 base=s-4 mode=delta
~ 6 value="7"
~ 14 name="Clear"
The target format preserves parent-child relationships with indentation, uses consecutive indices as action handles, and inlines role, selected/editable/expanded, Description, Help, ID, and Secondary Actions into a single line. Small changes are expressed with +, ~, and removed ID ranges; no change returns only no-change and focus. This format faces the model and does not carry the cross-process structured contract.
2.2 Current State: Flat JSON Snapshot
PixCode compact state
{
"state_id": "s-3",
"focused_element": 18,
"readable_text": ["Untitled"],
"elements": [
{
"index": 18,
"kind": "textarea",
"name": "First Text View",
"editable": true,
"focused": true
}
],
"changes": {
"added": [],
"removed": []
}
}
PixCode's app, window, state, coordinate space, elements, changes, and action outcome boundaries are clear; kind shields macOS AX, Windows UIA, and Linux AT-SPI differences; state_id + index supports stale-snapshot protection. But the flat array loses parent-child context, JSON keys repeatedly consume tokens, changes and full elements are returned together, and top_candidates plus long natural-language guidance may follow. 3. Current Core Problems
3.1 changes Is Not Incremental
Current PixCode state flow
S0: full compact elements
│
▼
action
│
▼
S1: full compact elements

- changes.added/removed
- top_candidates duplicated elements
- static natural-language guidance
  Even when added_count and removed_count are both 0, the whole tree is repeated. The settled state carried by action results could have saved one get_app_state, but feeding back the full state cancels the context benefit.
  3.2 Node Identity and Stale Fingerprint Are Conflated
  The existing element fingerprint contains role, title, value, and coarse bounds, and is used both for diff identity and for action stale/TOCTOU validation. In TextEdit, the same textarea with only its value changed is expressed by changes as removed + added; that is not a node replacement but a state update. The two uses must be split apart.
  3.3 Flattening Loses the Semantic Parent Chain
  Repeated "OK", "Edit", and "More" controls need a parent node, row, dialog, toolbar, or section to be distinguished. PixCode compact retains only flat kind/name; the model must guess context from index, top_candidates, or position hints, and cannot directly express "which region a button belongs to".
  3.4 The Budget for Complex Web Trees Is Filled by Containers
  On a measured PixCode Chrome search-results page, 56 of 80 elements were AXGroup, 75 had no valid name/value, and truncated=true. Information-free containers fill the node cap first, and real link/text/button elements may be cut off; the opposite extreme is retaining too many duplicate links and long tracking URLs, letting single-page volume run out of control.
  3.5 Static Guidance Repeatedly Enters Results
  A single Calculator result prepends about 728 characters of guidance; a TextEdit menu-only failure trajectory totals 3,741 characters, of which about 2,453 characters are policy guidance, 66%. This content belongs in the skill/tool description or structured diagnostic codes and should not repeat with every state.

4. Target Architecture
   AX target architecture
   macOS AX / Windows UIA / Linux AT-SPI
   │
   ▼
   normalized semantic tree
   │
   ┌─────────┴──────────┐
   ▼ ▼
   stable node identity material fingerprint
   full/delta alignment stale/TOCTOU validation
   │ │
   ▼ ▼
   semantic pruning action verification
   │
   ▼
   snapshot engine
   ├─ full
   ├─ delta
   └─ no_change
   │
   ├─ structured JSON: process/storage/replay/tests
   └─ compact DSL: model context
   The internal structured contract and the model presentation layer are separated: JSON is the fact and recovery protocol, and the DSL is the token-optimized model view. Both are generated from the same semantic snapshot; two sets of behavior logic are not maintained.
5. State and Node Model
   5.1 Snapshot identity
   Only a full observation generates and exposes a new session state_id to the model. delta/no_change do not mint a new id: the model reuses the session state_id held from its last full observation (implementation in `AccessibilitySession.lastStateId()`); the broker still maintains base_state_id internally for diffing but does not expose that broker counter id to the model (it is an independent counter that the targeting resolver cannot resolve). A delta must declare base_state_id; the caller can apply the patch only while holding the base. Compaction, reconnect, process recovery, cross-page navigation, or base loss forces full.
   5.2 Stable node identity
   Add an opaque node_id to identify the same semantic node across snapshots. Prefer a backend stable native identifier; when unavailable, compose it from window identity, accessible path, stable role/name, and a sibling discriminator. node_id does not contain value, focus, selected, or temporary bounds.
   5.3 Material fingerprint
   The material fingerprint continues to contain role, title/value, enabled, bounds, and necessary capabilities that affect action safety, used for re-reading before actuation and for stale judgment. It does not participate in delta identity. index remains a short alias within the current snapshot; actions still submit state_id + index/node_id.
   Node contract
   {
   nodeId: "ax:window-3642:path-1.2.18",
   index: 18,
   parentNodeId: "ax:window-3642:path-1.2",
   kind: "textarea",
   name: "First Text View",
   value: "hello",
   capabilities: ["edit", "focus"],
   state: { focused: true },
   materialFingerprint: "mfp:..."
   }
6. Full, Delta, and No-change
   delta response
   {
   "schema_version": 3,
   "state_id": "s-5",
   "base_state_id": "s-4",
   "mode": "delta",
   "updated": [
   {
   "node_id": "calc:display",
   "index": 6,
   "changes": {"value": "7"}
   }
   ],
   "added": [],
   "removed_node_ids": [],
   "focus": null
   }
   full. Return a pruned full snapshot on first observation, when the base is unavailable, when window identity changes, on page/document navigation, on large-proportion node rebuilds, or when the schema version changes.
   delta. Within the same window/document and when the changed-node proportion is below the threshold, return only added, updated, removed, focus, selection, and readable text patches. The initial suggested threshold is estimated patch characters below 40% of full; the final threshold is determined by trajectory evaluation, not a hard-coded rule of thumb.
   no_change. When the semantic tree, focus, selection, and key readable text are all unchanged, return only state_id, base_state_id, mode=no_change, the repeated-observation count, and one necessary next-action sentence. Target length no more than 200–300 characters.
   checkpoint. Send a full checkpoint when consecutive deltas reach a fixed count, when the context is about to compact, on a mobile replay gap, when the caller explicitly requests it, or when the server judges base risk to have risen. A delta must never depend on renderer-local state the caller cannot recover.
7. Semantic Pruning and Hierarchy Retention
   The pruning order changes from "node appearance order" to "information value". First retain focused, editable, pressable, selectable, selected/checked, and error/status nodes; then retain text/link/button/menuitem with readable name/value; then complete the shortest parent chain for retained nodes. Pure layout containers fold into section/container summaries by default and are retained only when they serve disambiguation.

Node type

Default policy

Exception

focused/editable/actionable

Always retain

Secure field values must be masked

selected/checked/error/status

Always retain state

Merge duplicate states

text/link/button

Retain when name/value present

Merge duplicate links

group/container

Fold or omit

Retain a summary when serving as parent disambiguation

offscreen/invisible

Omit by default

Retain scrollable targets or menus on demand

disabled

Low priority

Retain when the user is dealing with the disable reason

The budget changes from a fixed node count to a character/token budget combined with semantic quotas. Responses should include omitted_counts_by_kind, truncated_reason, and callable get_element_subtree(node_id) / get_more_elements(cursor). 56 empty AXGroups must not be allowed to seize the entire budget. 8. Model-Visible DSL
The model layer uses a stable text DSL with no platform prefixes that retains the shortest parent chain. The complete JSON is still held internally. The DSL is only a serializer, not a new source of truth.
Suggested full DSL
@state s-4 mode=full app=Calculator window=main
0 window "Calculator"
1 region "Keypad"
6 text "Display" value="46"
14 button "All Clear" [press]
23 button "7" [press]
@focus none
@omitted container=4 disabled=1
Suggested delta DSL
@state s-5 base=s-4 mode=delta
~ 6 value="7"
~ 14 name="Clear"
@focus none
The DSL retains index, kind, name/value, key states, and capabilities; Help and native role are fetched by subtree; actions are already returned unconditionally in compact, and bounds are no longer exposed to the model. Long URLs retain an origin/path summary by default with tracking queries removed; the full value is requested only when the user is explicitly dealing with a URL. 9. Merging Action Results and Observation
PixCode's current post-action settled state is the right direction, but the returned content should become action_outcome + delta/no_change. Action execution, verification, and post-observation remain within the same transaction/lock semantics, avoiding reintroducing TOCTOU for the sake of token optimization.
Action result
{
"action_outcome": {
"status": "verified",
"target_node_id": "calc:equals"
},
"state": {
"state_id": "s-6",
"base_state_id": "s-5",
"mode": "delta",
"updated": [
{"node_id": "calc:display", "changes": {"value": "46"}}
]
}
}
If return_state=none, return only the outcome and an explicit state_available=false; if the action has no effect, return no_change + a no_effect reason; if the window closes, permission falls back, or the base is invalid, return a structured recovery code without repeating a long policy explanation. 10. Browser and Large-Tree Strategy
Input, expansion, selection, and local loading within the same document may use delta; cross-URL/document navigation defaults to full. The judgment basis is not the App name but document identity, root signature, and node reuse rate.
Web pruning needs additional rules: merge the image link/title link of the same card; empty groups retain only the necessary parent chain; URLs drop tracking queries; long aggregated text is split into text nodes by source; prioritize viewport, focused, interactive, and selected; paginate by section when over budget. For canvas/AX sparse pages, explicitly return state_quality=visual_required, avoiding faking empty-tree usability. 11. Screenshot and AX Coordination
The AX-first default include_screenshot=false is retained, which is better than capturing an image on every observation. Capture only for visual reading, state_image coordinates, AX sparse, or an explicit user screenshot. Images are transported via media block/artifact and are not placed in AX JSON or logs.
When a screenshot is returned, the snapshot records window, display provenance, device pixel ratio, image region, and media ref. The AX delta and the image dirty crop use the same state_id/base_state_id, but the absence of either must not make the other unresolvable. Desktop continuous and phone replayable share the persisted snapshot fact. 12. Cross-Platform and Recovery
Normalized kind, capability, and state fields are consistent across macOS AX, Windows UIA, and Linux AT-SPI; native role, native action, and backend handle exist only in adapter/private state. node_id may contain a backend namespace, but callers treat it as opaque.
snapshot/delta must be persistable and runtime schema-validated. On a mobile replay gap, process restart, server LRU eviction, session fork, or nonexistent base_state_id, request/push a full checkpoint. Desktop continuous does not splice in phone-replayable-specific recovery messages. 13. Migration Plan

Stage

Content

Compatibility strategy

P0 Baseline

Lock characters, tokens, success rate, node retention rate, and latency for Calculator, TextEdit, Settings, and Chrome.

Does not change existing output.

P1 Identity

Introduce node_id; split stable identity from material fingerprint; add updated diff.

The old state_id+index remains usable.

P2 Snapshot

Add schema_version, base_state_id, mode, and full/delta/no_change.

Capability negotiation; old clients continue receiving full.

P3 Pruning

Semantic budget, parent chain, container folding, Web denoising, subtree/cursor.

subtree/cursor retains a diagnostic entry point.

P4 DSL

The model context switches to the compact DSL; JSON is used for events, storage, and debugging.

Dual-serializer comparison period; behavior comes from the same snapshot.

P5 Rollout

Gray-enable delta; monitor action success, stale, reobserve, tokens, and recovery errors.

Automatically fall back to full on base/diff anomalies. 14. Code Impact Surface
src/pixcode_cua/accessibility/models.py: add node_id, parent_node_id, semantic state/capability.
src/pixcode_cua/accessibility/state.py: split identity/material fingerprint; implement updated/full/delta/no-change.
src/pixcode_cua/accessibility/filtering.py: semantic scoring, parent chain, and character budget.
src/pixcode_cua/platforms/macos_ax.py, Windows UIA, Linux AT-SPI: provide backend stable identity candidates.
src/pixcode_cua/observation/presentation.py: action results return delta/no-change; remove repeated guidance.
src/pixcode_cua/tools/observation_tools.py: capability negotiation, snapshot mode, subtree/cursor tool contracts.
PixCode protocol/event/projection: persist snapshot/delta and base dependency; support replay/cold recovery. 15. Test Plan
Identity unit tests. value, focus, and selected changes do not change node_id; window/document/semantic path changes correctly change the id; duplicate sibling nodes disambiguate stably; the material fingerprint is sensitive to changes affecting action safety.
Diff unit tests. updated/added/removed/no-change, duplicate nodes, focus, parent-node changes, base mismatch, threshold fallback to full, and exact agreement with the new full after applying a patch.
Pruning unit tests. actionable, focused, and readable text are not lost; empty groups do not fill the budget; the parent chain is shortest and sufficient for disambiguation; secure fields never output values; long URLs drop tracking.
Cross-platform contract. The same fixture yields consistent kind/capability/state on AX/UIA/AT-SPI; native role does not leak into the compact DSL; Windows DPI, macOS Retina, and Linux X11 coordinate metadata retain existing safety semantics.
Trajectory E2E. Calculator consecutive operations, TextEdit input and save panel, System Settings page switching, Chrome same-page interaction and cross-page navigation, AX sparse/canvas, permission fallback, window close, mobile replay gap, and session cold restore. 16. Metrics and Targets

Metric

Suggested target

Notes

Calculator warm full

No higher than 4–5 KB

Currently about 9.4 KB; target tightened to within half

Native App small-change delta

No higher than 20% of full

Calculator/TextEdit targets can further reach 5–10%

no-change

No higher than 300 characters

Contains only the state chain and necessary diagnostics

Complex Web full

By model token budget

Prioritize semantic nodes; do not pursue mere shortness

retained semantic ratio

Continuously rising

Share of actionable/readable/stateful among retained nodes

base/delta recovery errors

Close to 0

Errors automatically trigger a full checkpoint

action success/stale false positive

No worse than the current baseline

Token optimization must not sacrifice action correctness

Repeated observation count

Significantly down

no-change and action outcome should stop observation loops
Runtime latency needs separate benchmarks: startup/settle and serialization cannot be conflated into one metric. PixCode should split backend capture, normalize, prune, diff, serialize, image capture, and transport duration, setting targets for each. 17. Acceptance Criteria
The state schema explicitly distinguishes full, delta, and no_change, with schema_version.
delta always declares base_state_id; base loss can automatically fall back to full.
Stable node_id and material fingerprint are separated.
A TextEdit value change is expressed as updated, not removed + added.
A Calculator small change no longer repeats the full 58-element tree and top_candidates.
Complex Web trees are not filled by unnamed groups consuming the budget.
The model DSL retains the necessary parent chain, and the internal JSON can fully replay.
Action results return outcome + delta/no-change without adding extra observation rounds.
Secure fields, clipboard, keys, and sensitive values do not enter the model or logs.
The macOS, Windows, Linux, and desktop/mobile recovery chains pass tests.
Context cost drops significantly while action success and stale protection do not regress. 18. Risks and Trade-offs
Delta depends on the base. If model-context compaction or mobile replay loses the base, the patch becomes unreadable. Checkpoints must be managed by the snapshot engine, not delegated to the renderer or prompt.
Stable node identity cannot be perfect in every App. Dynamic Web/Canvas nodes without a native identifier can only use heuristic paths. When identity confidence is low or the tree-rebuild proportion is high, go straight to full; do not force matching for the sake of the delta rate.
Pruning may hide necessary information. Therefore retain subtree/cursor and the omitted summary; acceptance is judged by task success rate and semantic retention rate, not by shortest character count alone.
Dual-format maintenance risk. JSON and DSL must be generated by the same snapshot serializer pipeline; two independent filtering and diff logics are forbidden, or what the model sees will diverge from the execution state. 19. Trajectories and Implementation References
PixCode Calculator: ~/.pixcode/cli/debug/model-io-sess_4c0dec29-abc9-45db-b92a-85b734cfa5eb.jsonl
PixCode TextEdit: ~/.pixcode/cli/debug/model-io-sess_9ce83024-e3ca-4a27-8bb7-352186b9c06e.jsonl
PixCode Chrome: ~/.pixcode/cli/debug/model-io-sess_d7748be0-9015-464e-b6e1-7e35b3c8563c.jsonl
Core implementation: src/pixcode_cua/accessibility/state.py, models.py, filtering.py, observation/presentation.py.
