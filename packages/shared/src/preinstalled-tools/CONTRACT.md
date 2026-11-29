# Pre-installed tool contract

- `contract.ts` provides a strict schema for browser security; `node.ts` provides a release path and pure byte rewriting algorithm, without doing IO.
- catalog is an ordered list of tool descriptions. Resources use `platforms`, `binaryArch`, `archive`, `requiredFiles`, `entries`, `runtimeChecks` and do not contain any tool-specific fields.
- catalog only saves `archive.path` relative paths. Main selects resources according to the platform and puts the paths into an orderly and deduplicated download base address list; the default base addresses are sorted by regional preference, and the overwritten base addresses are used in the configuration order. Host does not receive catalog.
- The catalog rejects duplicate tools, overlapping platform resources, shared entries for different tools, missing entry targets, external run checks, complete download addresses, explicit download lists, and regional groupings.
- No published resources still retain the tool description and the target is null; the UI does not maintain another list of tools.
- When the download base address is illegal, the assembly result still retains all tool descriptions, the targets are all null, and a base address error is returned for Main to record; it does not fall back to other base addresses. Only if the catalog itself is illegal will the entire process fail.
- `tools` in the initialization message is null to indicate that the list is unavailable, to be distinguished from the legal empty list; the preinstallation process accordingly skips all collections attributed by catalog.
- The path within the resource is a relative path without empty segments, `.`, `..`, drive letters, backslashes or NUL. Decompression/file verification also needs to ensure that the actual path does not cross the boundary.
- Resources can declare rewrite: each item contains a safe relative path, a non-empty placeholder without NUL, and text/binary/binary-dir-prefix mode. During runtime, only this staging will be rewritten, and the rewritten configuration will not be written to the published installation record.
- The installation record is fixed in `tools/<toolId>/installation.json`, which saves the necessary files and entry definitions when publishing; the pre-installation process is the only writer.
- Record the read verification tool/platform/architecture, version directory and necessary files. The entry is the result of record derivation, and the old entry is rebuilt without reading the current target field.
- The command prepare/cancel/delete has toolId; the complete snapshot is `{autoInstallEnabled, tools[]}`, and the preparation phase includes queued.
- Runtime verification on three sides of preload, Main, and utilityProcess; the command receipt only indicates that the request is completed and is not used as the second UI status.
- Installation records no longer contain installationId, call flags, delete gates, or delete intent records; the actual process occupancy probe is a removed external check.
- `preinstalledToolArtifactSchema` and archive identity schema are consumed by the `scripts/preinstalled-tools/` public production and release links, and the resource format uses the same contract as the App runtime.

- 04: The installed in the status is the resource identity, version and volume projection of the effective installation record, which is independent of the current target. When the target is empty but installed exists, it is still ready; when the target is different, it is not-installed and can be updated by the UI.
- Each tool state contains `agentEnabled`; `set-agent-enabled` must carry toolId and Boolean value. The disabled ID list is only written by the local pre-installation process, and is all enabled by default.

- entryOutOfSync is independent of preparation error; sync-entries only carries toolId, which means rebuilding the entry based on the saved facts, not re-downloading.

- Directory prefix mode maintains the byte width of the placeholder slot, padded with /, and rejects subsequent occurrences that are not /, NUL, or EOF on a case-by-case basis. The public Node byte algorithm is used by both the production checker and the installer; the error code unsupported only means that the UTF-8 path is too long, and the installation owner, cancellation and re-signing are still the responsibility of the desktop module. Windows resources cannot declare directory prefix patterns.
