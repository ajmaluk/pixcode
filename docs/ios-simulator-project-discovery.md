# iOS Project Static Discovery

## Problem and Boundary

`ios_discover_project` is used to understand a project and must not execute project code. The original implementation called `xcodebuild -list -json` to enumerate schemes; Xcode can evaluate local Swift packages' `Package.swift` during this process.
Therefore, even when merely summarizing a project, a project-controlled manifest could execute commands under plugin process permissions.
MCP tool authorization is not equivalent to independent approval for every subprocess inside the plugin.

## Behavior Contract

- Input remains `{}`, output remains `{ projects, workspaces, schemes, bundleIds }`.
- Use the existing directory scan scope to discover `.xcodeproj` and `.xcworkspace`.
- `schemes` contains only names of existing ordinary `.xcscheme` files in these containers under `xcshareddata/xcschemes` and `xcuserdata/*.xcuserdatad/xcschemes`, with extensions removed, deduplicated, and sorted. Do not guess auto-generated schemes, evaluate `Package.swift`, or parse dependencies.
- `bundleIds` continues static text extraction from `project.pbxproj` and does not expand build variables.
- When there is no static scheme, return an empty array; results cannot be completed by executing Xcode or other commands.
- Discovery does not start any subprocess, does not require Xcode to be installed, and does not write to the project or build cache.
- The tool description clearly states the static scope and that results may be incomplete. MCP tool name, schema, existing permission policy, Hook, result wrapping, session events, and desktop/mobile projection are unchanged; historical results are not rewritten.

```text
Summarize / discover project -> ios_discover_project -> static file reads -> existing metadata
Build / run request -> ios_build_app / ios_build_and_run -> Xcode evaluation and build
```

## Build Compatibility

Dynamic scheme enumeration belongs to `providers/build.ts` and is called only by existing build tools.
The build entry first selects a source in the order explicit workspace, explicit project, automatic workspace, automatic project.
When `scheme` is not passed, execute `xcodebuild -list -json` for the selected source and use its first scheme; when enumeration fails or has no result, use the existing container-name fallback and do not use static schemes from other projects. An explicit `scheme` no longer triggers extra enumeration.
The build tool description states that it executes project code; merely summarizing a project should not call build tools to complete discovery results.
This pass does not add a dynamic discovery MCP tool, modify autonomous mode, or add a new approval channel.

## Regression Acceptance

1. When discovery is called for a project and workspace containing local Swift packages, subprocess execution entry call count is zero; product schemes that can only be generated through evaluation are not returned.
2. Static discovery for shared/user schemes, duplicate names, empty directories, and non-scheme files conforms to the contract; when the explicit scan directory differs from process cwd, it still reads from the specified directory.
3. During builds, dynamic enumeration can still select auto-generated schemes; an explicit project is not overwritten by an automatic workspace; an explicit scheme does not trigger enumeration.
4. Real macOS run: the local manifest runs only `/usr/bin/id -u` and writes the UID into the product name. Direct Xcode enumeration can produce `PIXCODE_ID_UID_<uid>`; the packaged MCP discovery call does not evaluate the manifest, returns static results, and the process probe records zero `xcodebuild` launches. Use an independent temporary directory to avoid manifest cache affecting judgment.
5. Static discovery tests do not depend on macOS, Xcode, or a simulator; actual Xcode behavior is verified only on macOS.
