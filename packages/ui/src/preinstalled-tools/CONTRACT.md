# Preinstall tool dialog box

- The only management entrance is the desktop help menu; there is no new management entrance for Web/mobile phones, and the remote workspace prompts that only the local computer can be managed.
- Full snapshot of utilityProcess subscribed to and queried via usePlatform, no disk read, no installation facts saved.
- Subscribe first and then query; ignore late initial queries after receiving push. Command receipts do not replace snapshots.
- Render cards in the order of tools[]. The display name comes from the catalog projection. The purpose is to check the internationalized resources by toolId.
- Each card only holds its own request pending/error and deletion confirmation status; tool commands carry toolId and do not block the operations of other cards.
- The automatic preinstallation switch uses independent request status; after successful saving, the new value pushed by the owner is displayed. Operation errors are displayed in the dialog box and Toast is not played.
- Closing the dialog only unsubscribes, not cancels preparation. Status, queue copy, progress, deletion confirmation and occupation prompts support Chinese, English and light and dark themes.

- 04: The card displays the current version and target respectively by installed and target; the old version will still be displayed during or failed update. The delete button and occupied volume are taken from installed. It can also be deleted when there is no target but it is installed.
