# Full Process Resource Console SQL Review

Date: 2026-09-15. Subject reviewed: `6829792905` , 1 version list query and 8 filters.

## Conclusions

The seven Divisions were well organized and should be retained. Existing queries show the scale of resources, the distribution of releases, role differences, rowing of plugins and reporting; However, gaps remain in the retrogression judgement, the positioning of single equipment and the collection of fault identification.

Priority is given to modifying valid sample numbers, trend cut-offs, calibration and quality queries for collection, refilling of billing devices and slow Bash correlation views. An increase in the number of panels will not by itself solve these problems.

This time, SQL The recommendations have not yet been implemented. There is no assessment of resource health, distribution stability, query performance or visual congestion based on production samples. Existing online configuration maintains the delivered version with the query file.

## Methodology and evidence boundary

- Article-by-article check [SQL Query list](./process-resource-queries.json) and [dashboard JSON](./process-resource-dashboard.json):33 The search is consistent, `query` and `tokenQuery` Unanimously, 13 lines are used `classify(time, series, value)`.
- Check [Bury a spec.](../process-resource-telemetry.md), Shared Properties White List, Main Role/System Event Projection MCP Aggregated.
- Use memory SQLite to execute the second half of the original query. `base` (a) Use of construction data; To determine the sexual fraction aggregation alternative `approx_percentile`. These examples validate grouping, counting, sorting, LIMIT and NULL Logic does not represent validation of compatibility of the Ariyun engine, nor is it online.
- `pnpm typecheck`,`pnpm lint` Adopted; Only Markdown is the product of this review.

## Query & & & & & Expressions Prefered to Fix

### 1. Sample eligibility not achieved per indicator, per time barrel

Organisation `cpu-trend`,`rss-trend`,`role-rss`,`role-background-cpu`,`mcp-rss`,`mcp-cpu` and other groups; `mcp` / `remote-mcp` .

- Trends only return `time, series, value`, no number of active devices at this point. The next version of the table shows the total time range and cannot replace the sample amount per time barrel; Nor can the rolesheet replace the active sample of the back-office window.
- MCP used in the English version of the article `count(*) < 100` But backstage CPU The actual participation is `count(bgcpu)`. Although the table shows the backstage, CPU The number of effective devices may still give a contradictory overall interpretation.
- Heaps are the same: the total number of role devices may be large, but only a few are valid, and the total number of devices cannot be considered a statistical qualification for heaps.

tectonic validation: version with 100 devices, first barrel CPU 1% and 1 device for the second barrel and CPU 50 per cent; The version table shows comparable trends ranging from 1 per cent to 50 per cent, with no indication of sample size. MCP There are 101 devices, only 1 backstage CPU (a) When a valid device is available, the output is "comparablely distributed; The non-causal conclusion".

Recommendation: Each indicator exports its own number of effective equipment; Trends `time × version × role/MCP` Calculates the number of active devices, displaying them with points or accompanying sample size maps. Retain values and "samples insufficiency" when less than 100 and follow the previously confirmed presentation rules. The threshold is only a display of the threshold and does not represent a comparable group composition.

### 2. Trends in excess of 10,000 rows will block the latest data

Location: trend queries for all fixed-time drums, in particular `role-rss`,`mcp-rss`,`mcp-cpu`.

Query Use `ORDER BY time, series LIMIT 10000`. Keep the earliest points when the limit is exceeded and the latest data are discarded; A border-time barrel may have only a partial sequence.

tectonic validation: 7 days, 30 minutes, 1 barrel, 4 versions, 9 characters, 12,096 rows. The original query returns only 10,000 rows and the last returns 29 hours before the actual last barrel. MCP When the amount is larger, 24 hours may also reach the maximum.

Recommendation: Adjust the time drum to the time frame; Against high base MCP Select Top N before your aggregation and clearly show the range of the selection. Estimating the scale of the results or detections and cutting off the hints when exceeded. Increase only LIMIT Or, in reverse, a part of the time frame would still be lost silently.

### 3. General overview count and resource card are not the same group

Organisation `coverage`,`events` Comparison `app-cpu`,`app-rss`.

The first two cards consume the three types of events, using only the environment, the original version of the filter and the platform variable; The latter two cards only consume system events and also apply structural, nucleus, memory and back- and back-office variables.

The selection of some hardware would therefore change the resource indicators and the number of devices next to the number of events might not change. The count also includes the reporting desktop identifier for a remote or Bash-only event, which does not serve as the denominator for the resource indicators of the system.

