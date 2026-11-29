import { execFile } from "node:child_process";
import { promisify } from "node:util";
// The Windows entrance is shim (pixcode-soffice.exe), which can be found by pressing PATH without going through the shell.
const { stdout } = await promisify(execFile)("pixcode-soffice", ["--fixture-location"]);
console.log(
  JSON.stringify({
    executable: stdout.trim(),
    available: process.env.PIXCODE_PREINSTALLED_TOOLS_AVAILABLE,
  }),
);
