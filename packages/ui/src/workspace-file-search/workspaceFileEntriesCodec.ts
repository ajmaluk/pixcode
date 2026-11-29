// The implementation has been moved up @pixcode/shared/workspaceFileEntriesCodec (it should also be used on the services/Host side,
// Layering can no longer stay in the ui package). This file is reserved as a forward exit: workspaceFileSearchFilterBackend
// Historical import paths with workers continue to be available, also avoiding git diff showing "deleted code files"
// Trigger full rollback of pre-push affected.
export * from "@pixcode/shared/workspaceFileEntriesCodec";
