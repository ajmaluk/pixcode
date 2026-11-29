# Session presentation of the Visualize source document

## Behaviour

Effective visualize quoted HTML is a source document for inline visualization. Session wheel tail is no longer displayed for the same file HTML The website card does not take into account the number of documents summarized in the document, the number of additional lines, the number of lines deleted and the list of extensions. The entire change summary (including the revocation button) is not shown when the normal file is not available after filtering; Keeps the normal file when you mix the changes.

Recognize reused Gen UI Reference Parser to support Unicode, key=value and JSON Three ways. Only the absolute path that is complete in the body of the current cycle and verified through schema is matched; A code example, invalid or unclosed reference is not valid. Full references are used to remove weights and not to mount stream-based visualization in advance. Path matches the full path, compatible with the Windows Separator, and hides the file without using the basename, extension, or directory batch called visualizations. Normal HTML, Markdown, Office/PDF And the localhost website continues with the original behavior.

## Data and Time series

```text
Current assistant text → Existing Gen UI parser → HTML source file path
                                              ├→ Filter tail preview cards
CLI fileChanges → Existing detail reading and caching → UI filtering ─┴→ Recalculate visible summary
CLI rewind preview / apply ─────────────────────→ Undo the original round
```

The summary contains only aggregate values and cannot be judged from the source file. When there is a valid reference, the folding pattern is also read. fileChanges Details; Do not display the summary until the reading is completed, so that statistics containing the source file are not displayed before disappearing. Toggle turn, run-state terminal, summary count changes or undo, only the details of the current request are used. Requesting failure to keep the original summary and retry the access to avoid the false concealment of the normal file; Error walking UI logger.

CLI Original change of trajectory, protracted data, withdrawal of pre-check and application without modification. The combination of the modifications was cancelled as a whole. Undo it, pre-screen the bullet window to show full range. Do not change the document reading authorization, Gen UI mount and sandbox life cycle.

(a) Desktop and mobile phone shared filter rules; The cell phone is still in place. HTML Preview limit, do not add a Gen UI operating environment. desktop-continuous and web-remote-replayable The transmission, recovery, owner and queue will not change. Remote path in original workspaceIdentity / remoteSessionId Matches and reads in context.

## Authentication

| scene                                                                                                        | The assertion.                                                                            |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Only visualize HTML                                                                                          | The visualization of reservations, HTML The card and the entire change summary are gone.  |
| visualize and normal HTML/Source Mix                                                                         | Regular card retention, statistical and extension list only contains normal files         |
| Three references, examples of codes, invalid/incomplete references, different directories with the same name | Only the full path of a valid reference is excluded                                       |
| Step details, late request, change of final/revocation status, failure to read                               | No flashback source statistics, no old details used; Failed to keep the original entrance |
| 390px / Desktop, Deep Theme, Mobile Phone Compact Mode                                                       | Filter semantics are consistent and normal files can still be viewed                      |

Single-scale card coverage candidate, summary step projection and tailing; Existing `node packages/desktop/scripts/gen-ui-e2e.mjs` Validates the display and spread of behavior using the real Electron, Gen UI sandboxes and file digest components. The clamp doesn't mean it's real. SSH Or the mobile phone network can be restored.
