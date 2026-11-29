# Workspace File Search Default Filter

> Status: Design confirmed, 2026-08-07. 2026-09-15 Supplements `.pixcodeignore` Single source of truth chapter (Single source of truth chapter)ZCT-2096811705629528064).

## 2026-09-28 Temporary Disable Autocreate

The interface management portal for the area search rules has been temporarily hidden and this sync comment is disabled `.pixcodeignore` Automatically creates the code and its log, and maintains it for subsequent recovery. The automatic creations in sections 2026-09-15 below are not performed during this period; The rest of the rules match and visible save API No change.

```text
Search → Workspace File Service → Existing .pixcodeignore: Read Rules
                         └→ File does not exist: .gitignore + default rules, only memory usage
```

Desktop and remote workspace share the load path of this rule without change session/task stream or continuous/replayable Boundary. Receiving and Inspection: Search does not create `.pixcodeignore` Memory rules are still filtered for build/dependent directories, provided manually `.pixcodeignore` Still in force.

## Background

Composer. `@` File candidate, Workspace file search and left Workspace File Tree Search State Common Call `IFileService.listWorkspaceFiles`. Existing achieves that the default blacklists are consolidated directly into a Boolean function and that all of them are filled with `.` Start with a whole list of cuts, resulting in `.github/workflows`,`.vscode` . The user file in the directory can not be searched by file name. Some common directory names and file suffixes are also overfiltrated, for example `build`,`vendor`,`*.map` and `*.min.js`.

2026-09 Added background: blacklists unlisted `bin`/`obj` After building the directory, NET Workspace type `@` File indexing will be the whole tree. `obj/`,`bin/Debug`(tens of thousands of files), costs of scanned spectroscopy and candidate base magnification of lacquer filtering (user feedback) ZCT-2096811705629528064:`@` Quote the file very slow and make app hang. The root is the ignore semantic of an index that doesn't sense in a warehouse -- the construction product is almost always made of it. `.gitignore` Declare that the tool side should respect it (ripgrep/fd/VS The default behaviour of Code Quick Open. This warehouse has chosen to conceive it into a workspace level. `.pixcodeignore` For a single source of truth, see chapter below.

## Objectives for the period

- Covers the workspace file blacklist as a stable filter interface within service.
- Provides a default filter to effect and amends the overly broad default rule.
- `fileService` Only rely on filters that are eventually imported; Use default when not injected.
- The replacement entry is maintained for the subsequent custom rule, but no source or format of the custom rule is defined for this period.

Not achieved during the period:

- ~ignore file read or Git ~ (2026-09-15) `.pixcodeignore` (a) Landing of chapters;
- ~Settings Page, Configure Schema or Endurance ~ (2026-09-15 landed workspace search settings editor page);
- ~~glob/matcher Dependency ~ (2026-09-15 introduced) `ignore` npm package, see chapter);
- renderer/RPC Rules of transmission;
- The policy of merging default rules with custom rules (`.pixcodeignore` It's the only rule document, there's no merger problem).

Not from the definition rule may come from a file, set page or other configuration. The configuration layer is responsible for translating the rules into the same filter interface and for replacing defaults when creating file service. Because it's a complete replacement, not a collection of default blacklists, future realization can re-incorporate the default excluded. `node_modules`,`.env` - Wait a second.

```text
current
createFileService()
    └─ DefaultWorkspaceFileSearchFilter
          └─Default blacklist

future
Custom rule source (File/Settings page/Others)
    └─ CustomWorkspaceFileSearchFilter
          └─ Inject createFileService to completely replace the default implementation
```

## Filter Contract

Filter receives the full context of a workspace environment:

- `name`
- `path`
- `relativePath`
- `type`

Filters decide separately:

- `include`: whether to return the current entry to the search caller;
- `traverse`: Does the current entry continue to scan its offspring when it is a directory?

Two decisions are a prerequisite to conceal the correct behaviour of the catalogue:

```text
Normal directory src/ include=true traverse=true
Hidden directory .github/ include=false traverse=true
Default excluded directory node_modules/ include=false traverse=false
Ordinary file App.tsx include=true traverse=false
```

Errors such as unreadability of the file system itself, loss of path, etc., are not content filters and continue from `fileService` Responsible. The directory soft link and Windows Junction will first be judged by the target type to the filter, but the index will not continue to recur along the link, avoiding the link rings and filtering through the workspace root.

## Default Rule

### Default Exclusion Directory

The default filter continues to exclude and stop the internal directory of the tool through a clearly defined mass of dependence, cache, reporting or tool, including:

