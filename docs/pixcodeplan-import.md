# PixCode Plan Source Attachment Note

## Source

- Source repository: internal repository `pixcode/pixcode-server`
- Source branch: `main`
- Source commit: `b29f7bf78388d137bdf078bb644963bee611c80c`
- Source directory: `internal/application/zcodeplan`
- Destination in this project: `code/zcodeplan`

## Boundaries

`code/zcodeplan` retains the original `pixcode-server` Go package and internal import paths, for later comparison, migration, or implementation of off-peak task / plan-related capabilities.

The current change only attaches the source directory to this project and does not integrate this batch of Go code into this repository's build, runtime, or UI flows.
