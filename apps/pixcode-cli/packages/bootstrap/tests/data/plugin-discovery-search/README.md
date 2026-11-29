# SearchPlugins offline evaluation

Run from the repository root. Neither command accesses the network or the user's plugin store:

```sh
pnpm exec tsx apps/pixcode-cli/packages/bootstrap/tests/data/plugin-discovery-search/evaluate.mjs
pnpm exec tsx apps/pixcode-cli/packages/bootstrap/tests/data/plugin-discovery-search/evaluate.mjs --performance
```

**Sample.** On 2026-11-02 we froze a merged catalog of actually installed official marketplace entries; the original file SHA-256 is
`4f60208ff9802b1e9fa9f8b08a577e180a82ff05bccade080927bc4d059f8ca5`. After excluding retired plugins and internal runtime hosts from 68 entries, 66 remain.
`catalog.json` keeps only the store information that participates in ranking: name, localized display name and description, category, and example prompts. Plugins, URLs, cache paths, and actual installation state are not copied.
The evaluation script fills in the official ID and the not-installed state uniformly; the state does not participate in scoring.

**Labels.** `queries.tsv` contains 64 queries written in advance from the catalog capabilities, covering Chinese and English, mixed queries, full names, and natural-language tasks. Each query is labeled with one or more target plugins, and relevance is binary.
32 queries are chosen for parameter comparison and the other 32 are held out; 7 of them are pre-marked as weak cases. Labels are frozen before scoring. Parameters are not adjusted based on held-out results.
Recall@10 is the share of labeled plugins in the top ten hits, nDCG@10 discounts by rank, and multi-target queries are normalized against the ideal top ten; the table reports the equal-weight average over queries.
This data is used for regression and does not represent the online query distribution.

| Set                   | Count | Old Recall@10 | BM25 Recall@10 | Old nDCG@10 | BM25 nDCG@10 |
| --------------------- | ----: | ------------: | -------------: | ----------: | -----------: |
| Tuning                |    32 |        0.4688 |         1.0000 |      0.4256 |       0.9539 |
| Held out              |    32 |        0.5000 |         1.0000 |      0.4707 |       0.9654 |
| Weak cases in held out |     7 |        0.0000 |         1.0000 |      0.0000 |       0.9473 |

The baseline is the original implementation's 4:1 name/details substring rule, with the same set of visible entries as input. The specification parameters are name weight 4, details weight 1, `k1=1.2`, and details `b=0.75`.
On the tuning set, name weight 2 scores 0.9654 and weight 6 scores 0.9476; with weight fixed at 4, both `(k1,b)=(0.8,0.5)` and `(1.6,0.9)` score 0.9654. We keep the specification values here and do not claim they are globally optimal.
For example, “找腾讯会议的参会报告” moves from a miss to first place, and “帮我自动化操作桌面应用” moves from a miss to second place.

**Pure search latency.** Node 24.14.0, macOS arm64, M4 Pro. Each size is warmed up 8 times first, then 8 Chinese and English queries are rotated.
`searchPluginCatalog` is timed directly, covering filtering, tokenization, ranking, necessary cursors, and summaries; it excludes catalog refresh, installation-state reads, and the network.
Synthetic catalogs reuse the real field distribution and assign a different ID to every record.

|      Entries | Samples | p50 (ms) | p95 (ms) |
| -----------: | ------: | -------: | -------: |
| 66 (real)    |     100 |     0.74 |     1.07 |
|        1,000 |      40 |    13.51 |    15.09 |
|       10,000 |      20 |   147.62 |   178.48 |

The 50 ms acceptance line applies only to the real catalog; the script asserts this p95 and the held-out ranking. Synthetic sizes are used to observe the cost of each recomputation in this run.