- `.git`,`.hg`,`.svn`;
- `node_modules`,`bower_components`,`jspm_packages`;
- `__pycache__`,`site-packages`,`venv`;
- `coverage`,`htmlcov`,`lcov-report`;
- `CMakeFiles`,`cmake-build-*`,`bazel-*`,`Pods`,`DerivedData`;
- `storybook-static`,`playwright-report`,`test-results`,`allure-results`,`allure-report`,`cdk.out`;
- `eggs`,`pip-wheel-metadata`,`wheels`,`*.egg-info`,`*.dist-info`.

These rules are only by default and are not derived from a safe boundary that cannot be covered by a defined filter.

### Hide Path

- The common hidden catalogue itself does not enter the list, but continues to scan future generations.
- `.github/workflows/release.yml` It's possible. `release` Searched, but `.github` Do not open a directory candidate for empty query.
- `.gitignore` Waiting for the usual hidden file to enter the candidate list.
- `.env` and `.env.*` Excludes by default filter, including hidden files with the same name in your directory.
- `.git`,`.hg`,`.svn` Still stop following clear catalogue rules.

### Do not exclude content by default

The following names may contain the source code, script or configuration maintained by the user and are removed from the default directory blacklist during this period:

- `vendor`,`env`,`dist`,`build`,`out`,`target`;
- `bin`,`obj`,`classes`,`_build`,`deps`,`dist-newstyle`,`renv`.

The suffixing of the following files is no longer implicitly excluded:

- `*.map`;
- `*.min.js`;
- `*.min.css`.

No ranking weights are introduced in the current period; Recovered content is used as a common candidate for the existing search and sorting.

### Continue the files that are by default excluded

Clear compilation caches, binary and package continue to be tacitly excluded, for example `.pyc`,`.class`,`.dll`,`.exe`, `.o`,`.jar`,`.so`,`.tsbuildinfo`and `coverage.out`,`lcov.info`.

## `.pixcodeignore`: workspace search for missing single sources of truth (2026-09-15)

### Positioning and Data Flows

`.pixcodeignore` is the only rule file (gitignore syntax)\*\* under workspace root that controls the search index for this workspace file. It's not with `.gitignore` Parallel second-tier rule - Host automatically creates a "root" when it is first required and the file does not exist `.gitignore` Copy + Note for the built-in default exclusion section' `.pixcodeignore`; Search only after `.pixcodeignore`,`.gitignore` The following changes do not affect the search (user wants to synchronize it with the.gitignore re-synchronize it in the visible form of the settings page). Append Default Paragraph (node_modules/ (a) The requirement of compatibility is: `.gitignore` (a) If only a pure copy is made of a warehouse that does not declare these catalogues, the entire catalogue will be unscanned and re-entry problems; By deleting the paragraph, the user can release the corresponding directory and maintain the commitment to "the rule-based document is the only catalogue of truths, uncoded parallels". `.pixcodeignore` File itself is a tool configuration, no access `@` Candidates.

```text
workspace root
  ├─ .gitignore ──(first copy only)──┐
  │                             ▼
  └─ .pixcodeignore <──Automatically created── Host: listWorkspaceFiles before scanning
        ▲ │ Does not exist → atomic creation (gitignore copy + default exclude segment;
        │ │ None .gitignore→Explanation comment + default exclusion section)
        │ │ Read/build failure→fail-open: The memory is executed with the same content and does not block scanning
        │                       ▼
        │ ignore package parsing (gitignore spec 2.22 reference implementation)
        │                       ▼
        │ Directory hit → does not traverse the entire subtree; file hit → does not enter the candidate
        │
  Settings "Workspace Search" section
        ├─ fileService.readWorkspaceFileSearchIgnore (resolve through workspace service, remote = remote Host)
        ├─ textarea editor → writeWorkspaceFileSearchIgnore (atomic write, effective next scan)
        ├─ "Sync from .gitignore" button (Partition operation: only rewrite the gitignore synchronization area)
        └─ "Restore default rules" button (Partition operation: only reset the default excluded segment)
```

### Rule semantics

- I'll see what I can do. `ignore` npm package (ESLint same paragraph, gitignore spec reference realization), overwhelming after declaration over pre-declaration, `!` Inverse (with parent directory excluding the parent file cannot reverse the original limit of git recreated), anchored matching the basename, `**` Cross Layer, Directory Postfix `/`, character class and transposition. Manual parsing is prohibited (%1)repo-wiki The private collection does not satisfy the semantics mentioned above.
- There's only one workspace root `.pixcodeignore`, without merging subdirectories `.gitignore`/`.pixcodeignore` (Semanically transparent, fully editable; This is a relatively simplistic replica of ripgrep.
- The rule only works for "search index" (see box). `@` Candidate / Command Center / File Tree search) does not affect the browsing, uploading, uploading, Agent Other documentation capabilities, such as document access.
- Internal `defaultWorkspaceFileSearchFilter` Retain File Level Rule(s)`.env`/ binary suffix) and hidden directories can be searched for semantics, and `.pixcodeignore` (b) The enforcement of rules superimplementing; The blacklist section of its directory is retired as 'the initial content of the default template '+ fail-open "Backwards," no longer as the rule combination of conventional paths.

