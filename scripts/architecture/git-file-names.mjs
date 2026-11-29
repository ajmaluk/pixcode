import { spawn } from "node:child_process";

export function gitAddedFilesSince(cwd, { since, ref = "HEAD" }) {
  // Git fills in the current time and host timezone for date-only values, causing the admission set for the same ref to drift with execution time.
  // Normalize date-only values to UTC midnight; keep explicit timestamps as provided by the caller.
  const boundary = /^\d{4}-\d{2}-\d{2}$/.test(since) ? `${since}T00:00:00Z` : since;
  return gitFileNames(cwd, [
    "log",
    "--diff-filter=A",
    "--name-only",
    "-z",
    "--format=",
    `--since=${boundary}`,
    ref,
  ]);
}

export function gitFileNames(cwd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const files = [];
    let pending = "";
    let stderr = "";
    // Persistent CI caches used to overflow execFile's 1 MiB output buffer; stream paths with NUL delimiters to avoid escaping and whitespace corruption.
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      const names = (pending + chunk).split("\0");
      pending = names.pop() ?? "";
      for (const name of names) if (name) files.push(name);
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-16 * 1024);
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code !== 0) {
        reject(new Error(`git ${args.join(" ")} failed (${signal ?? code}): ${stderr.trim()}`));
        return;
      }
      if (pending) files.push(pending);
      resolve(files);
    });
  });
}
