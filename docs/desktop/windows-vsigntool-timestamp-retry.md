# Windows vsigntool timestamp retry

## Background

During Windows packaging, `scripts/sign-windows.ps1` calls VSigntool/SafeNet to sign electron-builder artifacts. CI signs multiple executables in sequence, and each signing requests the timestamp service; when a TSA such as TrustAsia occasionally returns a `0x80072ee2` network timeout, a single failure interrupts the whole packaging run.

## Rules

- `scripts/sign-windows.ps1` keeps the same command form as the GUI log: `vsigntool --config <config> --cmd sign -i <file> -m <mode> -r <rule>`.
- An explicitly set `VSIGNTOOL_PATH` takes priority over `PATH` auto-discovery, pinning the signer program CI actually invokes.
- Each signing rule retries at most 5 times by default, i.e. each rule is attempted at most 6 times; override via `VSIGNTOOL_RETRY_COUNT` or `-RetryCount`, where `0` means each rule is attempted only once. Windows CI uses a more conservative 2 retries, i.e. at most 3 attempts per rule.
- Retries wait 15 seconds by default; override via `VSIGNTOOL_RETRY_DELAY_SECONDS` or `-RetryDelaySeconds`, where `0` means retry immediately after failure.
- A single `vsigntool` run times out at 600 seconds by default; override via `VSIGNTOOL_ATTEMPT_TIMEOUT_SECONDS` or `-AttemptTimeoutSeconds`; the valid range is 1-3600 seconds. Windows CI sets 120 seconds.
- Retry is the first-layer strategy: after the current rule fails, its standard retry count must be exhausted with the same rule first; a single error never switches rules immediately.
- Timestamp provider switching is the second-layer strategy: only when the current rule's retries are exhausted and the last subprocess's raw output still matches explicit timestamp/TSA/`0x80072ee2` signatures does it switch to the next VSigntool rule; the new rule gets a full fresh retry count. The attempt-timeout diagnostics injected by the script itself do not participate in this determination, avoiding PIN, SafeNet, or local-tool hangs being misjudged as TSA failures.
- SafeNet/smart-card errors (such as `0x8010006a`) get no special classification and follow the current rule's standard retries; after retries are exhausted they fail directly, without switching timestamp rules because of a SafeNet error.
- The default fallback rule is `zcodedigicert`, requiring the CI machine's VSigntool GUI to have a saved rule of the same name using a DigiCert timestamp.
- The rule-name list can be overridden via `VSIGNTOOL_TIMESTAMP_FALLBACK_RULES` or `-TimestampFallbackRules`, e.g. `zcodedigicert,zcodeglobalsign`.
- The rule list is deduplicated case-insensitively. At startup the script validates that the main rule exists; fallback checks `config.xml` only when preparing to switch, and if missing it errors explicitly and stops, without spending another retry round on a nonexistent rule.
- VSigntool's current sign command exposes only `-i/-m/-r`, with no separate TSA parameter; the script changes the timestamp provider by switching `-r <rule>` and does not modify `config.xml`.
- The script reads `stdout` and `stderr` concurrently, avoiding error output filling the pipe and deadlocking CI.
- After a single signing timeout, the script checks `taskkill /T /F`'s exit code and confirms within a short time that the target process actually exited; only that path succeeding may report the process tree terminated and allow the next retry. If `taskkill` fails, `Process.Kill()` serves only as a parent-process closure means; it must report process-tree termination failure and "child processes unverified", immediately end the whole signing script, and prohibit in-rule retries or fallback from starting a new signer. Termination waits and output collection must both be bounded.

## Runtime budget and verification

The theoretical signing budget for a single artifact is approximately:

```text
rule count × (attempts per rule × single timeout + in-rule waits) + rule-switch waits
```

CI uses at most 2 rules by default, 3 attempts per rule, and a 120-second single timeout; if every attempt hangs to the deadline, a single artifact's theoretical upper bound is about 13 minutes. Real packaging signs multiple artifacts, so the job still needs overall timeout protection.

After signing, Windows native verification still confirms the timestamp exists:

```powershell
signtool verify /pa /tw "path\to\artifact.exe"
```
