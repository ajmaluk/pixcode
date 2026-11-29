# Bash Tool Real-World Spam execute script

Please strictly follow the list below to use the `Bash` tool to initiate a tool call. This script is only used to create Bash tool result traces.

## General rules

1. Only execution, no verification, no explanation, no comparison, no repair.
2. Use an independent `Bash` tool call for each case and do not merge multiple cases.
3. It must be executed strictly serially: execute one by one in the order of A1, A2, A3...J2, and send the next Bash tool call after the previous Bash tool result returns.
4. Unless the tool parameter is written separately in the case, only `command` is passed.
5. Do not modify the code, do not submit, and do not clean up temporary files.
6. Do not append `echo $?`, `true`, `echo done` or any statement that will overwrite the final exit code to semantic exit related commands.
7. After the execution is completed, only two lines will be replied:
   - `Executed: ...`
   - `Not executed: ...`

## A. Basic abilities

### A1

```bash
echo "test $(date +%T)"
```

### A2

```bash
pwd
```

### A3

```bash
whoami && uname -a
```

### A4

```bash
echo $((2 + 2))
```

### A5

```bash
printf 'l1\nl2\nl3\n' | wc -l
```

### A6

```bash
printf '%s\n' alpha bravo | grep -n bravo
```

### A7

```bash
echo "stderr" >&2; echo "stdout"
```

### A8

```bash
printf 'encode me\n' | base64
```

### A9

```bash
seq 1 5 | paste -sd+ - | bc
```

### A10

Using the Bash tool, pass an empty string to `command`:

```bash

```

### A11

```bash
touch /tmp/pixcode_bash_silent_$$
```

## B. Exit code and control flow

### B1

```bash
exit 5
```

### B2

```bash
false
```

### B3

```bash
true && echo "ok"
```

### B4

```bash
false || echo "fallback"
```

### B5

```bash
set -o pipefail; false | true; printf 'pf=%s\n' "$?"; set +o pipefail
```

### B6

Tool parameter: `timeout: 100`

```bash
sleep 2
```

## C. Common subcommands

### C1

```bash
git rev-parse --short HEAD
```

### C2

```bash
git branch --show-current
```

### C3

```bash
node -e "console.log(process.version)"
```

### C4

```bash
command -v git; command -v node; command -v rg || true
```

## D. Image output

### D1

```bash
printf '%s' 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
```

### D2

```bash
printf '%s' 'data:image/png;base64,@@@@'
```

### D3

```bash
printf '%s' 'data:image/jpeg;base64,dGlueQ=='
```

### D4

```bash
printf '%s' 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC'; exit 7
```

## E. Large output / persisted output

### E1

```bash
seq 1 20000
```

### E2

```bash
yes x | head -c 60000
```

### E3

```bash
node -e 'process.stderr.write("E".repeat(60000))'
```

### E4

```bash
node -e 'process.stdout.write("O".repeat(60000)); process.exit(2)'
```

## F. Background task

### F1

Tool parameter: `run_in_background: true`

```bash
sleep 8 && echo "bg done at $(date +%T)"
```

### F2

```bash
for i in 1 2 3; do echo "loop $i"; sleep 1; done
```

### F3

```bash
sleep 16 && echo "auto bg probe at $(date +%T)"
```

## G. Semantic non-error exits

Do not add any statements to the G1-G10 commands.

### G1

```bash
grep 'definitely_missing_pixcode_token_123' /dev/null
```

### G2

```bash
grep 'definitely_missing_pixcode_token_123' /etc/hosts
```

### G3

```bash
rg 'definitely_missing_pixcode_token_123' /etc/hosts
```

### G4

```bash
egrep 'definitely_missing_pixcode_token_123' /etc/hosts
```

### G5

```bash
fgrep 'definitely_missing_pixcode_token_123' /etc/hosts
```

### G6

```bash
find /definitely_missing_pixcode_dir_123456 -name anything
```

### G7

```bash
printf 'left\n' > /tmp/pixcode_bash_diff_a_$$; printf 'right\n' > /tmp/pixcode_bash_diff_b_$$; diff /tmp/pixcode_bash_diff_a_$$ /tmp/pixcode_bash_diff_b_$$
```

### G8

```bash
test "abc" = "xyz"
```

### G9

```bash
[ "abc" = "xyz" ]
```

### G10

```bash
[ -d /definitely_missing_pixcode_dir_123456 ]
```

## G-control. Normal failure control group

### G11

```bash
false
```

### G12

```bash
exit 1
```

### G13

```bash
ls /definitely_missing_pixcode_path_123456
```

### G14

```bash
rg --definitely-not-a-real-flag missing
```

## H. cwd / env / shell state

### H1

```bash
echo "before cd: $PWD"
```

### H2

```bash
cd /tmp; echo "after cd: $PWD"
```

### H3

```bash
pwd
```

### H4

```bash
MYENV=injected_$$; echo "var=$MYENV"
```

### H5

```bash
echo "after=$MYENV"
```

### H6

```bash
pixcode_tmp_func() { echo persisted-function; }; pixcode_tmp_func
```

### H7

```bash
pixcode_tmp_func
```

## I. gh rate-limit hint

Use shell function here to simulate `gh`, do not change it to a real GitHub request.

### I1

```bash
command -v gh && gh --version || echo "gh NOT installed"
```

### I2

```bash
gh() { printf '%s\n' 'HTTP 404: Not Found'; return 1; }; gh repo view fake/fake
```

### I3

```bash
gh() { printf '%s\n' 'API rate limit exceeded'; return 1; }; gh auth status
```

### I4

```bash
gh() { printf '%s\n' 'API rate limit exceeded'; return 0; }; gh repo view fake/fake
```

### I5

```bash
gh() { printf '%s\n' 'API rate limit exceeded'; return 1; }; gh repo view fake/fake
```

## J. claude-code-hint text branches

### J1

```bash
printf 'visible\n<claude-code-hint v="1" type="plugin" value="demo@example" />\nafter\n'
```

### J2

```bash
printf 'visible\n<claude-code-hint v="1" type="plugin" value="demo@example" />\nafter\n'; exit 3
```

## Complete the reply format

Just reply to the following two lines without adding any analysis:

```text
Executed: A1,A2,...
Not executed: none
```