### Automatically create with fail-open

- First scan found. `.pixcodeignore` There is no atomic creation (target directory temporary file + rename, content certainty is the same and creation of mutual covering is harmless); Content = root `.gitignore` Copy + Note separable internal default exclusions; None `.gitignore` Note + Default exclusion (acts are consistent with the old default blacklist).
- Creates or reads failed (read-only system, permissions) to execute with the same content in memory (`.gitignore` Readable by " Copy + Default Paragraph ", or only Default Paragraph. Decline must have a warn log and must not interrupt the scan (`@` The panel cannot fail because the rule file is not available.
- Create/degrade events are low frequency life cycle events, go info/warn Level log, not scan the heat path brush.

### Multi-end boundaries (repeal the principles established in this chapter)

`.pixcodeignore` to read, create, and match all the file service host (local = window Local Host independence process) of the machine in which workspace is located; Remote = Remote pixcode-server The process). Sets the page to access the same host, natural writing to the machine, through the workspace service resolution. UI doesn't make a copy of the second rule or a local prejudic.

## Multiple Ends and Call Borders

Most: Local Workspace uses Local Host, Remote Workspace Remote Host. UI does not read local paths to extrapolate remote filter results, nor does it maintain a second blacklist.

No change in current period session/task stream, continuous/replayable Or workspace understanding. Composer `@` Command Center and Workspace File Tree search due to sharing `listWorkspaceFiles`, use the same default filter simultaneously. File tree search only re-use candidate index, host filter, and fuzzy in sorting; After searching, still go to the file tree for its own behavior, for example, by opening `PreviewPane` or locate/expand directories, without inserting a Composer movement.

## Receiving and Inspection

- `.github` If the next generation of a common hidden directory can search through a file name, hide the directory itself from the candidate.
- `.git` and `node_modules` This post is part of our special coverage Syria Protests 2011.
- `.env`,`.env.*` (a) Default not to be candidates; `.gitignore` You can enter the candidate.
- Used to be due to a common directory name or `.map`,`.min.js`,`.min.css` Can not delete folder:%s: No such folder
- The default rules are no longer implemented after the introduction of alternative filters; Alternative realization can include `node_modules` and `.env`.
- Unreadable directories are not readable, the structure of the return and the existing sequencing remain unchanged.
- Workspace File Tree Searches and `@` File candidates are sorted with the same candidate pool and matching for the same workspace and query; The difference is only reflected in the UI behaviour after the search.

`.pixcodeignore`(2026-09-15) Additional acceptance and inspection:

- Start Scan Autocreate `.pixcodeignore`, `.gitignore` Copy + internal default exclusions; None `.gitignore` , the default exclusion section (acts consistent with the old built-in blacklist) is used to describe + the default exclusion section. `.pixcodeignore` I'm not a candidate.
- `.pixcodeignore` (b) The entire directory of the hit is not available and the documents are not on the list; `!` Inverted, achored, `**`, Catalogue Postfix `/` The syntax corresponds to the guit (guaranteed by the ignore package).
- Edit `.gitignore` It doesn't affect the availability of existing `.pixcodeignore` the results of the search; Sets the page "Syncing from.gitignore" to enter with the new content.

Partition operations (2026-09-15 supplement): `.pixcodeignore` Internally separated by two rows of tags - gitignore sync ()SYNC Above the mark, the default exclusion section (between the two markes), the custom rule area (in the case of the DEFAULTS Under the mark. @sympic: #GitignoreSync from.gitignore only rewrite the gitignore sync area Recovering the default rule only resets the default exclusion; The content of the user's default paragraph (e.g., release of node_modules) and the custom rule area will not be covered by any button. When the tag line is deleted (old format/ manual clean-up) it is not possible to structure the location partition, and the buttons are degraded to reconstruct the whole initial content. Both buttons only leave the disk when the result is entered in the edit box.

- Scanning does not break when read-only systems or permissions fail, and the downlink (.pixcodeignore .gitignore built-in blacklist) produces the warn log.
- The remote workspace rules read/ create/match are at the remote host end and are consistent with local behaviour.
