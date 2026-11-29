# Bugfix 02: Provider pulls loose and bounces back and jumps

> State: Automationverify is completed; macOS Electron manual re-test is pending for this development package)
>
> The date of the event is 2026-08-27
>
> Source: PixCode Provider Settings for macOS Manual experience and implementation of link auditing

## 1. The problem is

After the Provider settings page is dragged by the Custom Provider, the drag process itself can be followed correctly, but when the mouse is loosened, the list will first return to the location before the drag and then jump to the target location.

Model sequencing is not part of the problem after a complete call chain audit: the upper layer of `SortableProviderModelList` `InlineEditableProviderCard` will perform `setModels(next)` in asyncsave pre-sync, and already has the correct optimistic projection. This bugfix does not give the Model the second layer of the Pending state.

The user observed the following order:

```text
Drag to the target location
      |
      v
The first is the "Return to the Old Place".
      |
      v
Jump to the target position later.
```

The final configuration is usually savesuccessful, so it is not a sorting algorithm error or a personal config loss, but rather a visible old statewindow appears between the temporary state and the asyncpersistence facts.

## 2. Root cause

`dnd-kit` temporarily moves Sortable elements through `transform` during the trawl. After the release, it ends the drag and removes the temporary `transform`; this time the page still renders the old `navigationGroups` / `modelIds` rendering that was inserted into the parent component.

Current `onDragEnd` only calculates the new order and calls asyncsave, without any sync changes to the order for rendering:

```text
Pointer Up
    |
    +--> dnd-kit Cleaning transform
    |       |
    |       `--> Renderer Still holding the old one Settings View
    |                   |
    |                   `--> The elements are transition Back to the old place
    |
    `--> reorderPersonalProviders
             |
             v
        Personal Config File lock and atomwrite
             |
             v
        Registry refresh
             |
             v
        Provider Settings View onDidChange
             |
             v
        React Received new order and rearranged DOM
```

The interface thus shows the old factsheet after the end of the drag drag-and-drop temporary state and then the new factsheet after the end of the drag-and-drop persistence. After the provider reconstructed the sequencewriting column to Personal Config, Registry and the official Settings View, this correct but async link makes the old problem more obvious.

It's not the following:

- The target index is not `arrayMove`;
- not the entire Provider line as a drag zone;
- The first is that the transition is not a CSS error.
- Registry or Personal Config should not be converted to Sync IO;
- It is not necessary to create a new Provider Config or bypass the official Settings Service.

## 3. The Principle of Repair

The government has not changed its authority:

```text
Personal Provider Config
        |
        v
Provider Registry / Settings View
        |
        `--> The final confirmation Provider Order of the day
```

The UI is only added once, and optimistic projections during the interaction have not been confirmed:

```text
Officially Settings View Order of the day -------------------------+
                                                  |
Drag End --> Pending ReorderIn a moment UI state -----+--> The current order of the currentrender
                    |
                    +--> savesuccess and View It's aligned. --> Cleaning Pending
                    |
                    `--> savefailure ---------------> Back to the official View
