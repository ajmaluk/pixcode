# Bash Read File State Runtime Contract

## Background

Current active path not dependent `# Using your tools` To ask the model to be maintained first, Read, but within Bash runtime read-state Producer: A simple reading of conservatively identified Bash command will write the contents of the file readFileState Follow-up Edit/Write It's... read-before-write This document is thought to have been read by guard.

## Scope of the current round

- Support for Bash `cat`,`head`,`tail`,`sed -n`,`grep`/`egrep`/`fgrep` Conservative. read-state backfill; Bash stdout or FileSystemPort do not fill back when the result of the reading is stopped.
- Supporting Bash writing type commands after changing read files `staleReadFileStateHint`.

## Non-scope

- Didn't realize.
- NotebookEdit.
- Do not change prompt or provider-visible Tool list.
- Unsustainable Bash Generates read-state metadata.

## Runtime Order

1. Bash foreground commission run complete.
2. Runtime first construct normal `BashOutput`.
3. If the command is written, scan the pre-executed. readFileState, the mtime found to advance after Bash begins to add sale hint; hint file displays the first five paths relative to cwd, add when exceeding `and N more`, and use `file/files` Single complex number.
4. If the command belongs to the read class Bash command for conservative recognition, and Bash stdout is uninterrupted, runtime rereads the real file from FileSystemPort and writes readFileState; If the FileSystemPort reading file results are cut, you will also skip the backfill and avoid disguiseing the complete file that the model does not see as read.
5. Background, image output, interrupted does not produce sale hint, does not fill back read-state.
6. Un semantic failure provider-error Press shell error, do not create sale hint, do not fill back read-state;`grep`/`egrep`/`fgrep` Fill back only when the exit code is 0.
