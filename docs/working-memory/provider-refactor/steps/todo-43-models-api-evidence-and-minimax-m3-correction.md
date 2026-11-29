# Todo 43: Models API proof of boundaries with MiniMax M 3

> State: Finished

## 1. New discovery

Provider Endpoint may provide protocol-level Models API. It query is the current `Endpoint + API Schema + accessmaterials` visible model, rather than the account's detached Base URL:

```text
Endpoint + API Schema + Access
               |
               v
       Models API Real-time response
               |
               +--> Model ID Evidence of the Member
               `--> Capability metadata provided by the interface
               |
               v
       Release difference report and artificial audit
               |
               v
          Built-in Release
```

It does not directly cover Config when running, and does not form a fourth layer overlay. Documentation examples only show interface shapes and cannot replace real-time response with current accessmaterials; unreported capability by manufacturers is still confirmed by official documentation and content consumption.

## 2. MiniMax Conflict Correction

The old study erroneously based the outdated interface overview and Models API examples on `MiniMax-M3` as a candidate that has not been officially directly verified by Endpoint. Current China's official Zhongsmodel calls for Zhongs documentation to clarify the declaration:

- The M 3 is the latest model in the M series.
- 1,000,000 context,support Text/Image/Video;
- The Anthropic Endpoint of China is `https://api.minimaxi.com/anthropic`;
- The OpenAI Endpoint in China is `https://api.minimaxi.com/v1`;
- Both of the compatible call examples use `MiniMax-M3` directly.

Therefore, revision 4 must place the M 3 at the top of the MiniMax `builtinModelIds` and defaultenable. M 2.7 and highspeed are still available as a levelcontinuedefaultenable as different speed/cost; the old M 2.x remains close.

## 3. Test preceded by acceptance

First, modify the actual Built-in integrity test, which causes revision 3 failure:

- The release revision for 4;
- The first three members of MiniMax are fixed to M 3, M 2.7, M 2.7 - highspeed;
- The third is the exact rule `enabled=true`;
- M 3 is currently analyzed at the current Anthropic Endpoint as 1 M,Text/Image/Video.

The Built-in Config was then modified to the current research report. verify Provider/Provider Node routing test and typecheck, root `pnpm typecheck`, `pnpm lint`, format check and `git diff --check`.

## 4. Implementing the record

- Built-in Config upgrade to revision 4, MiniMax member first part changed to M 3, M 2.7, M 2.7 - highspeed, all three are defaultenable;
- The existing 3 M with the Text/Image/Video Model Rule remains unchanged, and the new real Config test fixed its Effective Model Config at the Anthropic Endpoint in China; 1
- Design Explain Models API only as a releaseverify, difference report or user-activated import proof, and not as a fourth-layer Runtime Overlay;
- In the old study, the 3 has not been validated by the Compatible Endpoint to prove that the results of the 41 have been marked and corrected, and the Todo retains the history trace but is no longer used as a current basis;
- Provider Node 47 Item, Provider 151 Item, Test Pass, two pack typecheck, Root typecheck Pass; Root lint Pass and retain the existing warning that the 33 Item is not related to this wheel.
