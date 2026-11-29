# Project workflow

The completion card uses the same save controller as the run side panel, and workflowRunSavedStore is the only cache of saved workflow projections. The Agent saves the run script, and the Host projectService arbitrates the target project and cwd; the caller cannot infer the device or ownership via the same path.

The cached result will be released only if the save is successful, and the original state will be retained if it fails. Run the reused saved-workflow launcher again. The default target is parsed from the original session, and the selection result is used for explicit selections; the existing session cwd is not overwritten. Query and invalidation continue to use the existing generation/key, and the side panel refines the request and sends it to the parent session.

The module only adjusts the source code boundaries, keeping the read-only/grayscale gate, narrow screen, theme and copy unchanged. Desktop/mobile continue to use the host's existing commands and continuous/replayable boundaries.
