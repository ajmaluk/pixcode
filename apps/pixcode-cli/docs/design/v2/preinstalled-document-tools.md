# Desktop pre-installation tool entrance

Related specifications: [Preinstalled tools](../../../../../docs/preinstalled-tools/README.md).

2026-10-29: This article replaces the old `PIXCODE_PREINSTALLED_TOOLS_RECORD` contract. This variable is deleted and the Agent no longer reads the installation record.

## PATH and environment variables

Desktop Local Host does two things when starting the local Agent:

1. fixed entry directory `<data root>/.pixcode/preinstalled-tools/<publish identity>/bin`(hereinafter referred to as `<bin>`) placed in Agent PATH the front.Agent Depend on PATH Find the pre-installed tools.
2. Inject `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE=1`.

Rules for `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE`:

- **Purpose**: means "This computer can manage preinstalled tools in Help → Preinstalled Tools". The plug-in only uses it to determine which prompt to give when none of the tools are available: if there is this variable, it prompts to view "Help → Preinstalled Tools"; if not, the original installation guide is maintained. This variable is not used by the finder.
- **Value**: Fixed to `1`. The plugin only checks if it is non-empty.
- **When to inject**: The native desktop is always injected, regardless of the installation status and whether the current platform has resources. `<bin>` may not exist or be empty.
- **Priority**: The value given by the execution end Host takes precedence. Agent process management only uses the value of Host at the spawn boundary and does not inherit the same-named value in the user shell or deployment command; when Host is not injected, even if the same-named value is inherited, it will be cleared.
- **Non-injection environment**: Remote Host (SSH, WSL, Docker), Web server and independent CLI do not inject this variable, nor add `<bin>` before PATH.
- **Incorrect behavior**: When the variable does not exist or is empty, the plug-in is treated as an unmanaged environment and the original installation boot is maintained. The CLI does not interpret this variable and does not schedule the installation; the only exception is to restore the front position of `<bin>` under Windows Git Bash, see "Relationship with Bash Snapshots".

```text
Desktop Local Host ── spawn Agent ──► env.PATH = <bin> + original PATH, env.PIXCODE_PREINSTALLED_TOOLS_AVAILABLE = 1
                                     │
Bash snapshot: The last line writes export PATH='<PATH of the Agent process>', and the modification of PATH in the rc file is overwritten.
                                     │
Every Bash command: new shell → source snapshot → find program by PATH → first find the entry in <bin>
Pre-installation process ── Add or delete entries in <bin> ──► The next command will take effect, no need to restart the Agent
```

## Relationship to Bash snapshots

- Except for Windows Git Bash, the PATH written by the snapshot is the PATH received by the Agent process (`adapters/src/exec/shell-init-snapshot.ts`). So `<bin>` comes first in every Bash command.
- The snapshot fixes the directory list, not the files in the directory. Entries are later written or deleted, and the next command in the same session will see the changes.
- Snapshot PATH for Windows Git Bash taken from the output of the login shell. The login profile will put `~/bin`, `/ucrt64/bin`, `/usr/bin`, etc. in the front (actually measured `<bin>` ranks 9th), and Git comes with `/ucrt64/bin/pdftotext`, which will precede the pre-installed entry. Therefore, when the variable exists, move the first item of Agent PATH (i.e. `<bin>`) to the front of snapshot PATH, and the rest of the order remains unchanged. The PATH of the Agent process cannot be used directly, otherwise the `find` and `sort` of `C:\Windows\System32` will be ranked in front of `/usr/bin`.
- When the snapshot creation fails, the command returns to `-c -l` execution. At this time, add a line before the command under Git Bash, and also put `<bin>` at the front. The order of rc files may still change in the fallback paths of other shells.

## Coverage

| Execution path | Do you see `<bin>` and variables |
| --- | --- |
| Bash, backend Bash | Yes |
| hooks | yes |
| MCP stdio service started by Agent | Yes, inherits Agent environment; except when MCP configuration sets PATH by itself |
| The child process started by the above process | Yes |
| App terminal panel, remote workspace, standalone CLI | No |

Do not change the App ↔ Agent protocol, do not change the system prompt words, and do not add new Agent tools. Bash execution still goes through the ExecutionPort and the existing permissions link.

## verify

- CLI ExecutionPort: First create a Bash snapshot, and then create an entry in `<bin>`. The next command can use `command -v` to find it; after deleting the entry, the next command cannot find the system program or cannot find it. After the snapshot is created, `<bin>` is still at the top of PATH.
- CLI ExecutionPort: `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE` can still be read in new commands after the snapshot is created.
- MCP: The environment of stdio service contains `<bin>`; when configuring to set PATH by yourself, the configuration shall prevail.
- Desktop provider replay candidate: Read Host-injected variables and PATH sequence from the local session; there is no such variable in the remote Agent process. Distal non-injection requires independent evidence of distal E2E.
