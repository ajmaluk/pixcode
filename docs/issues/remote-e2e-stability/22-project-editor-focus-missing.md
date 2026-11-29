# Focus on the page after opening the editor from the item menu

Status: wontfix

## 2026-11: Replace the example of the interface combination with a manual focus

This item does not require automatic focus after opening from the menu. R3A-UI-03 Click the name input box after the editor displays, and then check the visible focus, layout, device information, offline access and reconnection. Candidates `local-docker-20261111020847-58c88d` Full pass and both sets of language/theme/visions have arrived. Auto-focused behaviour when the menu is not repaired during the current round; The original requirement for access to the example of an independent keyboard remains unchanged.

Current usage has been corrected:`conversation-session/remote/navigation/conversation-session-r3-ui-pairwise.test.ts`. Isolate back. `local-docker-20261111022019-db3cab`Default Playback `local-docker-20261111022129-c207f4` All adopted. The automatic focus requirement for menus has been cancelled and the promissory notes do not implement product modifications; The independent keyboard contract remains unchanged.

## History: 2026-11-10 Single window confirmation focus stolen from exit menu

`local-docker-20261110112855-01362a` Again. Stop Other GUI After testing, `local-docker-20261110114234-e7c551` It's... `ui-pairwise.json` Actual `focus()` Call the inn and... `focusin` / `focusout` (a) Events; The assertion that the editor's focus had not been modified was still unsuccessful in five seconds.

The sequence of events has been confirmed:

1. Edit project, React is `project-name` Enter box to execute autofocus, received `focusin`.
2. Still on the run, Radix Menu, copy. `onItemLeave`, Call `contentRef.current.focus()`; source Map to `@radix-ui/react-menu/dist/index.mjs:242`.
3. Input frame received `focusout` Menu content received again `focusin`; The menu is then unmounted and the focus is on `BODY`.

```mermaid
sequenceDiagram
  participant E as project editor
  participant M as exit menu
  participant B as page body
  E->>E: input box autofocus / focusin
  M->>M: onItemLeave focuses on menu content
  E->>M: focus leaves the input box
  M->>B: Menu unloaded, focus lost
```

This time, parallel window interference was excluded, as was the exclusion of the "entry box never autofocus". The restoration proposal was to prevent closed menus from re-focusing after the editor has opened; This batch is not forced to gous or extended in the test, nor has the product been modified. Candidates were maintained and provisional collection codes were removed; This status and automatic focus requirement has been replaced by top decision. This root is recorded separately from the "Errors in the order of registration after project return settings ".

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patches 08. Batch `r3-server-20261011143037600-31012b` It's... `uipairwise` Failed in 132.2 seconds.

## Historical running evidence

In English, dark, 960 x 700 scenes, the editor and the correct directory are shown by clicking on Edit project through the Real Project menu. Test waiting 5 seconds, request activeElement is located in a visible editor; Eventually. `focusFailure={tag: "BODY", testId: null}`. The video ending frame shows that the editor input box does not have a focus ring. This time, no manual Focus input box, no immediate reading of the mounted frame failed.

```text
Project menu → Edit project → Editor display
  → Wait for visible focus to enter the editor (5 seconds)
  → activeElement remains BODY
```

`ProjectEditor` Name input box statement autoFocus, the item menu is passed `onSelect` Opens the editor. Check the order of the focus returned when the menu exits and the Dialog focus management; The current evidence has not yet been uniquely positioned to a certain recall. The historical batch did not modify the business realization and did not force Focus in the test. The successor Chinese/Slight, offline and reconnected matrix did not arrive.

This corresponds to this item [R3A-UI-03](../../testing/r3-remote-automation-case-matrix.md) The focus can be requested. The evidence is in the aforementioned batch. `uipairwise` It's... `ui-pairwise.json`, failed videos and logs.

## Historical records: 2026-10-20 Staging

Baseline `52cd1bc1d3`Batch `r3-server-pending-52cd-b-pending-uipairwise` Again. First, fix old E2E Primary equipment `title` The claim, press. RDUX-12 Check for visible equipment names and real suspension details; The complete device name, the remote path and the no-action button are passed and the project menu is displayed properly. Then, by clicking on Edit project, it was still at the focus of 5 seconds to assert that it had failed. `ui-pairwise.json` Records `focusFailure={tag:"BODY",testId:null}`. There is no mandatory Focus or additional delay, and the light and offline reconnecting steps in Chinese have not yet arrived.
