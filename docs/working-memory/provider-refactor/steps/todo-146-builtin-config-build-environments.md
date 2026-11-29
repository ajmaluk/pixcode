# Todo 146: Built-in Provider configuration by product environment

state: completed, completed this round of buildverify and review.

> Subsequent ruling: ToDo 147 was changed to produce a file as the sole edit source, the script derives the testaccount URL and site rule. The following two initial consistent states are only recorded when Todo is completed, and no longer require subsequent independent maintenance.

## The scope of the decision

- The official configuration is `config/provider/pixcode-builtin.json`, the new `pixcode-builtin.test.json`. The original content is fully consistent with the revision, and subsequent maintenance is allowed.
- The product environment is not inferred by the `PIXCODE_ENV` selection, but by the branch or `NODE_ENV=production`.
- Desktop, CLI, SEA, HTTP Server, Remote Server, Server CLI, and buildselection and validationentry points are shared.
- The output resource path and running time of Schema are unchanged, no new overlay, no migration personal configuration, no release online configuration.
- The CLI JS must also update configuration when using the old CLI; Turbo cacherecordenvironment and configurationinput. Remote tar continue to use existing content hashes without rebuilding caches.

The contract is for the following years: [The two-dimensional environment](../../../builtin-provider-config-build-environments.md).

## Acceptance

- [x] Different environments, the same environment content changes can be accessed by the final configuration resource/embedded product.
- [x] Missing, JSON corrupted, Schema error directly buildfailure, without using another configuration.
- [x] Reuse JS, SEA resources, Desktop and Server entry point coverage; development mode and packing path correct.
- [x] The two real configurations are completely consistent in initial terms, and are both fully decoded.
- [x] Type, Lint, affected test, build and overall review completed; record uncovered physical packaging restrictions.

## 2026-09-14 Verify and review

- The newbuild contract 13 was implemented through: temporary release of different content, environment selection, loss and damage, environment update, reuse of JS after refresh, real CLI build, SEA resources, and tsup configuration itself after packaging. Node contracts are integrated into daily regression through the Vitest packaging case.
- The 11 related Vitest file is 103 item passed (with the above Node contract entry point); type, format, architecture check passed, Lint 0 error, 42 item has both warnings.
- CLI build / SEA The original test 50 item was passed, 1 item was already failure: SEA/TUI extracted the shutter missing `@pixcode/shared/src/index.ts`. The same error has been repeated on the clean `hotfix/3.12.2` baseline, without extending the repair this time.
- The actual build is through: CLI desktop-agent, Desktop main/host/preload/scheduler, HTTP Server, remote Server, Server CLI. CLI eventually sidesteps JSON to match the selected source file byte. The three Server JSs have been solved, and the embedded string is confirmed to be fully consistent with the selected JSON.
- Turbo dry-run confirm both configuration and public tools enter inputs, test/production generate different hashes. cachedeclaration only extends the two CLI packing tasks, and does not allow the general reliance on JSON modification to recompile the entire packing.
- In-house configuration dependence and repositioning of `import.meta.dirname`: converted to dynamic loading public buildtool, and supplemented with real configuration loading device regression, not relying on read-only path inferences.
- Both configurations are revision 26, and the bytes SHA-256 are `9aae91bac60f689edf8265806aba2317f1eac12b5793f32be14bdac462651e2d`.
- Reviewed confirm: Environment injected, online update priorities, user data and continuous/replayable message chains are unchanged when running. MacOS/Windows is not fully signed, full SEA is file and virtual installation acceptance; no UI interaction changes, no new desktop interaction E 2 E. The first is the release of the game.