Recommendation: replace the number of equipment on the first page with the number of effective equipment for the current system resource group; The total number of three events is placed in the collection mass area, or is clearly marked as "all new events covered, without hardware/backstage screening". The resource card is selected in multiple versions on an average basis by equipment and should be shown as " the sum of the selected version ", avoiding being used as a comparison of the version.

### 4. Collection of quality queries hides problems it should help to discover

Organisation `sample-quality`,`event-quality`,`latest-observation` . The base condition.

- `sample-quality` Just press `role, surface` Grouping, multiple versions are by default commingled, and upgraded small groups are exceptionally covered by the old version.
- Only sample_count P50/P95 Mainly reflects normal and more complete windows, with low tail and low sampling ratios missing.
- Public Base Disclose Empty First `device_mid` Therefore, even when new events have arrived, the mass area will export "no new location data for the time being" as long as the equipment is completely missing.
- `try_cast` Failure will be... NULL; Quality table is not separate CPU/RSS Missing, illicit value or cross-border ratio.
- Role coverage is only counted, and the required role coverage is not compared with the same reporting device in the nearest window. There is no precise window ID for the existing field and the missing cannot be directly identified as malfunction.

Construct: Sample_count for the old 198-main window, 30 for the new version, and 1 for the new version; The current table only shows after the merger P50=30, P95= 30, the new version is abnormally invisible.

Proposal: Group by version/operational/role, add P05, the low sample ratio and the indicator field are efficient. Special quality base maintains missing identification records showing the number of original events, the number of devices available, and the number of unmarked events. When the complete window cannot be accurately distinguished from the exit window, it is classified as a search trail and does not directly fail.

### 5. Missing resource values are treated as unlined by the memory table

Organisation `pressure`.

Currently only requested `total_memory_gb > 0`, and then use `CASE WHEN metric / total > threshold THEN 1 ELSE 0 END`. If the indicator is missing or the conversion fails, it will go. ELSE 0, enter the denominator of "no cross-line".

Construction validation: 100 devices have total memory, 1 of which has resource data and cross-lines, and 99 resource indicators NULL; Currently there are only 1 per cent of the valid samples, compared to 1 in both. These values should have been provided in the normal client contract; This reverse example indicates that the dashboard will understate the percentage once the field link is broken.

Recommendations: CPU, RSS(b) Maintenance of effective denominators for free memory; Missing reservation NULL And count in the mass area. The memory table is to show the number of active devices per unit and cannot be judged solely by the total memory availability.

### 6. Name or sorting of two places SQL The actual meaning is not consistent

- `bash-duration` Sort by label string, the actual order is `15–30s → 1–2min → 2–5min → 30–60s → ≥5min`. The serial number of the numerical drum should be added.
- `mcp` / `remote-mcp` , which is taken from `rss_kb_max_process_peak`. MCP Source takes the largest single OS process in each instance RSS Not some. MCP Example the peak of the whole process tree. The name should be renamed "Maximum single process peaks"; The current field cannot be restored to the maximum single instance tree total.

## Most deserving of additional information

### Single equipment sorting: total number of completed applications, MCP And the anomaly entrance.

The four current time lines are only non-existent. MCP Role CPU/RSS The whole plane. CPU. The entire spare memory. `device-rss` and `device-cpu` Clear Filter `role <> 'mcp'`; Special purpose MCP Section does not receive the device variable. So we can't locate a device on the existing panel. MCP Occupancy.

Total application for system events at the same time CPU/RSS, the peak of the role and the time line of the head. (a) The role fractions or the window average cannot be added to the application total; Samples of different roles vary in time from survival coverage.

It is recommended that priority be given to:

1. Direct display of system events in single device areas CPU/RSS, aligned with the overall machine indicator.
2. Add this device to mcp_id CPU/RSS; Windows MCP CPU Continue to show not available.
3. Let the device list support press CPU/RSS High-value sorting, showing equipment, version, latest time, peak; It is difficult to find unusual equipment from group anomalies at the current final reporting line 100.
4. When in-depth positioning is required, the role peak, heap, number of processes and uptime is provided. RSS Totals and maximum single process heaps cannot directly extrapolate native memory.

### Slow Bash: complement the portfolio of resources within the same event

Time-consuming independent calculation of the current table P95 Process Tree RSS P95, CPU Equivalent P50, CLI RSS P95 Free memory P50. These values may come from different commands and can only describe distributions and cannot be answered as "Does the highest time-consuming command also eat memory?".

It is proposed to retain a summary with a maximum event breakdown or a joint partition table: the same line includes event time, equipment, version, operating platform, exit_kind, time-consuming, process tree RSS, CPU Equivalent, CLI RSS, system free memory with sample_count. Sorts the group resources by time-consuming or by time-consuming drums, without command text or new privacy fields.

