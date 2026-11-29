# Intranet Machine Host

## Background

Intranet dependency downloads, intranet probing, SEA SMB upload notices, and release notifications all need to reference the same intranet machine. Previously each script wrote its own default IP, so a machine migration easily missed an update.

## Rules

- Unified environment variable: `INTRANET_MACHINE_HOST`
- Default value: `10.0.0.100`
- The host semantics denote only the machine address; they include no protocol, port, or path
- Scenarios that need a full URL continue to assemble it at the call site with their own protocol, port, and path
- The full deps mirror address can still be overridden with `PIXCODE_DEPS_BASE_URL`; that variable overrides the full deps base URL and does not replace `INTRANET_MACHINE_HOST`

## Coverage

- `packages/shared/src/intranetDefaults.ts`: the intranet probe default host and probe URL
- `scripts/intranetDefaults.mjs`: the script-side deps base URL default host
- `scripts/download-glm.sh`: the Shell download script default host
- `apps/pixcode-cli/packages/cli/scripts/upload-sea-smb.mjs`: the SMB URL notice default host
- Release notification scripts: assemble intranet artifact URLs or remote delivery addresses through the same host

## Usage example

```bash
INTRANET_MACHINE_HOST=192.0.2.10 pnpm bundle:desktop
```
