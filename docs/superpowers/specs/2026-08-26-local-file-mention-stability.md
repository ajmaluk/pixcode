# FileStabilization and Host Search

> 2026-09-16: Composer `@` The full file index is no longer downloaded by searching for a file candidate through Host.

## Scope and contract

- Move only `@` Query of candidates for documents and index attribution; The file tree, command centre, continues to use the original segment list interface.
- Reuse Current `.pixcodeignore`, directory filtering, hiding files, soft link rules and existing fuzzy matching/sorting. Pure matching algorithms are placed in sared, and the old UI entrance continues to repeat the same algorithm.
- Add `IFileService.searchWorkspaceFiles({ rootPath, workspaceIdentity?, query, limit?, refresh? })`, return `WorkspaceFileEntry[]`. Default/ max 1000, empty query remains according to current file order, Composer keeps the number of previews available.
- This interface is only available through the current file RPC; No public changes. RPC, attachment, Agent Agreement or continuous/replayable Restore semantics.

## Status, Cache and TimeSequence

```text
Renderer (keywords, current query results, error status)
    -> file.searchWorkspaceFiles(query, limit, workspaceIdentity)
    -> Host where the workspace is located (the only owner of file scanning/indexing)
       -> .pixcodeignore + 60s index cache + bounded candidate matching
    <- at most limit candidates

query/workspace/service/enabled change
    -> Old query results are invalid -> Only the latest query can update the panel

loaded + non-empty query no hits
    -> This time query at most once refresh:true -> Host Bypass cache rescan
error -> stop automatic request -> close and open/switch workspace or service to recover
```

- Cache belongs to the file service instance, press `workspaceIdentity?.trim() || rootPath` Segregation and verification rootPath and `.pixcodeignore` Fingerprints. Short Index TTL 60s is in line with the established Host strategy; The same key scanned heavy; Cache has a maximum number of items to remove the expired entries.
- The next query following a change in the rules will be carried out in accordance with the new rules; Refresh cannot be swallowed by the old cache, and the old scan can not cover the back-scan.
- Close panel cleanup for Renderer query/ error status; Reopen request host. UI no longer holds full candidate arrays or files to search for Walker.
- Host executes the build and match of the candidate in batches and releases the event cycle between batches; The query results are subject to a quantitative ceiling and enter a transfer/decode that does not carry a full index.
- Local and remote use of current workspace-specific file service; Different paths, different services do not share caches or search for them. Reuse the same hook with RPC, do not build a new Host.

## Impact briefing

| Item                    | Conclusions                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Capacity/level          | Reference to Composer file; option-source Cache owner migration                                                                                              |
| UI Surface Matrix       | Desktop/ Cellular `@` -> MentionPlugin -> useFileMentionProvider -> file service; Enter/present UI, Index to Host, Markdown remains the same after selection |
| Sharing and differences | `.pixcodeignore` and matching algorithms; Save full load of packed+Worker data path in the file tree/command centre                                          |
| must-inspect            | File service interface, index owner, recent result/ error, cross workspace isolation                                                                         |
| invariant-only          | RPC Protocol, remaining grouping of documents, file tree/command centre, desktop continuous/Cell phone available                                             |
| Status and submission   | Host memory index; UI has results; Selected canonical communication and sending behaviour is unchanged, no new duration is added                             |
| Codegraph               | useFileMentionProvider - ManagementPlugin - >LexicalChatInput (Depth 2); Service list interface code is based on fast-track disk, index is being rebuilt     |
| Spectal drift/update    | Existing @surface missing file indexer; Supplement to Host Search service node and options-from Relations                                                    |
| Outstanding issues      | None; This session confirmed only adjustment@search, common RPC No change.                                                                                   |

## Receiving and Inspection and Testing Plan

| Example | Settings and Operations                                                                                                                                                                                                                                                                                                                                                                                | Claims/evidence                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| MFH01   | @, search, select @, @, @, @, @, @, @, @, @, @, @, @ @, @, @ @ @ @ @ _ @ @ _ @ @ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ _ @ _ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_ \_Desktop width and cell-phone width | Search interface returns boundary results, no call length/range; The document is optional and enters a response; UI E2E |
| MFH02   | The same index query for empty string/name/path/Chinese/case/cut-off                                                                                                                                                                                                                                                                                                                                   | Consistent with the current fuzzy order; Service + Algorithmic Monometry                                                |
| MFH03   | Create new external files after failure and then search/sweep                                                                                                                                                                                                                                                                                                                                          | Refresh bypasses the cache; Service & & & & &%1                                                                         |
| MFH04   | Change keywords, opinions, service, or close panel during delayed response                                                                                                                                                                                                                                                                                                                             | Old results should not be covered; Hook Single Test                                                                     |
| MFH05   | Enter more text after error in query                                                                                                                                                                                                                                                                                                                                                                   | (b) No retracing cycle; (b) Closure restart; Hook Single Test                                                           |
| MFH06   | Reform.pixcodeignore, two service/identity Use the same path                                                                                                                                                                                                                                                                                                                                           | The new rules are in force and the segregation is established; Service Single Survey                                    |
| MFH07   | File Tree & Command Center Original Interface                                                                                                                                                                                                                                                                                                                                                          | Partly returns and matches the shared compatibility; There's a single test.                                             |

Confirmed boundary: empty query, quantity, sorting, failure, miss-refresh; Do not add a durable index, file listening system or search UI. The theme and language do not change semantics; Use the same interface and canonical statement to focus on checking that the search contract interacts with the desktop/cell phone. E2E New examples retained manual-review/pending, extension/CI access follows the established process and does not automatically correct this time.