Time-consuming histograms are appropriate to show the ratio by version and the number of commands by version; The current selection of multiple versions will be merged, and the use of the original number of articles will be influenced mainly by the number of users. The exit type list can be added to the internal share of the slow version command, but it still does not mean that the exit code is 0.

### Versions and roles: complement CPU High & Effective Grouping

Current CPU Main use `custom.value`, the average of the window. Equipment P95 Means "Hightails of equipment averaged load", not short time CPU Tops. `cpu_percent_p95`,`cpu_percent_peak` and `app_cpu_percent_p95` Resolved but not yet used for display.

Keep the mean calibre while adding clearly marked windows CPU A high or high window ratio helps to detect short-time backstage shifts. (b) Uptime forms can serve as growth trails and cannot independently prove leakage; The number of active devices in hisap also needs to be shown separately.

### Far end: Existing information boundaries should continue to be maintained

Three remote panels are suitable for reading " Remote sample distributions under the newspaper desktop version". The current average of the desktops to be reported first, without adding multiple remote resources, is in line with the existing visible fields.

But... `device_mid` It's not a remote machine. app.version is the desktop version; `background_ratio` Counts from the front and back tables of the desktop application do not represent any remote idleness. Old CLI When hardware fields are missing, the reporting code may also fall back to desktop hardware by field. SQL We can't reliably direct remote machine identities, remotes. Agent Versions or differentiated fallback hardware should be interpreted to describe these boundaries.

```mermaid
flowchart LR
    A[native process and system events] --> B[desktop device_mid]
    R1[Role event of remote environment A] --> D[Same reporting desktop device_mid]
    R2[Role event of remote environment B] --> D
    B --> L [Total native applications and single device timeline]
    D --> R[remote sample distribution]
    R --> X[Missing remote identity: Unable to locate each machine or find the total number of machines]
```

## 32 Panel-by-Panel conclusion

(a) "Amendment" denotes a defined calibre/show deficiency; "Enhanced" indicates value, but does not provide adequate answers to target questions; "Reservation" still requires compliance with public statistical boundaries.