```

`Pending Reorder` does not land, do not cross-page, do not enter the Registry, nor participate in Model Selection or model execution. It solves only one visual continuity between user operations from loose hands to formal View confirm, and does not form a second realm.

## 4. Programs

### 4.1 Syncsubmit in the loose-handed time

- `onDragEnd` is the first to calculate the complete target sequence based on the current actual render sequence;
- Syncupdate Pending Reorder in the same event processing, which enables React to render in target order when transforming `dnd-kit` is cleared;
- The user can then save the existing `ProviderSettingsService` without bypassing the Facade, Config Repository or Registry.
- The old statewindow is not covered by close transition, delayed drag end, preserved false transform or forced DOM operation.

### 4.2 Confirms or rolls back to official View

- After the Settings View is reached and aligned with the current target order, remove the corresponding Pending Reorder;
- When savefailure, only the backslide remains the Pending Reorder of the operation, and the cause of the UI logger recordfailure is used.
- The old request cannot cover the new order issued by the user later when it is delayed;
- When you unload or switch the page Environment, you drop the Pending Reorder and re-set it to the official View of the target Environment.

### 4.3 Continuous trailers are in the same final order

When a user pulls again before the first save is complete:

- The new order must be computed based on the current optimum order and cannot be read back to the old view;
- Serial the order in which the write is interacting, or merge the current target order into the current save current;
- Any earlier success, failure or View push cannot remove the newer Pending Reorder;
- When not in operation, the UI sequence, Personal Config and Settings View must be consistent.

### 4.4 Does not change the Model ranking

- Model sequence is continued by `InlineEditableProviderCard` before syncupdatelocal `models` is submitted;
- savefailure is still scrolling through the form owner and showing the existing saveerror;
- The provision of a service provider's Pending Reorder to the general category of domain-level DTOs is not generalized.
- Add a regression assert to prove that the existing Model link was not damaged by the Provider.

## 5. State owned

| state                      | Owner                     | lifecycle                                                         | Useful                                         |
| -------------------------- | ------------------------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| `providerOrder`            | Personal Config           | persistence                                                       | Authorities of user ranking                    |
| The order in Settings View | Provider Settings Service | Registry revision                                                 | Official read facts about UI                   |
| Pending Provider Reorder   | Provider Settings UI      | Single page, single environment, single or continuous interaction | Instant visual projection after the loose hand |
| `dnd-kit transform`        | Sortable components       | A pointer/keyboard drag                                           | The location of the trailers                   |

Pending Reorder does not write Zustand's global settingsstate; it does not require cross-windowsync, nor does it affect Desktop continuous, Mobile replayable, Remote Workspace, Session Selection, queue or restoresemantics.

## 6. Test

The first step is to write the failures test and then make a correction:

| Case    | Setup                                                    | Action                           | Assertions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | -------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| BF02-01 | Provider save Promise is being delayed                   | Drag and drop                    | Promise is rendered in target order before completion, not back to the original location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| BF02-02 | Provider savefailure                                     | Drag and drop                    | The first positive display; the second positive display; the second positive display; the second positive display; the second negative display; the second negative display; the second negative display; the first positive display; the second negative display; the first positive display; the second negative display; the first negative display; the second negative display; the first negative display; the second negative display; the second negative display; the first negative display; the second negative display; the first negative display; the second negative display; the first negative display; the second negative display; the first negative display; the second negative display; the first negative display; the second negative display; the second negative display; the second negative display; the first negative display; the secondary display; the secondary display; the recorderror; the secondary display; the first negative display; the first negative display; the first negative display; the secondary display; the negative display; the first negative display; the first negative display; the secondary display; the secondary display; the negative display; the secondary display; the first negative display; the first negative display; the secondary display; the secondary display; the negative display; the secondary display; the secondary display; the first negative |
| BF02-03 | The first Provider save is not complete                  | Two consecutive draws            | The second time is based on an optimistic order; late results do not cover the final target                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| BF02-04 | New Provider Settings View is compatible with the target | Save the file                    | Pending is cleared and no second jump occurs after official refresh                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| BF02-05 | Model save Promise is being delayed                      | Drag Model and Loose             | The existing table is in a stable order, not new second level Pending                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| BF02-06 | Keyboard Sortable operation                              | Completed Provider Repositioning | The same optimism update and confirmsemantics as the pointer drag                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| BF02-07 | Change to Environment / page download                    | There is a Pending               | Do not bring the old Environment order to the new page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

The new interaction test must control save Promise and assert that save completes the previous DOM sequence, and cannot wait for the final veriyresult after View, otherwise the regression cannot be prevented from occurring again.

## 7: Closed the door

- The Provider is loose and stops directly at the target location, with no regression of the existing model behavior.
- Slow file IO, slow Registry refresh does not flash back in old order;
- Savefailure can be rolled back and dragged continuously to meet the latest intent;
- Personal Config and Settings View remain the only persistence and formal read authority;
- Do not add syncfile IO, DOM manual sorting, fixed delay or second set Config;
- Provider Settings Passes the routing test, UI typecheck, root `typecheck`, `lint` and formatcheck;
- MacOS Electron runs on the continuity of visual sequences by manually slowing down the save link or continuously dragging it back and forth.