| Division         | Panel ID            | Conclusions  | Information available and main adjustments                                                                                                                                                                                   |
| ---------------- | ------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview         | coverage            | Amendments   | The coverage of new events is valuable; This cannot be considered as a sample of system resources that are filtered from the same screen hardware.                                                                           |
| Overview         | events              | Amendments   | (a) The total amount reported is valuable; Clear links to hardware/backstage and to include remote/Bash.                                                                                                                     |
| Overview         | app-cpu             | Reservations | Depending on the group selected's long-term CPU Levels; The number of multiple versions combined and the number of active equipment should be clear.                                                                         |
| Overview         | app-rss             | Reservations | The size of the memory of the selected group can be seen; The number of multiple versions combined and the number of active equipment should be clear.                                                                       |
| Overview         | version-summary     | Reservations | The most direct version distribution for the period; Differences between the number of active devices, hardware and user groups in the field remain to be considered.                                                        |
| Overview         | cpu-trend           | Amendments   | Readable Version CPU Over time; (c) Control of the size of the effectives and results per barrel.                                                                                                                            |
| Overview         | rss-trend           | Amendments   | Available version memory over time; (c) Control of the size of the effectives and results per barrel.                                                                                                                        |
| Overview         | system-cpu          | Reservations | Read the whole load of the high-level background; It's a window. P95 Equipment with an average value P95, not directly attributable to application.                                                                          |
| Overview         | free-memory         | Reservations | P05 (b) Observe low spare memory tails; Checking hardware is required when viewing absolute MiB across memory specifications.                                                                                                |
| Overview         | pressure            | Amendments   | The ratio of cross-line equipment is valuable; Fix the missing value denominator, indicating that the line has crossed the selected range.                                                                                   |
| Role             | roles               | Reservations | (b) The ability to compare the number of roles, processes and single process peaks; Fill the head in.                                                                                                                        |
| Role             | role-rss            | Amendments   | (b) Can position the role as it changes with the version; Control the number of curves, time drum samples and LIMIT.                                                                                                         |
| Role             | role-background-cpu | Amendments   | We can detect a sustained backstage consumption. CPU; The number of active equipment to fill the backstage is defined as the cross-responding conditions for the global selection of the front desk and the fixed backstage. |
| Role             | uptime              | Reservations | A trail that provides resources that change over time; Different clusters of equipment and the oldest process uptime cannot be considered as a process growth curve.                                                         |
| MCP              | mcp                 | Amendments   | High memory occupancy plugins can be found; Maximum single process name, split RSS/Backstage. CPU Qualification.                                                                                                             |
| MCP              | mcp-rss             | Amendments   | (a) Enables the memory changes of the plugin; Sift Top N first and fill in the effective number per barrel.                                                                                                                  |
| MCP              | mcp-cpu             | Amendments   | It still takes time to find the backstage. CPU Plugins; Backstage effectives, Top N and timescale control.                                                                                                                   |
| Bash             | bash                | Enhanced     | (b) can see slow command distribution; Add a combination of resources to the same command to support Quest.                                                                                                                  |
| Bash             | bash-exits          | Reservations | I can see. completed/timeout/killed/error (b) Composition of the Committee; The ratio in the complementary version is more comparable.                                                                                       |
| Bash             | bash-duration       | Amendments   | Time-consuming distribution of slow commands; Amends the sorting of drums to support comparison by percentage of version.                                                                                                    |
| Far              | remote-roles        | Reservations | (b) A view of the distribution of remote role samples; Not as a remote machine distribution or a remote end. CLI Version returns.                                                                                            |
| Far              | remote-mcp          | Amendments   | (b) The value of line lines with remote plugins; Succession MCP Qualification/name issues and remote identity limits.                                                                                                        |
| Far              | remote-bash         | Enhanced     | A summary value of long-end slow commands; Intra-incident linkages are also required and hardware field limits are observed.                                                                                                 |
| Single equipment | device-rss          | Enhanced     | But it's not. MCP Role RSS Average; Patch MCP, total applications and peaks.                                                                                                                                                 |
| Single equipment | device-cpu          | Enhanced     | But it's not. MCP Role CPU Average; Patch MCP, the total amount applied and the height of the window.                                                                                                                        |
| Single equipment | device-system       | Reservations | Provides the whole machine. CPU Context; It is more valuable to compare the total amount of applications.                                                                                                                    |
| Single equipment | device-free         | Reservations | (b) Provides a system free memory trail; Needs and Applications RSS Contrast.                                                                                                                                                |
| Single equipment | device-list         | Enhanced     | The most recent 100 markings can be replicated; Replaced by the searchable equipment based on high resource value, which forms the check-in portal.                                                                          |
| Quality          | event-quality       | Amendments   | I can see new events and new versions of them. Keep the event unmarked and clarify its screening scope.                                                                                                                      |
| Quality          | sample-quality      | Amendments   | (b) Samples/heap overlay information; Supplementary version of dimensions, low tails and invalid field statistics.                                                                                                           |
| Quality          | self-cost           | Reservations | See the costs of sampling polymer wall clocks in the main window; It's not a full set of probes, and the window is not the same as the whole window.                                                                         |
| Quality          | latest-observation  | Amendments   | Provides a state of non-data availability/admission/sampling only; Do not write that there is no device in use to mark it as no event.                                                                                       |

## Filters and public limits

- \_Other Organiser \_Other Organiser Version list returns only the version with a new event, which corresponds to the confirmed range.
- Numerical and memory is static candidate, lacking a possible configuration of 14 nuclear, 18/36 GB, etc. It is suggested to read dynamically from window events to avoid the inability to select the actual type.
- Background-specific maps fixed `background_ratio >= 0.9`, global scene selection foreground/mixed It is inevitable that it will be fruitless; The selection conditions should be clearly indicated either in a mutually exclusive manner or in a way that the specific graphics are not influenced by the variable.
- (a) The equipment input has been justified in its design, which affects only four single equipment time lines, and the equipment list is independent; Add Single Device MCP/Bash The view must also be visible to the same variable.
- Current All `avg(window_mean)` is the window, for example, the complete window has the same weight as the exit window, which corresponds to the delivered "window average ", but is not equal to an online long weighted average. If you want to answer the "average consumption on-line" in the future, you can CPU/RSS Use applicable sample_count weights; Heaps have no independent sample numbers and cannot be used blindly.
- `spanNulls=false` Control over visible only NULL. SQL (b) The absence of a missing time drum requires subsequent rendering to verify whether the gap in the single series is broken; This configuration alone cannot guarantee that the entire missing period will not be connected.
- The established range of no warnings and no automatic red and green ratings continues to apply. Grouping samples up to 100 do not eliminate differences in hardware, usage behaviour and version population.

## Recommended order of implementation

1. Revision of valid sample numbers/qualifications, cut-off of trend results, calibration of count, quality queries, NULL The issue of denominators and the sorting of headings/barrel determined.
2. Total number of patches applied versus MCP, resource-high-value device entry, slow-Bash events correlation; Seven partitions are retained, with priority for reuse/adjustment of the existing panel.
3. (b) The calibration of Top N, time drums, low sampling thresholds and actual visual density after data arrival; Verified multiple versions, Windows, MCP And real remote samples.
